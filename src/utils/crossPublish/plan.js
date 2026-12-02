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

export const CROSS_PUBLISH_LABELS = Object.freeze({ qtube: 'Q-Tube', quitter: 'Quitter' });

// Subwire is deliberately absent: its source supports video episodes, so its scope is pending
// the owner's decision. TorQ reads Quitter's data and needs no destination of its own.
export const CROSS_PUBLISH_DESTINATIONS = Object.freeze({
  video: Object.freeze(['qtube', 'quitter']),
  blog: Object.freeze(['quitter']),
});

export const emptyCrossPublishSelections = () => ({ qtube: false, quitter: false });

export const hasCrossPublishSelection = (selections) =>
  Boolean(selections && Object.values(selections).some(Boolean));

const seedFor = (kind, identifier, destination) => `ivm|${kind}:${identifier}|${destination}`;

export const quitterIdentifierFor = (kind, identifier) => quitterPostIdentifier(seedFor(kind, identifier, 'quitter'));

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

// Validation the publish form runs before anything is published.
export const crossPublishProblem = ({ kind, selections, quitterText, link, qtube }) => {
  const allowed = CROSS_PUBLISH_DESTINATIONS[kind] || [];
  for (const [destination, selected] of Object.entries(selections || {})) {
    if (selected && !allowed.includes(destination)) return `${CROSS_PUBLISH_LABELS[destination] || destination} is not available here.`;
  }
  if (selections?.qtube) {
    const reason = qtubeUnavailableReason(qtube || {});
    if (reason) return reason;
  }
  if (selections?.quitter) return quitterTextProblem(quitterText, link);
  return '';
};

/**
 * @param {object} input
 * @param {'video'|'blog'} input.kind
 * @param {{identifier: string, title?: string, descriptionHtml?: string, qdnVideo?: object}} input.item
 * @param {{qtube?: boolean, quitter?: boolean}} input.selections
 * @param {string} input.publisherName   QDN name that signs every resource
 * @param {string} input.link            qortal:// link to the post or video in this app
 * @param {string} [input.quitterText]   announcement template with {link}
 * @param {boolean} [input.quitterAlreadyPosted]
 * @param {string|null} [input.videoImage]  data URL for Q-Tube's videoImage
 * @param {number} [input.durationSeconds]
 * @param {number} [input.fileSize]
 * @param {string} [input.mimeType]
 * @param {number} [input.timestamp]
 */
export const buildCrossPublishPlan = async (input) => {
  const {
    kind, item, selections, publisherName, link, quitterText = '', quitterAlreadyPosted = false,
    videoImage = null, durationSeconds = 0, fileSize = 0, mimeType = '', timestamp = Date.now(),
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

  if (selections.qtube) {
    const seed = seedFor(kind, item.identifier, 'qtube');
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
      identifier: await qtubeMetadataIdentifier(seed),
      document: metadata,
      title: metadata.title.slice(0, QTUBE_TITLE_MAX),
      description: qtubeResourceDescription(metadata),
      tag1: QTUBE_VIDEO_BASE,
      filename: QTUBE_METADATA_FILENAME,
    });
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
