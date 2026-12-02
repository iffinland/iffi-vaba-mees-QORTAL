// Subwire cross-publishing: episodes for items with a video, essays otherwise, identifiers that
// match Subwire's own, and one shared image for the THUMBNAIL, Q-Tube and Subwire.
// Every Qortal call goes to a recording mock; nothing is published anywhere.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { buildQappIdentifier, buildQappSearchPrefix } from '../src/utils/crossPublish/ids.js';
import { buildCrossPublishPlan, emptyCrossPublishSelections } from '../src/utils/crossPublish/plan.js';
import {
  findVideoAttachments, isValidSubwireArticle, SUBWIRE_APP_NAME, SUBWIRE_ENTITY_ARTICLE, SUBWIRE_ENTITY_EPISODE,
  SUBWIRE_ENTITY_ROOT, SUBWIRE_PUBLIC_SALT,
} from '../src/utils/crossPublish/subwire.js';
import { chromeBinary, openFixture } from './helpers/browserFixture.mjs';

// Computed with qapp-core 1.0.79's own buildSearchPrefix/buildIdentifier (locked by Subwire a933a6c),
// appName 'subwire' (src/AppWrapper.tsx) and the salt from src/qapp-config.ts; uid fixed.
const FIXTURES = {
  [SUBWIRE_ENTITY_ARTICLE]: {
    searchPrefix: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-',
    identifier: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-FIXEDuid0123456-v1',
  },
  [SUBWIRE_ENTITY_EPISODE]: {
    searchPrefix: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-',
    identifier: '7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-FIXEDuid0123456-v1',
  },
};
const ARTICLE_ID = /^7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-[0-9a-f]{15}-v1$/;
const EPISODE_ID = /^7l1NGsWiY0SgPb-eEGFM7-T60ZadsfPsbLTh-[0-9a-f]{15}-v1$/;

const OWNER = 'iffi vaba mees';
const COVER = '/9j/4AAQSkZJRg';
const IMAGE = `data:image/jpeg;base64,${COVER}`;
const VIDEO_ID = 'ivm_att_0123456789abcdefghij';
const VIDEO_ITEM = {
  identifier: 'iffivabamees_video_forest_1', title: 'Forest walk', descriptionHtml: '<p>Calm.</p>', created: 1700000000000,
  qdnVideo: { service: 'VIDEO', name: OWNER, identifier: 'iffivabamees_video_forest_1', filename: 'forest.mp4' },
};
const blogItem = (withVideo) => ({
  identifier: 'ivm_blog_walk_1', title: 'Walk notes', authorName: OWNER, created: 1700000000000,
  contentHtml: `<p>Notes.</p>${withVideo ? `<p><span data-attachment="${VIDEO_ID}" data-kind="video" contenteditable="false">clip.webm</span></p>` : ''}`,
});
const plan = ({ kind, item, selections, ...extra }) => buildCrossPublishPlan({
  kind, item, selections: { ...emptyCrossPublishSelections(), ...selections }, publisherName: OWNER,
  link: 'qortal://APP/x', coverBase64: COVER, videoImage: IMAGE, timestamp: 1, ...extra,
});

test('Subwire identifiers match what Subwire derives for articles and episodes', async () => {
  for (const [entityType, fixture] of Object.entries(FIXTURES)) {
    const base = { appName: SUBWIRE_APP_NAME, publicSalt: SUBWIRE_PUBLIC_SALT, entityType, parentId: SUBWIRE_ENTITY_ROOT };
    assert.equal(await buildQappSearchPrefix(base), fixture.searchPrefix, entityType);
    assert.equal(await buildQappIdentifier({ ...base, uid: 'FIXEDuid0123456' }), fixture.identifier, entityType);
  }
});

test('video attachments are found in sanitized rich text, in order and without duplicates', () => {
  const html = `${blogItem(true).contentHtml}<span data-kind="image" data-attachment="ivm_att_aaaaaaaaaaaaaaaaaaaa">a.png</span>`
    + `<span data-kind='video' data-attachment='${VIDEO_ID}'>clip.webm</span><span data-kind="video" data-attachment="bad">x.mp4</span>`;
  assert.deepEqual(findVideoAttachments(html), [{ id: VIDEO_ID, filename: 'clip.webm' }]);
  assert.deepEqual(findVideoAttachments('<p>no video</p>'), []);
});

