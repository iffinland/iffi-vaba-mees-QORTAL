// Subwire article/episode adapter. Pure: no Qortal calls, no DOM, and no imports from Subwire.
//
// Verified against Subwire master a933a6c (equal to upstream HEAD) with qapp-core 1.0.79:
//   - src/AppWrapper.tsx: appName 'subwire' (useTestIdentifiers is false); src/qapp-config.ts: salt.
//   - src/utils/articleQdn.ts publishArticle():
//       * public identifiers: buildIdentifier(type === 'episode' ? 'SUBWIRE_EPISODE' : 'SUBWIRE_ARTICLE',
//         'SUBWIRE_ROOT'); DiscoverPage and ProfilePage search both prefixes.
//       * the article is one DOCUMENT { title, subtitle, content, coverImage: { name, src }, images,
//         media, timestamp, name, type: 'essay' | 'episode', published: true }, with resource title
//         truncated to 75 bytes and description (the subtitle) to 180 bytes.
//       * coverImage.src is base64 without the data: prefix; a cover is required for both types.
//       * an episode's media[] holds { identifier, service: 'DOCUMENT', name, mimeType }, each pointing
//         at a Q-Tube style video metadata DOCUMENT whose videoReference names the VIDEO resource.
//   - src/pages/ArticlePage.tsx: content goes through marked (raw HTML passes through), media with a
//     video/ mimeType are played by fetching that metadata DOCUMENT (hooks/useVideoMetadata.ts).

import { buildQappIdentifier, stableToken } from './ids.js';

export const SUBWIRE_APP_NAME = 'subwire';
export const SUBWIRE_PUBLIC_SALT = '0drEPfUciLNhQZF9NFBg6RLnwcff/g3Ic7mm3VrIJKw=';
export const SUBWIRE_ENTITY_ROOT = 'SUBWIRE_ROOT';
export const SUBWIRE_ENTITY_ARTICLE = 'SUBWIRE_ARTICLE';
export const SUBWIRE_ENTITY_EPISODE = 'SUBWIRE_EPISODE';
// DEFAULT: Subwire stores public episode videos under Q-Tube identifiers, which would list them on
// Q-Tube. Without the Q-Tube box the metadata is published under an article-scoped identifier
// instead, built like Subwire's own audio metadata (buildIdentifier(articleId, 'ARTICLE_AUDIO')).
export const SUBWIRE_ENTITY_VIDEO = 'ARTICLE_VIDEO';
export const SUBWIRE_TITLE_MAX_BYTES = 75;
export const SUBWIRE_DESCRIPTION_MAX_BYTES = 180;

const VIDEO_MIME_TYPES = Object.freeze({
  mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime',
});

const extensionOf = (filename) => (/\.([a-z0-9]{1,10})$/i.exec(String(filename || ''))?.[1] || '').toLowerCase();

// Subwire only plays media whose mimeType starts with 'video/'.
export const videoMimeType = (filename, fallback = '') =>
  (String(fallback).startsWith('video/') ? fallback : VIDEO_MIME_TYPES[extensionOf(filename)] || 'video/mp4');

export const truncateBytes = (text, maxBytes) => {
  const encoder = new TextEncoder();
  let used = 0;
  let result = '';
  for (const char of String(text || '').trim()) {
    used += encoder.encode(char).length;
    if (used > maxBytes) break;
    result += char;
  }
  return result;
};

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const attributeOf = (attributes, name) =>
  new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(attributes)?.slice(2, 4).find((value) => value !== undefined);

// The video attachments of a rich text body, in document order. Matches the markup that
// richTextAttachments.js writes: <span data-attachment="ivm_att_..." data-kind="video">name</span>.
export const findVideoAttachments = (html) => {
  const found = [];
  const seen = new Set();
  for (const [, attributes, text] of String(html || '').matchAll(/<span\b([^>]*)>([^<]*)<\/span>/gi)) {
    const id = attributeOf(attributes, 'data-attachment');
    if (attributeOf(attributes, 'data-kind') !== 'video' || !/^ivm_att_[a-z0-9]{20,40}$/.test(id || '') || seen.has(id)) continue;
    seen.add(id);
    found.push({ id, filename: text.trim() });
  }
  return found;
};

export const subwireArticleType = (videos) => (videos.length ? 'episode' : 'essay');

export const subwireArticleIdentifier = async ({ type, seed }) => buildQappIdentifier({
  appName: SUBWIRE_APP_NAME,
  publicSalt: SUBWIRE_PUBLIC_SALT,
  entityType: type === 'episode' ? SUBWIRE_ENTITY_EPISODE : SUBWIRE_ENTITY_ARTICLE,
  parentId: SUBWIRE_ENTITY_ROOT,
  uid: await stableToken(seed),
});

export const subwireVideoMetadataIdentifier = async ({ articleIdentifier, seed }) => buildQappIdentifier({
  appName: SUBWIRE_APP_NAME,
  publicSalt: SUBWIRE_PUBLIC_SALT,
  entityType: articleIdentifier,
  parentId: SUBWIRE_ENTITY_VIDEO,
  uid: await stableToken(seed),
});

// Subwire requires article content; a video without a description gets its title as content.
export const subwireContent = ({ html, title }) =>
  (String(html || '').replace(/<[^>]*>/g, '').trim() ? String(html) : `<p>${escapeHtml(String(title || '').trim())}</p>`);

export const buildSubwireArticle = ({
  title, subtitle = '', contentHtml, coverBase64, coverName = 'cover.jpg', media = [], name, timestamp,
}) => ({
  title: String(title || '').trim(),
  ...(String(subtitle).trim() ? { subtitle: String(subtitle).trim() } : {}),
  content: subwireContent({ html: contentHtml, title }),
  coverImage: { name: coverName, src: coverBase64 },
  ...(media.length ? { media } : {}),
  timestamp,
  name,
  type: subwireArticleType(media),
  published: true,
});

// Fail-closed check of what Subwire needs to list and open the article.
export const isValidSubwireArticle = (article) => Boolean(
  article && typeof article === 'object'
  && typeof article.title === 'string' && article.title.trim()
  && typeof article.content === 'string' && article.content.trim()
  && typeof article.coverImage?.src === 'string' && article.coverImage.src && !article.coverImage.src.startsWith('data:')
  && typeof article.name === 'string' && article.name.trim()
  && Number.isFinite(article.timestamp)
  && article.published === true
  && (article.type === 'essay'
    ? !article.media
    : article.type === 'episode' && Array.isArray(article.media) && article.media.length > 0
      && article.media.every((item) => item.identifier && item.service === 'DOCUMENT' && item.name
        && String(item.mimeType || '').startsWith('video/'))),
);
