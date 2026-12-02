import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';
import { buildQappIdentifier, buildQappSearchPrefix, qappHashWord } from '../src/utils/crossPublish/ids.js';
import { buildCrossPublishPlan, crossPublishProblem, emptyCrossPublishSelections } from '../src/utils/crossPublish/plan.js';
import { buildQTubeMetadata, isValidQTubeMetadata, QTUBE_VIDEO_BASE } from '../src/utils/crossPublish/qtube.js';
import {
  defaultQuitterTemplate, QUITTER_APP_NAME, QUITTER_PUBLIC_SALT, quitterPostIdentifier, quitterTextProblem,
} from '../src/utils/crossPublish/quitter.js';

// Fixtures computed with qapp-core 1.0.79's own safeBase64/hashWord/buildSearchPrefix/buildIdentifier
// (the version locked by Quitter 4e4246c and Subwire a933a6c), with its random uid replaced by
// 'FIXEDuid0123456'. Salts are copied from each app's src/qapp-config.ts.
const QAPP_FIXTURES = {
  quitter: {
    salt: '6hMqDBxky6j1G2wZEHgIiOeApj3x3CP8LQwg0Ok0RVc=', entityType: 'POST', parentId: 'ROOT',
    searchPrefix: 'MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-',
    identifier: 'MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-FIXEDuid0123456-v1',
    noParentPrefix: 'MhNiRYdzkaP9dz-kX47dT-00000000000000-',
    hashWord: 'U5IsqTQpc6zl5u',
  },
  subwire: {
    salt: '0drEPfUciLNhQZF9NFBg6RLnwcff/g3Ic7mm3VrIJKw=', entityType: 'SUBWIRE_ARTICLE', parentId: 'SUBWIRE_ROOT',
    searchPrefix: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-',
    identifier: '7l1NGsWiY0SgPb-FJVWQM-T60ZadsfPsbLTh-FIXEDuid0123456-v1',
    noParentPrefix: '7l1NGsWiY0SgPb-FJVWQM-00000000000000-',
    hashWord: '0VuOoBkgSutzlT',
  },
};

const OWNER = 'iffi vaba mees';
const VIDEO = {
  identifier: 'iffivabamees_video_forest-walk_mx1_abc',
  title: 'Forest walk',
  descriptionHtml: '<p>A <b>calm</b> walk.</p>',
  qdnVideo: { service: 'VIDEO', name: OWNER, identifier: 'iffivabamees_video_forest-walk_mx1_abc', filename: 'forest.mp4' },
};
const LINK = 'qortal://APP/iffi%20vaba%20mees#/videos/iffivabamees_video_forest-walk_mx1_abc';

test('qapp identifiers match what Quitter and Subwire derive for the same input', async () => {
  for (const [appName, fixture] of Object.entries(QAPP_FIXTURES)) {
    const base = { appName, publicSalt: fixture.salt, entityType: fixture.entityType };
    assert.equal(await qappHashWord('word', 14, fixture.salt), fixture.hashWord, appName);
    assert.equal(await buildQappSearchPrefix({ ...base, parentId: fixture.parentId }), fixture.searchPrefix, appName);
    assert.equal(await buildQappSearchPrefix({ ...base, parentId: null }), fixture.noParentPrefix, appName);
    assert.equal(await buildQappIdentifier({ ...base, parentId: fixture.parentId, uid: 'FIXEDuid0123456' }), fixture.identifier, appName);
  }
});

test('Quitter post identifiers are deterministic and found by Quitter\'s feed prefix', async () => {
  assert.equal(QUITTER_APP_NAME, 'quitter');
  assert.equal(QUITTER_PUBLIC_SALT, QAPP_FIXTURES.quitter.salt);
  const first = await quitterPostIdentifier('ivm|video:abc|quitter');
  assert.equal(first, await quitterPostIdentifier('ivm|video:abc|quitter'));
  assert.notEqual(first, await quitterPostIdentifier('ivm|blog:abc|quitter'));
  assert.match(first, /^MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-[0-9a-f]{15}-v1$/);
});

