// Turns the owner's cross-publish checkboxes into concrete QDN resources. Pure: nothing here
// publishes, so the same plan can be previewed and tested. Each destination produces only its
// own resources, and an empty selection produces none.

import {
  buildQTubeMetadata, isQTubePlayable, isValidQTubeMetadata, QTUBE_PLAYABLE_EXTENSIONS,
  QTUBE_METADATA_FILENAME, QTUBE_TITLE_MAX, QTUBE_VIDEO_BASE, qtubeMetadataIdentifier, qtubeResourceDescription,
} from './qtube.js';
import { stableToken } from './ids.js';
import {
  buildQuitterPost, fillQuitterTemplate, isValidQuitterPost, quitterPostIdentifier, quitterTextProblem,
} from './quitter.js';
import {
  buildSubwireArticle, findVideoAttachments, isValidSubwireArticle, subwireArticleIdentifier, subwireArticleType,
  subwireVideoMetadataIdentifier, SUBWIRE_DESCRIPTION_MAX_BYTES, SUBWIRE_TITLE_MAX_BYTES, truncateBytes, videoMimeType,
} from './subwire.js';

export const CROSS_PUBLISH_LABELS = Object.freeze({ qtube: 'Q-Tube', subwire: 'Subwire', quitter: 'Quitter' });

// TorQ reads Quitter's data and needs no destination of its own.
export const CROSS_PUBLISH_DESTINATIONS = Object.freeze({
  video: Object.freeze(['qtube', 'subwire', 'quitter']),
  blog: Object.freeze(['subwire', 'quitter']),
});

export const emptyCrossPublishSelections = () => ({ qtube: false, subwire: false, quitter: false });

export const hasCrossPublishSelection = (selections) =>
  Boolean(selections && Object.values(selections).some(Boolean));

const seedFor = (kind, identifier, destination) => `ivm|${kind}:${identifier}|${destination}`;

export const quitterIdentifierFor = (kind, identifier) => quitterPostIdentifier(seedFor(kind, identifier, 'quitter'));

// Where this item's Q-Tube metadata lives (video pages only).
export const qtubeIdentifierFor = (kind, identifier) => qtubeMetadataIdentifier(seedFor(kind, identifier, 'qtube'));

// Where this item's Subwire article lives. The entity follows the type, which follows the item's
// videos, exactly as buildCrossPublishPlan derives it.
export const subwireIdentifierFor = ({ kind, item }) => subwireArticleIdentifier({
  type: subwireArticleType(subwireVideosFor({ kind, item, fileSize: 0, mimeType: '', attachmentFiles: {} })),
  seed: seedFor(kind, item.identifier, 'subwire'),
});

// Why Q-Tube is unavailable for a video, or '' when it can be offered.
export const qtubeUnavailableReason = ({ title, sourceType, filename }) => {
  if (sourceType !== 'upload') {
    return sourceType === 'qtube'
      ? 'This video already lives on Q-Tube.'
      : 'Only videos uploaded from this site can be listed on Q-Tube.';
  }
  if (!filename) return 'Select the video file to list it on Q-Tube.';
  if (!isQTubePlayable(filename)) {
    return `Q-Tube plays ${QTUBE_PLAYABLE_EXTENSIONS.join(', ').toUpperCase()} files only.`;
  }
  if (!String(title || '').trim()) return 'Q-Tube needs a video title.';
  return '';
};

// Why Subwire is unavailable for an item, or '' when it can be offered.
export const subwireUnavailableReason = ({ kind, title, sourceType, filename }) => {
  if (kind === 'video') {
    // DEFAULT: a video page becomes a Subwire episode only when its file was uploaded here; a Q-Tube
    // or bridge video belongs to another publisher, so there is nothing of ours to reference.
    if (sourceType !== 'upload') return 'Only videos uploaded from this site can be published to Subwire.';
    if (!filename) return 'Select the video file to publish it to Subwire.';
  }
  if (!String(title || '').trim()) return 'Subwire needs a title.';
  return '';
};

