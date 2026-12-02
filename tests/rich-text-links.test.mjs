import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLinkHtml, LINK_URL_ERROR, validateLinkUrl } from '../src/utils/richTextLinks.js';

test('validateLinkUrl accepts http and https URLs', () => {
  assert.deepEqual(validateLinkUrl('https://example.com/path?q=1#top'), { url: 'https://example.com/path?q=1#top' });
  assert.deepEqual(validateLinkUrl('  http://example.com  '), { url: 'http://example.com/' });
  assert.deepEqual(validateLinkUrl('HTTPS://Example.com'), { url: 'https://example.com/' });
});

test('validateLinkUrl rejects empty input', () => {
  assert.deepEqual(validateLinkUrl(''), { error: 'Enter a link.' });
  assert.deepEqual(validateLinkUrl('   '), { error: 'Enter a link.' });
  assert.deepEqual(validateLinkUrl(undefined), { error: 'Enter a link.' });
});

test('validateLinkUrl rejects other schemes and malformed URLs', () => {
  for (const input of [
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,<b>x</b>', 'mailto:a@example.com',
    'qortal://APP/Q-Blog', 'ftp://example.com', 'example.com', 'www.example.com', '//example.com',
    'https://', 'http:///path', 'https://exa mple.com',
  ]) {
    assert.deepEqual(validateLinkUrl(input), { error: LINK_URL_ERROR }, input);
  }
});

test('buildLinkHtml uses the URL as text when text is empty', () => {
  assert.equal(
    buildLinkHtml({ text: '', url: 'https://example.com/' }),
    '<a href="https://example.com/" target="_blank" rel="noopener noreferrer">https://example.com/</a>',
  );
  assert.equal(
    buildLinkHtml({ text: '   ', url: 'https://example.com/' }),
    '<a href="https://example.com/" target="_blank" rel="noopener noreferrer">https://example.com/</a>',
  );
});

test('buildLinkHtml uses the given text and keeps surrounding whitespace outside the link', () => {
  assert.equal(
    buildLinkHtml({ text: 'Qortal', url: 'https://qortal.org/' }),
    '<a href="https://qortal.org/" target="_blank" rel="noopener noreferrer">Qortal</a>',
  );
  assert.equal(
    buildLinkHtml({ text: ' word ', url: 'https://qortal.org/' }),
    ' <a href="https://qortal.org/" target="_blank" rel="noopener noreferrer">word</a> ',
  );
});

test('buildLinkHtml escapes text and URL', () => {
  const { url } = validateLinkUrl('https://example.com/?a=1&b="x"');
  assert.equal(
    buildLinkHtml({ text: '<img src=x onerror=alert(1)> & "q"', url }),
    '<a href="https://example.com/?a=1&amp;b=%22x%22" target="_blank" rel="noopener noreferrer">'
      + '&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;</a>',
  );
});
