// Comment edit permission must come from the QDN publisher (summary.name), not from payload fields.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { isCommentPublisher, toStoredComment } from '../src/utils/commentOwnership.js';
import { chromeBinary, openFixture } from './helpers/browserFixture.mjs';

const OWNER = { name: 'iffi vaba mees', address: 'QownerAddress' };
const claimsOwner = { authorName: OWNER.name, authorAddress: OWNER.address };
const comment = (id, publisherName, parentId = '') => ({
  id, identifier: id, parentId, publisherName, ...claimsOwner,
  messageHtml: `<p>[body-${id}]</p>`, created: 1, updated: 1,
});
// Every payload claims the owner; only "own" and "ownReply" were really published by the owner.
const COMMENTS = [
  comment('spoof', 'mallory'),
  comment('own', OWNER.name),
  comment('spoofReply', 'mallory', 'own'),
  comment('ownReply', OWNER.name, 'spoof'),
];

const SERVICES = [
  { file: 'blogEngagementService', fetch: 'fetchBlogComments', update: 'updateBlogComment', entityField: 'postId' },
  { file: 'videoEngagementService', fetch: 'fetchVideoComments', update: 'updateVideoComment', entityField: 'videoId' },
  { file: 'galleryEngagementService', fetch: 'fetchGalleryComments', update: 'updateGalleryComment', entityField: 'entityId' },
];

let server;
let page;

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  if (chromeBinary) page = await openFixture('tests/fixtures/comment-ownership.html', 'renderOwnership');
});

after(async () => {
  await page?.close();
  await server?.close();
  delete globalThis.qortalRequest;
});

test('isCommentPublisher trusts only publisherName', () => {
  assert.equal(isCommentPublisher(comment('own', OWNER.name), OWNER), true);
  assert.equal(isCommentPublisher(comment('spoof', 'mallory'), OWNER), false);
  assert.equal(isCommentPublisher({ ...claimsOwner }, OWNER), false, 'payload fields alone grant nothing');
  assert.equal(isCommentPublisher({ ...claimsOwner, publisherName: '' }, OWNER), false);
  assert.equal(isCommentPublisher(comment('own', OWNER.name), null), false);
  assert.equal(isCommentPublisher(comment('own', OWNER.name), { address: OWNER.address }), false);
});

test('toStoredComment drops publisherName before writing to QDN', () => {
  const stored = toStoredComment(comment('own', OWNER.name));
  assert.equal('publisherName' in stored, false);
  assert.equal(stored.authorName, OWNER.name);
});

for (const service of SERVICES) {
  test(`${service.fetch} takes publisherName from the QDN resource, not the payload`, async () => {
    const { [service.fetch]: fetchComments } = await server.ssrLoadModule(`/src/services/${service.file}.js`);
    globalThis.qortalRequest = async (request) => {
      if (request.action === 'SEARCH_QDN_RESOURCES') {
        return request.offset ? [] : [{ name: 'mallory', identifier: 'c1', created: 1 }];
      }
      if (request.action === 'FETCH_QDN_RESOURCE') {
        // The payload tries every ownership field, including publisherName itself.
        return { [service.entityField]: 'entity-1', ...claimsOwner, publisherName: OWNER.name, messageHtml: '<p>x</p>' };
      }
      throw new Error(`Unexpected request ${request.action}`);
    };
    const [loaded] = await fetchComments('entity-1', 5);
    assert.equal(loaded.publisherName, 'mallory');
    assert.equal(isCommentPublisher(loaded, OWNER), false);
  });

  test(`${service.update} does not store publisherName in the payload`, async () => {
    const { [service.update]: updateComment } = await server.ssrLoadModule(`/src/services/${service.file}.js`);
    let stored;
    globalThis.qortalRequest = async (request) => {
      stored = JSON.parse(Buffer.from(request.data64, 'base64').toString('utf8'));
      return {};
    };
    const updated = await updateComment({
      comment: comment('own', OWNER.name), postTitle: 'T', videoTitle: 'T', entityTitle: 'T',
      authorName: OWNER.name, authorAddress: OWNER.address, messageHtml: '<p>y</p>', messageText: 'y',
    });
    assert.equal('publisherName' in stored, false);
    assert.equal(updated.publisherName, OWNER.name, 'the signer is the publisher of the update');
  });
}

test('spoofed comments show no Edit button and cannot be loaded into the editor', { skip: !chromeBinary && 'Chrome not found' }, async () => {
  const report = await page.evaluate(`window.renderOwnership(${JSON.stringify({ profile: OWNER, comments: COMMENTS })})`);

  // InlineComments offers Edit on top-level comments only; the video modal also on replies.
  assert.deepEqual(report.inlineComments.editButtonsFor, ['own']);
  assert.deepEqual(report.videoComments.editButtonsFor, ['own', 'ownReply']);
  for (const view of [report.inlineComments, report.videoComments]) {
    // Every Edit button was clicked: only the owner's own comments reach an editor.
    assert.equal(view.editorContents.some((text) => text.includes('spoof')), false);
    assert.ok(view.editorContents.includes('[body-own]'));
    // Spoofed comments are attributed to their real publisher.
    assert.deepEqual(view.shownNames.filter((name) => name === 'mallory').length, 2);
  }
});

test('comment hooks refuse to edit spoofed comments and still edit the owner\'s own', { skip: !chromeBinary && 'Chrome not found' }, async () => {
  const report = await page.evaluate(`window.runHookEdits(${JSON.stringify({ profile: OWNER, comments: COMMENTS })})`);
  for (const name of ['blog', 'video', 'gallery']) {
    assert.deepEqual(report[name].results, { spoof: false, own: true, spoofReply: false, ownReply: true }, name);
    assert.deepEqual(report[name].published, ['own', 'ownReply'], `${name}: only the owner's comments are republished`);
  }
});