// Validation the publish form runs before anything is published.
export const crossPublishProblem = ({ kind, selections, quitterText, link, qtube, subwire }) => {
  const allowed = CROSS_PUBLISH_DESTINATIONS[kind] || [];
  for (const [destination, selected] of Object.entries(selections || {})) {
    if (selected && !allowed.includes(destination)) return `${CROSS_PUBLISH_LABELS[destination] || destination} is not available here.`;
  }
  if (selections?.qtube) {
    const reason = qtubeUnavailableReason(qtube || {});
    if (reason) return reason;
  }
  if (selections?.subwire) {
    const reason = subwireUnavailableReason({ kind, ...(subwire || qtube || {}) });
    if (reason) return reason;
  }
  if (selections?.quitter) return quitterTextProblem(quitterText, link);
  return '';
};

/**
 * @param {object} input
 * @param {'video'|'blog'} input.kind
 * @param {{identifier: string, title?: string, descriptionHtml?: string, qdnVideo?: object}} input.item
 * @param {{qtube?: boolean, subwire?: boolean, quitter?: boolean}} input.selections
 * @param {string} input.publisherName   QDN name that signs every resource
 * @param {string} input.link            qortal:// link to the post or video in this app
 * @param {string} [input.quitterText]   announcement template with {link}
 * @param {boolean} [input.quitterAlreadyPosted]
 * @param {string|null} [input.videoImage]  data URL of the item's own thumbnail or featured image
 * @param {string} [input.coverBase64]       Subwire cover: videoImage's base64, or a generated cover
 * @param {Object<string, {size?: number, mimeType?: string}>} [input.attachmentFiles]  new attachment files
 * @param {number} [input.durationSeconds]
 * @param {number} [input.fileSize]
 * @param {string} [input.mimeType]
 * @param {number} [input.timestamp]
 */
export const buildCrossPublishPlan = async (input) => {
  const {
    kind, item, selections, publisherName, link, quitterText = '', quitterAlreadyPosted = false,
    videoImage = null, durationSeconds = 0, fileSize = 0, mimeType = '', timestamp = Date.now(),
    coverBase64 = '', attachmentFiles = {},
  } = input;
  const resources = [];
  const skipped = [];
  if (!hasCrossPublishSelection(selections)) return { resources, skipped };
  if (!item?.identifier) throw new Error('Cross-publishing needs the published item identifier.');
  if (!String(publisherName || '').trim()) throw new Error('Cross-publishing needs the publisher name.');

  const problem = crossPublishProblem({
    kind,
    selections,
    quitterText,
    link,
    qtube: { title: item.title, sourceType: item.qdnVideo ? 'upload' : item.sourceType, filename: item.qdnVideo?.filename },
  });
  if (problem) throw new Error(problem);

  const qtubeSeed = seedFor(kind, item.identifier, 'qtube');
  const qtubeIdentifier = kind === 'video' ? await qtubeIdentifierFor(kind, item.identifier) : '';

  if (selections.qtube) {
    const seed = qtubeSeed;
    const metadata = buildQTubeMetadata({
      title: item.title,
      descriptionHtml: item.descriptionHtml,
      videoReference: item.qdnVideo,
      filename: item.qdnVideo?.filename,
      mimeType,
      fileSize,
      durationSeconds,
      videoImage,
      token: await stableToken(seed),
    });
    if (!isValidQTubeMetadata(metadata)) throw new Error('The generated Q-Tube metadata is not valid.');
    resources.push({
      destination: 'qtube',
      service: 'DOCUMENT',
      identifier: qtubeIdentifier,
      document: metadata,
      title: metadata.title.slice(0, QTUBE_TITLE_MAX),
      description: qtubeResourceDescription(metadata),
      tag1: QTUBE_VIDEO_BASE,
      filename: QTUBE_METADATA_FILENAME,
    });
  }

  if (selections.subwire) {
    resources.push(...await buildSubwireResources({
      kind, item, publisherName, videoImage, coverBase64, durationSeconds, fileSize, mimeType, timestamp, attachmentFiles,
      qtubeIdentifier: selections.qtube ? qtubeIdentifier : '',
    }));
  }

  if (selections.quitter) {
    const identifier = await quitterIdentifierFor(kind, item.identifier);
    if (quitterAlreadyPosted) {
      skipped.push({ destination: 'quitter', identifier, reason: 'Already announced on Quitter; announcements are not repeated on edits.' });
    } else {
      const post = buildQuitterPost({ text: fillQuitterTemplate(quitterText, link), name: publisherName, timestamp });
      if (!isValidQuitterPost(post)) throw new Error('The generated Quitter announcement is not valid.');
      resources.push({ destination: 'quitter', service: 'DOCUMENT', identifier, document: post });
    }
  }

  return { resources, skipped };
};

