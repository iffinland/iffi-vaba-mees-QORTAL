// Link helpers for the rich text editor. Pure functions, no DOM access, so they run under node --test.

export const LINK_URL_ERROR = 'Enter a full link that starts with http:// or https://.';

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// Returns { url } with a normalized http(s) URL, or { error } for anything else.
export const validateLinkUrl = (input) => {
  const value = String(input ?? '').trim();
  if (!value) return { error: 'Enter a link.' };
  // Require a host right after "//", so the URL parser cannot reinterpret input like "http:///path".
  if (!/^https?:\/\/[^\s/?#\\]/i.test(value)) return { error: LINK_URL_ERROR };
  try {
    const parsed = new URL(value);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
      return { error: LINK_URL_ERROR };
    }
    return { url: parsed.href };
  } catch {
    return { error: LINK_URL_ERROR };
  }
};

// Builds the markup inserted at the caret. Empty text falls back to the URL itself.
// Whitespace around the text (common in double-click selections) stays outside the link.
export const buildLinkHtml = ({ text, url }) => {
  const [, before, label, after] = String(text ?? '').match(/^(\s*)([\s\S]*?)(\s*)$/);
  const anchor = `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label || url)}</a>`;
  return label ? `${escapeHtml(before)}${anchor}${escapeHtml(after)}` : anchor;
};
