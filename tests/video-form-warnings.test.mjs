// The video publish form must keep every input controlled while the owner switches video sources.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromeBinary, openFixture } from './helpers/browserFixture.mjs';

const EDIT_UPLOAD = {
  identifier: 'iffivabamees_video_x', title: 'Existing', sourceType: 'upload',
  qdnVideo: { service: 'VIDEO', name: 'iffi vaba mees', identifier: 'iffivabamees_video_x', filename: 'a.mp4' },
};
const EDIT_BRIDGE = { identifier: 'iffivabamees_video_y', title: 'Bridge', sourceType: 'bridge', sourceUrl: 'qortal://VIDEO/a/b' };

let page;
before(async () => { if (chromeBinary) page = await openFixture('tests/fixtures/video-form.html', 'switchSources'); });
after(async () => { await page?.close(); });

for (const [name, editVideo] of [['new video', null], ['edited upload', EDIT_UPLOAD], ['edited bridge link', EDIT_BRIDGE]]) {
  test(`${name}: switching sources logs no controlled/uncontrolled warnings`, { skip: !chromeBinary && 'Chrome not found' }, async () => {
    assert.deepEqual(await page.evaluate(`window.switchSources(${JSON.stringify(editVideo)})`), []);
  });
}
