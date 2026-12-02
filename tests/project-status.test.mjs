import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';
import {
  matchesProjectFilters, resolveProjectStatuses, sortProjects,
} from '../src/utils/projectStatus.js';

const OWNER = 'iffi vaba mees';
let server;
let projectService;
let stored;

before(async () => {
  server = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  projectService = await server.ssrLoadModule('/src/services/projectService.js');
});

after(async () => {
  await server?.close();
  delete globalThis.qortalRequest;
});

beforeEach(() => {
  projectService.clearProjectListCache();
  stored = new Map();
});

// Mocked Qortal bridge backed by an in-memory list of { name, identifier, created, payload }.
const useQdn = (resources) => {
  const published = [];
  globalThis.qortalRequest = async (request) => {
    if (request.action === 'SEARCH_QDN_RESOURCES') {
      const all = resources.filter((item) => item.identifier.startsWith(request.identifier));
      return all.slice(request.offset, request.offset + request.limit)
        .map(({ name, identifier, created }) => ({ name, identifier, created }));
    }
    if (request.action === 'FETCH_QDN_RESOURCE') {
      return resources.find((item) => item.identifier === request.identifier && item.name === request.name)?.payload;
    }
    if (request.action === 'PUBLISH_QDN_RESOURCE') {
      published.push(request);
      stored.set(request.identifier, JSON.parse(Buffer.from(request.data64, 'base64').toString('utf8')));
      return { name: request.name, identifier: request.identifier };
    }
    throw new Error(`Unexpected request ${request.action}`);
  };
  return published;
};

const resource = (identifier, payload, { name = OWNER, created = 1 } = {}) => ({
  name, identifier, created,
  payload: { identifier, title: identifier, type: 'own', summary: 'Summary', created, ...payload },
});

test('legacy status values migrate to release and development statuses on read', () => {
  const cases = {
    idea: { releaseStatus: 'idea', developmentStatus: 'paused' },
    active: { releaseStatus: 'not_released', developmentStatus: 'active' },
    paused: { releaseStatus: 'not_released', developmentStatus: 'paused' },
    released: { releaseStatus: 'released', developmentStatus: 'maintenance' },
    unknown: { releaseStatus: 'idea', developmentStatus: 'paused' },
    '': { releaseStatus: 'idea', developmentStatus: 'paused' },
  };
  for (const [status, expected] of Object.entries(cases)) {
    assert.deepEqual(resolveProjectStatuses({ status }), expected, `status "${status}"`);
  }
  assert.deepEqual(resolveProjectStatuses({}), cases.idea, 'missing status');
  assert.deepEqual(resolveProjectStatuses(undefined), cases.idea, 'missing payload');
});

test('new status fields win over the legacy field and are validated', () => {
  assert.deepEqual(
    resolveProjectStatuses({ status: 'idea', releaseStatus: 'released', developmentStatus: 'active' }),
    { releaseStatus: 'released', developmentStatus: 'active' },
  );
  assert.deepEqual(
    resolveProjectStatuses({ status: 'released', releaseStatus: 'bogus', developmentStatus: 'paused' }),
    { releaseStatus: 'released', developmentStatus: 'paused' },
  );
});

test('sanitizeProjectPayload migrates every legacy value and exposes no status field', () => {
  for (const [status, releaseStatus, developmentStatus] of [
    ['idea', 'idea', 'paused'], ['active', 'not_released', 'active'], ['paused', 'not_released', 'paused'],
    ['released', 'released', 'maintenance'], ['whatever', 'idea', 'paused'], [undefined, 'idea', 'paused'],
  ]) {
    const project = projectService.sanitizeProjectPayload(
      { identifier: 'ivm_prj_a', title: 'A', status },
      { name: OWNER, identifier: 'ivm_prj_a' },
    );
    assert.equal(project.releaseStatus, releaseStatus, String(status));
    assert.equal(project.developmentStatus, developmentStatus, String(status));
    assert.equal('status' in project, false);
  }
});

test('saving a migrated project writes only the new status fields', async () => {
  const published = useQdn([]);
  const legacy = projectService.sanitizeProjectPayload(
    { identifier: 'ivm_prj_old', title: 'Old', status: 'active', created: 5 },
    { name: OWNER, identifier: 'ivm_prj_old' },
  );
  await projectService.updateProject({
    project: { ...legacy, status: 'active' }, // even if a stale status field were passed back
    authorName: OWNER,
    form: {
      title: 'Old', summary: 'S', descriptionHtml: '', role: '', goals: '', roadmap: '', links: [],
      startDate: '', type: 'own', releaseStatus: 'released', developmentStatus: 'maintenance',
    },
  });
  assert.equal(published.length, 1);
  const payload = stored.get('ivm_prj_old');
  assert.equal('status' in payload, false);
  assert.equal(payload.releaseStatus, 'released');
  assert.equal(payload.developmentStatus, 'maintenance');
});

