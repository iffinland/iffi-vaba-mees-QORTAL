// Quitter announcement adapter. Pure: no Qortal calls and no imports from Quitter.
//
// Verified against Qortal/Quitter master 4e4246c:
//   - src/qapp-config.ts + AppWrapper.tsx: appName 'quitter' with the public salt below.
//   - src/utils/postQdn.ts: a public post is a DOCUMENT at
//     buildIdentifier(ENTITY_POST = 'POST', ENTITY_ROOT = 'ROOT') with payload { text, timestamp, name }.
//   - src/components/Post.tsx: MAX_TEXT_LENGTH = 280 before the feed collapses the text.
// TorQ reads the same QDN data, so these identifiers also serve TorQ.

import { buildQappIdentifier, stableToken } from './ids.js';

export const QUITTER_APP_NAME = 'quitter';
export const QUITTER_PUBLIC_SALT = '6hMqDBxky6j1G2wZEHgIiOeApj3x3CP8LQwg0Ok0RVc=';
export const QUITTER_POST_ENTITY = 'POST';
export const QUITTER_ROOT_ENTITY = 'ROOT';
export const QUITTER_TEXT_LIMIT = 280;
// DEFAULT: the editable announcement uses {link} as a placeholder for the post or video link,
// because the link of a new item is only known after its identifier is assigned at publish time.
export const QUITTER_LINK_PLACEHOLDER = '{link}';

export const quitterPostIdentifier = async (seed) => buildQappIdentifier({
  appName: QUITTER_APP_NAME,
  publicSalt: QUITTER_PUBLIC_SALT,
  entityType: QUITTER_POST_ENTITY,
  parentId: QUITTER_ROOT_ENTITY,
  uid: await stableToken(seed),
});

const collapse = (value) => String(value || '').replace(/\s+/g, ' ').trim();

export const defaultQuitterTemplate = ({ kind, title }) => {
  const label = kind === 'video' ? 'New video' : 'New blog post';
  const heading = collapse(title) ? `${label}: ${collapse(title)}` : label;
  return `${heading}\n\n${QUITTER_LINK_PLACEHOLDER}`;
};

export const fillQuitterTemplate = (template, link) =>
  String(template || '').split(QUITTER_LINK_PLACEHOLDER).join(link).trim();

// Returns an owner-facing problem, or '' when the text can be published.
export const quitterTextProblem = (template, link) => {
  if (!String(template || '').includes(QUITTER_LINK_PLACEHOLDER)) {
    return `The Quitter announcement must contain ${QUITTER_LINK_PLACEHOLDER}, which becomes the link.`;
  }
  const text = fillQuitterTemplate(template, link);
  if (text.length > QUITTER_TEXT_LIMIT) {
    return `The Quitter announcement is ${text.length} characters with the link; Quitter shows ${QUITTER_TEXT_LIMIT}. Shorten it.`;
  }
  return '';
};

export const buildQuitterPost = ({ text, name, timestamp }) => ({
  text: String(text || '').trim(),
  timestamp: Number(timestamp) || Date.now(),
  name: String(name || '').trim(),
});

// Mirrors what Quitter's Post component reads.
export const isValidQuitterPost = (post) => Boolean(
  post && typeof post === 'object'
  && typeof post.text === 'string' && post.text.trim()
  && typeof post.timestamp === 'number' && Number.isFinite(post.timestamp)
  && typeof post.name === 'string' && post.name.trim(),
);
