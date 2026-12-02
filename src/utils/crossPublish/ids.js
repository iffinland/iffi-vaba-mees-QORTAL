// Cross-app identifier math for qapp-core based Q-Apps (Quitter, and TorQ, which reads the same data).
//
// Mirrors qapp-core 1.0.79 (the version locked by Quitter master 4e4246c):
//   hashWord(word, strength, salt) = safeBase64(base64(SHA-256(salt + word))).slice(0, strength)
//   safeBase64: '+' -> '.', '/' -> '~', '_' -> '!', trailing '=' removed
//   buildIdentifier(entity, parent) = `${app}-${entity}-${parent}-${uid}-v1`
//     app = hashWord(appName, 14), entity = hashWord(entityType, 6),
//     parent = hashWord(parentId, 14), or 14 zeros without a parent.
// qapp-core draws a random 15-character alphanumeric uid; this app derives a deterministic one
// instead, so a retry targets the same QDN coordinate rather than creating a second post.
// Pure: no Qortal calls and no imports from other apps.

export const QAPP_COLLISION = Object.freeze({ HIGH: 14, ENTITY_LABEL: 6, PARENT_REF: 14 });
export const QAPP_IDENTIFIER_VERSION = 'v1';
// qapp-core's ShortUniqueId length; hex characters are a subset of its alphanumeric dictionary.
export const QAPP_UID_LENGTH = 15;

const safeBase64 = (base64) => base64.replace(/\+/g, '.').replace(/\//g, '~').replace(/_/g, '!').replace(/=+$/, '');

const bytesToBase64 = (bytes) => {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const sha256 = async (text) => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('SHA-256 is not available, so a cross-app identifier cannot be built.');
  return new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
};

export const qappHashWord = async (word, collisionStrength, publicSalt) =>
  safeBase64(bytesToBase64(await sha256(String(publicSalt) + String(word)))).slice(0, collisionStrength);

// Deterministic token: the same seed always yields the same token.
export const stableToken = async (seed, length = QAPP_UID_LENGTH) =>
  Array.from(await sha256(seed), (byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, length);

const parentHash = (parentId, publicSalt) => (parentId
  ? qappHashWord(parentId, QAPP_COLLISION.PARENT_REF, publicSalt)
  : Promise.resolve('0'.repeat(QAPP_COLLISION.PARENT_REF)));

// The prefix the other app searches with (`prefix: true`).
export const buildQappSearchPrefix = async ({ appName, publicSalt, entityType, parentId }) => {
  const app = await qappHashWord(appName, QAPP_COLLISION.HIGH, publicSalt);
  const entity = await qappHashWord(entityType, QAPP_COLLISION.ENTITY_LABEL, publicSalt);
  return `${app}-${entity}-${await parentHash(parentId, publicSalt)}-`;
};

export const buildQappIdentifier = async ({ appName, publicSalt, entityType, parentId, uid }) =>
  `${await buildQappSearchPrefix({ appName, publicSalt, entityType, parentId })}${uid}-${QAPP_IDENTIFIER_VERSION}`;
