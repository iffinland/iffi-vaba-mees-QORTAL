// Q-Tube metadata adapter. Pure: no Qortal calls and no imports from Q-Tube.
//
// Verified against Qortal/q-tube main 68c3ea7:
//   - src/constants/Identifiers.ts: QTUBE_VIDEO_BASE = 'qtube_vid_'.
//   - useVideoPublishingWorkflow.tsx: with an existing video reference, Q-Tube publishes ONLY a
//     metadata DOCUMENT at `<identifier>_metadata` (tag1 'qtube_vid_', filename
//     'video_metadata.json') whose videoReference points at the existing VIDEO resource.
//     videoImage is a data URL string (Q-Tube itself stores a compressed WebP data URL).
//   - src/utils/checkStructure.ts: a video is discoverable only with a non-empty title,
//     a non-empty filename, and a videoReference with name, identifier and a valid service;
//     duration is optional but must be a non-negative number when present.
//   - Q-Tube's home feed searches DOCUMENT resources with identifier prefix 'qtube_vid_'.

import { stableToken } from './ids.js';

export const QTUBE_VIDEO_BASE = 'qtube_vid_';
export const QTUBE_METADATA_SUFFIX = '_metadata';
export const QTUBE_METADATA_FILENAME = 'video_metadata.json';
export const QTUBE_TITLE_MAX = 50;
export const QTUBE_CATEGORY_OTHER = 99;
// Containers the Q-Tube player streams; it rejects MKV and HEVC uploads.
export const QTUBE_PLAYABLE_EXTENSIONS = Object.freeze(['mp4', 'm4v', 'webm', 'ogv']);
const QTUBE_TOKEN_LENGTH = 12;

const extensionOf = (filename) => (/\.([a-z0-9]{1,10})$/i.exec(String(filename || ''))?.[1] || '').toLowerCase();

export const isQTubePlayable = (filename) => QTUBE_PLAYABLE_EXTENSIONS.includes(extensionOf(filename));

// Deterministic metadata identifier, so editing the video updates the same Q-Tube entry.
export const qtubeMetadataIdentifier = async (seed) =>
  `${QTUBE_VIDEO_BASE}${await stableToken(seed, QTUBE_TOKEN_LENGTH)}${QTUBE_METADATA_SUFFIX}`;

const plainText = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

export const buildQTubeMetadata = ({
  title, descriptionHtml = '', videoReference, filename, mimeType = '', fileSize = 0,
  durationSeconds = 0, videoImage = null, token,
}) => {
  const code = String(token).slice(0, 5);
  const duration = Number(durationSeconds);
  return {
    title: String(title || '').trim(),
    version: 1,
    fullDescription: plainText(descriptionHtml),
    htmlDescription: String(descriptionHtml || ''),
    videoImage: typeof videoImage === 'string' && videoImage.startsWith('data:image/') ? videoImage : null,
    videoReference: {
      name: videoReference?.name || '',
      identifier: videoReference?.identifier || '',
      service: videoReference?.service || 'VIDEO',
    },
    extracts: [],
    commentsId: `${QTUBE_VIDEO_BASE}_cm_${String(token).slice(0, 8)}`,
    category: String(QTUBE_CATEGORY_OTHER),
    subcategory: '',
    code,
    videoType: mimeType || 'video/mp4',
    filename: String(filename || '').trim(),
    fileSize: Number(fileSize) || 0,
    // DEFAULT: an unknown duration is written as 0 (Q-Tube accepts any non-negative number).
    duration: Number.isFinite(duration) && duration >= 0 ? Math.round(duration) : 0,
  };
};

// Mirror of Q-Tube's isValidVideoMetadata, used as a fail-closed check before publishing.
export const isValidQTubeMetadata = (video) => Boolean(
  video && typeof video === 'object'
  && typeof video.title === 'string' && video.title.trim()
  && typeof video.filename === 'string' && video.filename.trim()
  && video.videoReference?.name && video.videoReference?.identifier && video.videoReference?.service
  && (video.duration === undefined || video.duration === null
    || (typeof video.duration === 'number' && !Number.isNaN(video.duration) && video.duration >= 0)),
);

// Core resource metadata Q-Tube writes next to the document (category marker + 150 chars).
export const qtubeResourceDescription = (metadata) =>
  `**category:${metadata.category};subcategory:${metadata.subcategory};code:${metadata.code}**`
  + metadata.fullDescription.slice(0, 150);