test('a blog post without video becomes a Subwire essay', async () => {
  const { resources } = await plan({ kind: 'blog', item: blogItem(false), selections: { subwire: true } });
  assert.equal(resources.length, 1);
  const [article] = resources;
  assert.equal(article.destination, 'subwire');
  assert.match(article.identifier, ARTICLE_ID);
  assert.equal(article.document.type, 'essay');
  assert.equal('media' in article.document, false);
  assert.deepEqual(article.document.coverImage, { name: 'cover.jpg', src: COVER });
  assert.equal(article.document.timestamp, 1700000000000);
  assert.equal(isValidSubwireArticle(article.document), true);
});

test('a blog post with a video attachment becomes a Subwire episode that plays it', async () => {
  const { resources } = await plan({
    kind: 'blog', item: blogItem(true), selections: { subwire: true },
    attachmentFiles: { [VIDEO_ID]: { size: 4, mimeType: 'video/webm' } },
  });
  assert.deepEqual(resources.map((r) => r.destination), ['subwire', 'subwire']);
  const [metadata, article] = resources;
  assert.match(article.identifier, EPISODE_ID);
  assert.equal(article.document.type, 'episode');
  assert.deepEqual(article.document.media, [{ identifier: metadata.identifier, service: 'DOCUMENT', name: OWNER, mimeType: 'video/webm' }]);
  assert.deepEqual(metadata.document.videoReference, { name: OWNER, identifier: VIDEO_ID, service: 'VIDEO' });
  assert.equal(metadata.document.filename, 'clip.webm');
  assert.equal(metadata.tag1, undefined, 'not listed on Q-Tube without the Q-Tube box');
  assert.doesNotMatch(metadata.identifier, /^qtube_vid_/);
  assert.match(metadata.identifier, /^7l1NGsWiY0SgPb-/);
  assert.equal(isValidSubwireArticle(article.document), true);
});

test('a video page becomes an episode; with Q-Tube ticked it reuses the Q-Tube metadata', async () => {
  const alone = await plan({ kind: 'video', item: VIDEO_ITEM, selections: { subwire: true }, durationSeconds: 12 });
  assert.deepEqual(alone.resources.map((r) => r.destination), ['subwire', 'subwire']);
  assert.match(alone.resources[1].identifier, EPISODE_ID);
  assert.equal(alone.resources[0].document.duration, 12);
  assert.equal(alone.resources[0].document.videoReference.identifier, VIDEO_ITEM.qdnVideo.identifier);

  const both = await plan({ kind: 'video', item: VIDEO_ITEM, selections: { subwire: true, qtube: true } });
  assert.deepEqual(both.resources.map((r) => r.destination), ['qtube', 'subwire']);
  const [qtube, article] = both.resources;
  assert.deepEqual(article.document.media, [{ identifier: qtube.identifier, service: 'DOCUMENT', name: OWNER, mimeType: 'video/mp4' }]);
  assert.equal(both.resources.some((r) => r.service !== 'DOCUMENT'), false, 'the VIDEO is never uploaded again');
});

test('the same image is the Q-Tube videoImage and the Subwire cover', async () => {
  const { resources } = await plan({ kind: 'video', item: VIDEO_ITEM, selections: { subwire: true, qtube: true } });
  const qtube = resources.find((r) => r.destination === 'qtube').document;
  const article = resources.find((r) => r.identifier.match(EPISODE_ID)).document;
  assert.equal(qtube.videoImage, `data:image/jpeg;base64,${article.coverImage.src}`);
});

test('Subwire selections fail closed and unchecked boxes produce nothing', async () => {
  assert.deepEqual(await plan({ kind: 'blog', item: blogItem(true), selections: {} }), { resources: [], skipped: [] });
  await assert.rejects(plan({ kind: 'blog', item: blogItem(false), selections: { subwire: true }, coverBase64: '' }), /needs a cover/);
  await assert.rejects(plan({ kind: 'blog', item: { ...blogItem(false), title: ' ' }, selections: { subwire: true } }), /needs a title/);
  await assert.rejects(plan({ kind: 'video', item: { ...VIDEO_ITEM, qdnVideo: null, sourceType: 'bridge' }, selections: { subwire: true } }),
    /Only videos uploaded from this site/);
  const quitterOnly = await plan({ kind: 'blog', item: blogItem(true), selections: { quitter: true }, quitterText: 'New {link}' });
  assert.deepEqual(quitterOnly.resources.map((r) => r.destination), ['quitter']);
});