// The videos an item contributes to a Subwire episode: the uploaded video of a video page, or the
// video attachments in a blog post body.
const subwireVideosFor = ({ kind, item, fileSize, mimeType, attachmentFiles }) => {
  if (kind === 'video') {
    return item.qdnVideo?.identifier
      ? [{ key: 'video', reference: item.qdnVideo, filename: item.qdnVideo.filename, size: fileSize, mimeType }]
      : [];
  }
  // DEFAULT: every video attachment of the post becomes one episode media item, in document order.
  return findVideoAttachments(item.contentHtml).map(({ id, filename }) => ({
    key: id,
    reference: { service: 'VIDEO', name: item.authorName, identifier: id },
    filename,
    size: attachmentFiles[id]?.size || 0,
    mimeType: attachmentFiles[id]?.mimeType || '',
  }));
};

const buildSubwireResources = async ({
  kind, item, publisherName, videoImage, coverBase64, durationSeconds, fileSize, mimeType, timestamp,
  attachmentFiles, qtubeIdentifier,
}) => {
  if (!coverBase64) throw new Error('Subwire needs a cover image.');
  const seed = seedFor(kind, item.identifier, 'subwire');
  const videos = subwireVideosFor({ kind, item, fileSize, mimeType, attachmentFiles });
  // A post with a video is an episode; the identifier entity follows the type, like in Subwire.
  const articleIdentifier = await subwireIdentifierFor({ kind, item });
  const resources = [];
  const media = [];

  for (const video of videos) {
    const type = videoMimeType(video.filename, video.mimeType);
    const reference = { ...video.reference, name: video.reference.name || publisherName };
    // With the Q-Tube box ticked, the episode reuses the Q-Tube metadata instead of a second copy.
    if (kind === 'video' && qtubeIdentifier) {
      media.push({ identifier: qtubeIdentifier, service: 'DOCUMENT', name: publisherName, mimeType: type });
      continue;
    }
    const mediaSeed = `${seed}|media:${video.key}`;
    const metadata = buildQTubeMetadata({
      title: kind === 'video' ? item.title : `${item.title} - ${video.filename}`,
      descriptionHtml: kind === 'video' ? item.descriptionHtml : '',
      videoReference: reference,
      filename: video.filename,
      mimeType: type,
      fileSize: video.size,
      durationSeconds: kind === 'video' ? durationSeconds : 0,
      videoImage,
      token: await stableToken(mediaSeed),
    });
    if (!isValidQTubeMetadata(metadata)) throw new Error('The generated Subwire video metadata is not valid.');
    const identifier = await subwireVideoMetadataIdentifier({ articleIdentifier, seed: mediaSeed });
    resources.push({
      destination: 'subwire',
      service: 'DOCUMENT',
      identifier,
      document: metadata,
      title: truncateBytes(metadata.title, SUBWIRE_TITLE_MAX_BYTES),
      filename: QTUBE_METADATA_FILENAME,
    });
    media.push({ identifier, service: 'DOCUMENT', name: publisherName, mimeType: type });
  }

  const article = buildSubwireArticle({
    title: item.title,
    contentHtml: kind === 'video' ? item.descriptionHtml : item.contentHtml,
    coverBase64,
    media,
    name: publisherName,
    // DEFAULT: the item's own creation time, so republishing after an edit keeps Subwire's date.
    timestamp: Number.isFinite(item.created) ? item.created : timestamp,
  });
  if (!isValidSubwireArticle(article)) throw new Error('The generated Subwire article is not valid.');
  resources.push({
    destination: 'subwire',
    service: 'DOCUMENT',
    identifier: articleIdentifier,
    document: article,
    title: truncateBytes(article.title, SUBWIRE_TITLE_MAX_BYTES),
    description: truncateBytes(article.subtitle || '', SUBWIRE_DESCRIPTION_MAX_BYTES),
  });
  return resources;
};
