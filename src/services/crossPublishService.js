// Publishes the optional cross-app copies (Q-Tube metadata, Quitter announcement) of a video or
// blog post after the item itself was published. Nothing is published unless the owner ticked a
// destination; each destination is published and reported on its own.
import { buildCrossPublishPlan, hasCrossPublishSelection, quitterIdentifierFor } from '../utils/crossPublish/plan';
import { encodeObjectToBase64, requestQortal } from '../utils/qortalClient';
import { isOwnerName } from '../utils/siteConfig';
import { renderCoverBase64 } from '../utils/thumbnailImage';
import { buildVideoPageLink } from '../utils/videoLinks';
import { buildBlogPageLink } from './blogService';

const LONGEST_IDENTIFIER = 'x'.repeat(64);

export const buildCrossPublishLink = (kind, identifier) => (kind === 'video'
  ? buildVideoPageLink({ identifier })
  : buildBlogPageLink({ identifier }));

// For a new item the identifier is unknown until publish, so validate the text against the longest one.
export const estimateCrossPublishLink = (kind, identifier = '') =>
  buildCrossPublishLink(kind, identifier || LONGEST_IDENTIFIER);

const resourceExists = async ({ name, identifier }) => {
  const results = await requestQortal({
    action: 'SEARCH_QDN_RESOURCES',
    service: 'DOCUMENT',
    name,
    identifier,
    prefix: false,
    exactMatchNames: true,
    limit: 5,
    offset: 0,
  });
  return Array.isArray(results) && results.some((result) => result.identifier === identifier && result.name === name);
};

// DEFAULT: Q-Tube's videoImage is a JPEG data URL of the thumbnail chosen in this publish
// (frame or upload), at most 1200 px like Q-Tube's own cover. Without a new thumbnail it stays null.
const thumbnailDataUrl = async (file) => (file ? `data:image/jpeg;base64,${await renderCoverBase64(file, 1200)}` : null);

const toPublishRequest = (resource, name) => ({
  action: 'PUBLISH_QDN_RESOURCE',
  name,
  service: resource.service,
  identifier: resource.identifier,
  data64: encodeObjectToBase64(resource.document),
  encoding: 'base64',
  ...(resource.title ? { title: resource.title } : {}),
  ...(resource.description ? { description: resource.description } : {}),
  ...(resource.tag1 ? { tag1: resource.tag1 } : {}),
  ...(resource.filename ? { filename: resource.filename } : {}),
});

// Builds the plan exactly as publishing would, without publishing. Used for previews.
export const planCrossPublish = async ({ kind, item, form, authorName }) => {
  const selections = form?.crossPublish || {};
  if (!hasCrossPublishSelection(selections)) return { resources: [], skipped: [] };
  if (!isOwnerName(authorName)) throw new Error('Only the site owner can cross-publish.');

  return buildCrossPublishPlan({
    kind,
    item,
    selections,
    publisherName: authorName,
    link: buildCrossPublishLink(kind, item.identifier),
    quitterText: form.quitterText,
    videoImage: selections.qtube ? await thumbnailDataUrl(form.thumbnailFile) : null,
    durationSeconds: form.videoDuration || 0,
    fileSize: form.videoFile?.size || 0,
    mimeType: form.videoFile?.type || '',
    // The announcement is a first-publish action: an existing Quitter post is never repeated.
    quitterAlreadyPosted: selections.quitter
      ? await resourceExists({ name: authorName, identifier: await quitterIdentifierFor(kind, item.identifier) })
      : false,
  });
};

// Long data URLs are shortened so the preview stays readable.
const previewValue = (value) => (typeof value === 'string' && value.startsWith('data:') && value.length > 120
  ? `${value.slice(0, 60)}... (${value.length} characters)`
  : value);

export const previewCrossPublish = async (input) => {
  const plan = await planCrossPublish(input);
  return {
    willPublish: plan.resources.map(({ document, ...request }) => ({
      ...request,
      document: Object.fromEntries(Object.entries(document).map(([key, value]) => [key, previewValue(value)])),
    })),
    skipped: plan.skipped,
    note: 'Preview only: nothing was published. For a new item, identifiers and links are placeholders until it is published.',
  };
};

export const crossPublishItem = async ({ kind, item, form, authorName }) => {
  const result = { published: [], failed: [], skipped: [] };
  if (!hasCrossPublishSelection(form?.crossPublish)) return result;

  let plan;
  try {
    plan = await planCrossPublish({ kind, item, form, authorName });
  } catch (error) {
    result.failed.push({ destination: 'all', error: error?.message || 'Cross-publishing could not be prepared.' });
    return result;
  }
  result.skipped = plan.skipped;

  for (const resource of plan.resources) {
    try {
      await requestQortal(toPublishRequest(resource, authorName));
      result.published.push({ destination: resource.destination, identifier: resource.identifier });
    } catch (error) {
      result.failed.push({ destination: resource.destination, error: error?.message || 'Publishing failed.' });
    }
  }
  return result;
};

const LABELS = { qtube: 'Q-Tube', quitter: 'Quitter', all: 'Cross-publishing' };

export const describeCrossPublishResult = ({ published, failed, skipped }) => [
  published.length ? `Also published to ${published.map(({ destination }) => LABELS[destination]).join(' and ')}.` : '',
  ...skipped.map(({ destination, reason }) => `${LABELS[destination]}: ${reason}`),
  ...failed.map(({ destination, error }) => `${LABELS[destination]} failed: ${error}`),
].filter(Boolean).join(' ');