let page;
before(async () => { if (chromeBinary) page = await openFixture('tests/fixtures/cross-publish.html', 'crossPublishReady'); });
after(async () => { await page?.close(); });
const browser = { skip: !chromeBinary && 'Chrome not found' };
const run = (fn, options) => page.evaluate(`window.${fn}(${JSON.stringify(options)})`);
const decodeBase64 = (base64) => Buffer.from(base64, 'base64');

test('unchecked boxes send nothing after the real publish services ran', browser, async () => {
  const video = await run('runVideo', { crossPublish: emptyCrossPublishSelections(), withThumbnail: true });
  assert.deepEqual(video.cross, []);
  const blog = await run('runBlog', { crossPublish: emptyCrossPublishSelections(), withCover: true, withVideo: true });
  assert.deepEqual(blog.cross, []);
});

test('video: THUMBNAIL, Q-Tube videoImage and Subwire cover are the same bytes', browser, async () => {
  const { own, cross, result } = await run('runVideo', { crossPublish: { qtube: true, subwire: true, quitter: false }, withThumbnail: true });
  assert.deepEqual(result.failed, []);
  const thumbnail = own.find((r) => r.service === 'THUMBNAIL').data64;
  const qtube = cross.find((r) => r.tag1 === 'qtube_vid_').document;
  const article = cross.find((r) => EPISODE_ID.test(r.identifier)).document;
  assert.equal(qtube.videoImage, `data:image/jpeg;base64,${thumbnail}`);
  assert.equal(article.coverImage.src, thumbnail);
  assert.equal(article.type, 'episode');
  assert.doesNotMatch(article.content, /onerror|<img/i, 'description is sanitized before it leaves the app');
  assert.equal(cross.length, 2, 'Q-Tube metadata + Subwire episode, no second metadata copy');
});

test('video without a thumbnail: Q-Tube videoImage stays null, Subwire gets a generated cover', browser, async () => {
  const { cross } = await run('runVideo', { crossPublish: { qtube: true, subwire: true, quitter: false }, withThumbnail: false });
  assert.equal(cross.find((r) => r.tag1 === 'qtube_vid_').document.videoImage, null);
  const cover = cross.find((r) => EPISODE_ID.test(r.identifier)).document.coverImage.src;
  assert.deepEqual([...decodeBase64(cover).subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG title card');
});

test('blog: featured image is the Subwire cover; video attachment makes an episode, none an essay', browser, async () => {
  const episode = await run('runBlog', { crossPublish: { subwire: true, quitter: false }, withCover: true, withVideo: true });
  assert.deepEqual(episode.result.failed, []);
  const ownCover = episode.own.find((r) => r.service === 'THUMBNAIL').data64;
  const article = episode.cross.find((r) => EPISODE_ID.test(r.identifier)).document;
  assert.equal(article.coverImage.src, ownCover);
  assert.equal(article.media.length, 1);
  assert.doesNotMatch(article.content, /<script/i);
  const metadata = episode.cross.find((r) => r.identifier === article.media[0].identifier).document;
  assert.deepEqual(metadata.videoReference, { name: OWNER, identifier: episode.videoId, service: 'VIDEO' });
  assert.equal(metadata.videoType, 'video/webm');

  const essay = await run('runBlog', { crossPublish: { subwire: true, quitter: false }, withCover: false, withVideo: false });
  assert.equal(essay.cross.length, 1);
  assert.match(essay.cross[0].identifier, ARTICLE_ID);
  assert.equal(essay.cross[0].document.type, 'essay');
  assert.deepEqual([...decodeBase64(essay.cross[0].document.coverImage.src).subarray(0, 3)], [0xff, 0xd8, 0xff]);
});