const listFixture = [
  { identifier: 'a', startDate: '2024-05-01', created: 10, releaseStatus: 'released', developmentStatus: 'maintenance' },
  { identifier: 'b', startDate: '', created: 50, releaseStatus: 'idea', developmentStatus: 'paused' },
  { identifier: 'c', startDate: '2025-01-15', created: 20, releaseStatus: 'not_released', developmentStatus: 'active' },
  { identifier: 'd', startDate: '2023-02-01', created: 40, releaseStatus: 'not_released', developmentStatus: 'paused' },
  { identifier: 'e', startDate: 'not a date', created: 30, releaseStatus: 'released', developmentStatus: 'active' },
];
const ids = (projects) => projects.map((project) => project.identifier);

test('sortProjects orders by startDate with missing dates last', () => {
  assert.deepEqual(ids(sortProjects(listFixture)), ['c', 'a', 'd', 'b', 'e'], 'default is newest start date');
  assert.deepEqual(ids(sortProjects(listFixture, 'newest')), ['c', 'a', 'd', 'b', 'e']);
  assert.deepEqual(ids(sortProjects(listFixture, 'oldest')), ['d', 'a', 'c', 'b', 'e']);
});

test('sortProjects created option sorts by last published, newest first', () => {
  assert.deepEqual(ids(sortProjects(listFixture, 'created')), ['b', 'd', 'e', 'c', 'a']);
});

test('status filters work alone and combined', () => {
  const filter = (filters) => ids(listFixture.filter((project) => matchesProjectFilters(project, filters)));
  assert.deepEqual(filter({}), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(filter({ releaseStatus: 'released' }), ['a', 'e']);
  assert.deepEqual(filter({ developmentStatus: 'active' }), ['c', 'e']);
  assert.deepEqual(filter({ releaseStatus: 'not_released', developmentStatus: 'paused' }), ['d']);
  assert.deepEqual(filter({ releaseStatus: 'idea', developmentStatus: 'active' }), []);
});

test('fetchProjectPage loads all projects, then sorts, filters, and pages in the app', async () => {
  // 60 projects span two QDN search pages (scan limit 50); startDate order differs from QDN order.
  const resources = Array.from({ length: 60 }, (_, index) => resource(`ivm_prj_${String(index).padStart(2, '0')}`, {
    startDate: index % 10 === 0 ? '' : `2020-01-${String((index % 28) + 1).padStart(2, '0')}`,
    status: index % 2 ? 'active' : 'released',
    created: index,
  }, { created: index }));
  resources.push(resource('ivm_prj_spam', { startDate: '2099-01-01' }, { name: 'someone else' }));
  resources.push(resource('ivm_prj_collab', { startDate: '2099-01-01', type: 'collaboration' }));
  useQdn(resources);

  const all = [];
  let page = 1;
  while (true) {
    const result = await projectService.fetchProjectPage({ page, pageSize: 9, projectType: 'own' });
    all.push(...result.projects);
    if (!result.hasNextPage) break;
    page += 1;
  }
  assert.equal(all.length, 60, 'every owner project of the type, no spam or other types');
  const withDates = all.filter((project) => project.startDate);
  assert.deepEqual(withDates.map((project) => project.startDate), withDates.map((project) => project.startDate).sort().reverse());
  assert.ok(all.slice(-6).every((project) => !project.startDate), 'projects without startDate are last');

  const created = await projectService.fetchProjectPage({ page: 1, pageSize: 3, sortOrder: 'created' });
  assert.deepEqual(ids(created.projects), ['ivm_prj_59', 'ivm_prj_58', 'ivm_prj_57']);

  const combined = await projectService.fetchProjectPage({
    page: 1, pageSize: 100, releaseStatus: 'not_released', developmentStatus: 'active',
  });
  assert.equal(combined.projects.length, 30);
  assert.ok(combined.projects.every((project) => project.releaseStatus === 'not_released' && project.developmentStatus === 'active'));
  const releaseOnly = await projectService.fetchProjectPage({ page: 1, pageSize: 100, releaseStatus: 'released' });
  assert.equal(releaseOnly.projects.length, 30);
  const none = await projectService.fetchProjectPage({ page: 1, pageSize: 100, releaseStatus: 'released', developmentStatus: 'active' });
  assert.equal(none.projects.length, 0);
});

test('fetchProjectPage reuses the loaded list until publish or edit clears it', async () => {
  let searches = 0;
  useQdn([resource('ivm_prj_one', { startDate: '2024-01-01' })]);
  const bridge = globalThis.qortalRequest;
  globalThis.qortalRequest = async (request) => {
    if (request.action === 'SEARCH_QDN_RESOURCES') searches += 1;
    return bridge(request);
  };
  await projectService.fetchProjectPage({ page: 1 });
  await projectService.fetchProjectPage({ page: 1, sortOrder: 'oldest', releaseStatus: 'idea' });
  assert.equal(searches, 1);
  projectService.clearProjectListCache();
  await projectService.fetchProjectPage({ page: 1 });
  assert.equal(searches, 2);
});
