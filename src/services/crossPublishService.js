// Publishes the optional cross-app copies (Q-Tube metadata, Subwire article or episode, Quitter
// announcement) of a video or blog post after the item itself was published. Nothing is published unless the owner ticked a
// destination; each destination is published and reported on its own.
import { buildCrossPublishPlan, hasCrossPublishSelection, quitterIdentifierFor } from '../utils/crossPublish/plan';
import { generateTitleCoverBase64 } from '../utils/generatedCover';
import { sanitizeHtml } from '../utils/htmlSanitizer';
import { encodeObjectToBase64, requestQortal } from '../utils/qortalClient';
import { isOwnerName } from '../utils/siteConfig';
import { BLOG_COVER_MAX_DIMENSION, renderCoverBase64Once, VIDEO_THUMBNAIL_MAX_DIMENSION } from '../utils/thumbnailImage';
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

// The image chosen in this publish: the video thumbnail (frame or upload) or the blog featured
// image. It is rendered exactly like the item's own THUMBNAIL resource and shared, so Q-Tube's
// videoImage and the Subwire cover carry the same bytes as that resource.
// DEFAULT: an edit without a newly chosen image has none here (videoImage stays null).
const itemImageBase64 = async (kind, form) => {
  const file = kind === 'video' ? form.thumbnailFile : form.coverFile;
  if (!file) return '';
  return renderCoverBase64Once(file, kind === 'video' ? VIDEO_THUMBNAIL_MAX_DIMENSION : BLOG_COVER_MAX_DIMENSION);
};

const attachmentFilesOf = (form) => Object.fromEntries(
  Array.from(form.attachments instanceof Map ? form.attachments : [], ([id, file]) => [id, { size: file?.size || 0, mimeType: file?.type || '' }]),
);

// Other apps render this HTML as-is, so it is sanitized again before it leaves this app.
const sanitizedItem = (kind, item) => (kind === 'blog'
  ? { ...item, contentHtml: sanitizeHtml(item.contentHtml) }
  : { ...item, descriptionHtml: sanitizeHtml(item.descriptionHtml) });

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

  const imageBase64 = selections.qtube || selections.subwire ? await itemImageBase64(kind, form) : '';
  return buildCrossPublishPlan({
    kind,
    item: sanitizedItem(kind, item),
    selections,
    publisherName: authorName,
    link: buildCrossPublishLink(kind, item.identifier),
    quitterText: form.quitterText,
    videoImage: imageBase64 ? `data:image/jpeg;base64,${imageBase64}` : null,
    coverBase64: selections.subwire ? imageBase64 || generateTitleCoverBase64({ title: item.title }) : '',
    attachmentFiles: attachmentFilesOf(form),
    durationSeconds: form.videoDuration || 0,
    fileSize: form.videoFile?.size || 0,
    mimeType: form.videoFile?.type || '',
    // The announcement is a first-publish action: an existing Quitter post is never repeated.
    quitterAlreadyPosted: selections.quitter
      ? await resourceExists({ name: authorName, identifier: await quitterIdentifierFor(kind, item.identifier) })
      : false,
  });
};

// Long data URLs and base64 images are shortened so the preview stays readable.
const shorten = (value) => `${value.slice(0, 60)}... (${value.length} characters)`;
const previewValue = (key, value) => {
  if (typeof value === 'string' && value.startsWith('data:') && value.length > 120) return shorten(value);
  if (key === 'coverImage' && typeof value?.src === 'string' && value.src.length > 120) return { ...value, src: shorten(value.src) };
  if (key === 'content' && typeof value === 'string' && value.length > 400) return shorten(value);
  return value;
};

export const previewCrossPublish = async (input) => {
  const plan = await planCrossPublish(input);
  return {
    willPublish: plan.resources.map(({ document, ...request }) => ({
      ...request,
      document: Object.fromEntries(Object.entries(document).map(([key, value]) => [key, previewValue(key, value)])),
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

  const failedDestinations = new Set();
  for (const resource of plan.resources) {
    // A destination's resources depend on each other (Subwire media before its article): stop that
    // destination at its first failure instead of publishing an article with a missing video.
    if (failedDestinations.has(resource.destination)) continue;
    try {
      await requestQortal(toPublishRequest(resource, authorName));
      result.published.push({ destination: resource.destination, identifier: resource.identifier });
    } catch (error) {
      failedDestinations.add(resource.destination);
      result.failed.push({ destination: resource.destination, error: error?.message || 'Publishing failed.' });
    }
  }
  return result;
};

const LABELS = { qtube: 'Q-Tube', subwire: 'Subwire', quitter: 'Quitter', all: 'Cross-publishing' };

export const describeCrossPublishResult = ({ published, failed, skipped }) => [
  published.length
    ? `Also published to ${[...new Set(published.map(({ destination }) => LABELS[destination]))].join(' and ')}.`
    : '',
  ...skipped.map(({ destination, reason }) => `${LABELS[destination]}: ${reason}`),
  ...failed.map(({ destination, error }) => `${LABELS[destination]} failed: ${error}`),
].filter(Boolean).join(' ');
