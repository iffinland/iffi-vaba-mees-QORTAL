import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadThumbnailImage, validateCoverFile } from '../src/utils/thumbnailImage.js';

const simulate = async ({ readError = false, rejectData = false, rejectBlob = false }) => {
  const original = { FileReader: globalThis.FileReader, Image: globalThis.Image, URL: globalThis.URL };
  const sources = [];
  const revoked = [];
  globalThis.FileReader = class {
    readAsDataURL() {
      if (readError) return this.onerror();
      this.result = 'data:image/png;base64,AA==';
      this.onload();
    }
  };
  globalThis.Image = class {
    set src(value) {
      sources.push(value);
      const fail = value.startsWith('data:') ? rejectData : rejectBlob;
      if (fail) this.onerror();
      else this.onload();
    }
  };
  globalThis.URL = {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: (url) => revoked.push(url),
  };
  try {
    const image = await loadThumbnailImage({});
    return { image, sources, revoked };
  } catch (error) {
    return { error, sources, revoked };
  } finally {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
};

test('loads the selected image from a data URL without using a blob URL', async () => {
  const result = await simulate({});
  assert.ok(result.image);
  assert.deepEqual(result.sources, ['data:image/png;base64,AA==']);
  assert.deepEqual(result.revoked, []);
});

test('falls back to a blob URL and releases it after decoding', async () => {
  const result = await simulate({ rejectData: true });
  assert.ok(result.image);
  assert.deepEqual(result.sources, ['data:image/png;base64,AA==', 'blob:mock']);
  assert.deepEqual(result.revoked, ['blob:mock']);
});

test('reports an undecodable image and releases the blob URL', async () => {
  const result = await simulate({ rejectData: true, rejectBlob: true });
  assert.match(result.error.message, /could not be read or decoded/);
  assert.deepEqual(result.revoked, ['blob:mock']);
});

test('reports an unreadable file if the blob fallback also fails', async () => {
  const result = await simulate({ readError: true, rejectBlob: true });
  assert.match(result.error.message, /could not be read or decoded/);
  assert.deepEqual(result.sources, ['blob:mock']);
  assert.deepEqual(result.revoked, ['blob:mock']);
});

test('accepts a 5 MiB image with missing MIME and rejects the next byte', () => {
  const limit = 5 * 1024 * 1024;
  assert.doesNotThrow(() => validateCoverFile({ size: limit, type: '' }));
  assert.throws(() => validateCoverFile({ size: limit + 1, type: 'image/png' }), /5 MB/);
});