test('Q-Tube metadata has the fields Q-Tube\'s validator requires', () => {
  const metadata = buildQTubeMetadata({
    title: VIDEO.title, descriptionHtml: VIDEO.descriptionHtml, videoReference: VIDEO.qdnVideo,
    filename: 'forest.mp4', mimeType: 'video/mp4', fileSize: 1234, durationSeconds: 61.6,
    videoImage: 'data:image/jpeg;base64,/9j/AA==', token: 'abcdef1234567',
  });
  assert.equal(metadata.title, 'Forest walk');
  assert.equal(metadata.filename, 'forest.mp4');
  assert.deepEqual(metadata.videoReference, { name: OWNER, identifier: VIDEO.qdnVideo.identifier, service: 'VIDEO' });
  assert.equal(metadata.duration, 62);
  assert.equal(metadata.videoImage, 'data:image/jpeg;base64,/9j/AA==');
  assert.equal(metadata.fullDescription, 'A calm walk.');
  assert.equal(metadata.commentsId, 'qtube_vid__cm_abcdef12');
  assert.equal(isValidQTubeMetadata(metadata), true);
  for (const field of ['title', 'filename']) {
    assert.equal(isValidQTubeMetadata({ ...metadata, [field]: ' ' }), false, field);
  }
  assert.equal(isValidQTubeMetadata({ ...metadata, videoReference: { ...metadata.videoReference, identifier: '' } }), false);
  assert.equal(isValidQTubeMetadata({ ...metadata, duration: -1 }), false);
  assert.equal(buildQTubeMetadata({ ...VIDEO, videoReference: VIDEO.qdnVideo, filename: 'a.mp4', token: 'x', videoImage: 'qortal://x' }).videoImage, null);
});

const plan = (selections, extra = {}) => buildCrossPublishPlan({
  kind: 'video', item: VIDEO, selections: { ...emptyCrossPublishSelections(), ...selections },
  publisherName: OWNER, link: LINK, quitterText: defaultQuitterTemplate({ kind: 'video', title: VIDEO.title }),
  timestamp: 1700000000000, ...extra,
});

test('each checkbox produces only its own resources; none when unchecked', async () => {
  assert.deepEqual(await plan({}), { resources: [], skipped: [] });

  const qtube = await plan({ qtube: true });
  assert.deepEqual(qtube.resources.map((resource) => resource.destination), ['qtube']);
  const [metadata] = qtube.resources;
  assert.equal(metadata.service, 'DOCUMENT');
  assert.match(metadata.identifier, /^qtube_vid_[0-9a-f]{12}_metadata$/);
  assert.equal(metadata.tag1, QTUBE_VIDEO_BASE);
  assert.equal(metadata.filename, 'video_metadata.json');
  assert.deepEqual(metadata.document.videoReference, { name: OWNER, identifier: VIDEO.qdnVideo.identifier, service: 'VIDEO' });

  const quitter = await plan({ quitter: true });
  assert.deepEqual(quitter.resources.map((resource) => resource.destination), ['quitter']);
  assert.deepEqual(quitter.resources[0].document, { text: `New video: Forest walk\n\n${LINK}`, timestamp: 1700000000000, name: OWNER });

  const both = await plan({ qtube: true, quitter: true });
  assert.deepEqual(both.resources.map((resource) => resource.destination), ['qtube', 'quitter']);
  assert.equal(both.resources.every((resource) => resource.service === 'DOCUMENT'), true, 'never re-uploads the VIDEO');

  const repeated = await plan({ quitter: true }, { quitterAlreadyPosted: true });
  assert.deepEqual(repeated.resources, []);
  assert.equal(repeated.skipped[0].destination, 'quitter');
});

test('identifiers are stable for the same item, so edits update instead of duplicating', async () => {
  const first = await plan({ qtube: true, quitter: true });
  const second = await plan({ qtube: true, quitter: true }, { timestamp: 1800000000000 });
  assert.deepEqual(first.resources.map((r) => r.identifier), second.resources.map((r) => r.identifier));
});

