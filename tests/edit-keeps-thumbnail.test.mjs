// Editing a video or blog post without choosing a new frame or image must keep the images that
// the item and its cross-published copies already have. Every Qortal call goes to an in-memory
// mock in the fixture page; nothing is published anywhere.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromeBinary, openFixture } from './helpers/browserFixture.mjs';

const EPISODE_OR_ARTICLE = /^7l1NGsWiY0SgPb-(?:eEGFM7|FJVWQM)-T60ZadsfPsbLTh-[0-9a-f]{15}-v1$/;
const ALL = { qtube: true, subwire: true, quitter: false };

let page;
before(async () => { if (chromeBinary) page = await openFixture('tests/fixtures/cross-publish.html', 'crossPublishReady'); });
after(async () => { await page?.close(); });
const browser = { skip: !chromeBinary && 'Chrome not found' };
const runEdit = (options) => page.evaluate(`window.runEdit(${JSON.stringify(options)})`);

const qtubeDoc = (resources) => resources.find((r) => r.tag1 === 'qtube_vid_')?.document;
const subwireArticle = (resources) => resources.find((r) => EPISODE_OR_ARTICLE.test(r.identifier))?.document;

test('video edit without a new frame keeps THUMBNAIL, Q-Tube videoImage and Subwire cover', browser, async () => {
  const { first, edited, result, thumbnail } = await runEdit({ kind: 'video', crossPublish: ALL });
  assert.deepEqual(result.failed, []);
  assert.ok(thumbnail, 'the first publish stored a THUMBNAIL');
  assert.equal(edited.some((r) => r.service === 'THUMBNAIL'), false, 'the THUMBNAIL is not republished');

  assert.equal(qtubeDoc(first).videoImage, `data:image/jpeg;base64,${thumbnail}`);
  assert.equal(qtubeDoc(edited).videoImage, qtubeDoc(first).videoImage, 'Q-Tube videoImage kept');
  assert.equal(qtubeDoc(edited).htmlDescription, '<p>Two</p>', 'the edit itself still goes through');

  assert.equal(subwireArticle(first).coverImage.src, thumbnail);
  assert.equal(subwireArticle(edited).coverImage.src, thumbnail, 'Subwire cover kept');
});

test('blog edit without a new featured image keeps the Subwire cover', browser, async () => {
  const { first, edited, thumbnail } = await runEdit({ kind: 'blog', crossPublish: { subwire: true, quitter: false } });
  assert.equal(subwireArticle(first).coverImage.src, thumbnail);
  assert.equal(subwireArticle(edited).coverImage.src, thumbnail);
  assert.match(subwireArticle(edited).content, /Two/);
});

test('first cross-publish of an existing item uses its existing THUMBNAIL, not null or a title card', browser, async () => {
  const { first, edited, thumbnail } = await runEdit({ kind: 'video', crossPublish: ALL, crossPublishFirst: false });
  assert.deepEqual(first, [], 'nothing was cross-published before the edit');
  assert.equal(qtubeDoc(edited).videoImage, `data:image/jpeg;base64,${thumbnail}`);
  assert.equal(subwireArticle(edited).coverImage.src, thumbnail);
});