test('invalid selections fail before anything is published', async () => {
  await assert.rejects(buildCrossPublishPlan({
    kind: 'blog', item: { identifier: 'b1', title: 'Post' }, selections: { qtube: true, quitter: false },
    publisherName: OWNER, link: LINK,
  }), /Q-Tube is not available/);
  await assert.rejects(plan({ qtube: true }, { item: { ...VIDEO, qdnVideo: { ...VIDEO.qdnVideo, filename: 'clip.mkv' } } }), /plays MP4/);
  await assert.rejects(plan({ qtube: true }, { item: { ...VIDEO, title: ' ' } }), /needs a video title/);
  await assert.rejects(plan({ quitter: true }, { quitterText: 'No link here' }), /must contain \{link\}/);
  assert.match(quitterTextProblem(`${'x'.repeat(260)} {link}`, LINK), /Shorten it/);
  assert.match(crossPublishProblem({ kind: 'video', selections: { qtube: true }, qtube: { sourceType: 'qtube' } }), /already lives on Q-Tube/);
  assert.equal(crossPublishProblem({ kind: 'video', selections: {}, qtube: {} }), '');
});

let server;
let service;

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  service = await server.ssrLoadModule('/src/services/crossPublishService.js');
});

after(async () => {
  await server?.close();
  delete globalThis.qortalRequest;
});

const run = async (crossPublish, { authorName = OWNER, existing = [] } = {}) => {
  const requests = [];
  globalThis.qortalRequest = async (request) => {
    requests.push(request);
    if (request.action === 'SEARCH_QDN_RESOURCES') {
      return existing.filter((identifier) => identifier === request.identifier).map((identifier) => ({ name: OWNER, identifier }));
    }
    return { name: request.name, identifier: request.identifier };
  };
  const form = {
    crossPublish: { ...emptyCrossPublishSelections(), ...crossPublish },
    quitterText: defaultQuitterTemplate({ kind: 'video', title: VIDEO.title }),
    videoDuration: 12,
  };
  const result = await service.crossPublishItem({ kind: 'video', item: VIDEO, form, authorName });
  return { result, requests, publishes: requests.filter((request) => request.action === 'PUBLISH_QDN_RESOURCE') };
};

test('crossPublishItem sends nothing at all when every box is unchecked', async () => {
  const { requests, result } = await run({});
  assert.deepEqual(requests, []);
  assert.deepEqual(result, { published: [], failed: [], skipped: [] });
});

test('crossPublishItem publishes only the ticked destinations', async () => {
  const qtube = await run({ qtube: true });
  assert.deepEqual(qtube.publishes.map((request) => [request.service, request.identifier.slice(0, 10), request.tag1]), [['DOCUMENT', 'qtube_vid_', 'qtube_vid_']]);
  assert.equal(qtube.requests.length, 1, 'no Quitter lookup without the Quitter box');
  const sent = JSON.parse(Buffer.from(qtube.publishes[0].data64, 'base64').toString('utf8'));
  assert.equal(sent.duration, 12);
  assert.equal(isValidQTubeMetadata(sent), true);

  const quitter = await run({ quitter: true });
  assert.equal(quitter.publishes.length, 1);
  assert.match(quitter.publishes[0].identifier, /^MhNiRYdzkaP9dz-kX47dT-XrFXaYetyErMdF-/);
  assert.equal(quitter.publishes[0].name, OWNER);

  const both = await run({ qtube: true, quitter: true });
  assert.equal(both.publishes.length, 2);
  assert.equal(both.publishes.some((request) => request.service === 'VIDEO' || request.file), false);
});

test('crossPublishItem never repeats a Quitter announcement and refuses non-owners', async () => {
  const { publishes: firstPublishes } = await run({ quitter: true });
  const existingId = firstPublishes[0].identifier;
  const repeat = await run({ quitter: true }, { existing: [existingId] });
  assert.equal(repeat.publishes.length, 0);
  assert.equal(repeat.result.skipped[0].destination, 'quitter');

  const stranger = await run({ qtube: true, quitter: true }, { authorName: 'someone else' });
  assert.equal(stranger.publishes.length, 0);
  assert.match(stranger.result.failed[0].error, /Only the site owner/);
});
