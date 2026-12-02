// Browser fixture for tests/subwire-publish.test.mjs: runs the real publish services and the
// cross-publish service against a recording mock of the Qortal bridge. Nothing leaves the page.
import { publishBlogPost, updateBlogPost } from '../../src/services/blogService';
import { crossPublishItem } from '../../src/services/crossPublishService';
import { publishVideo, updateVideo } from '../../src/services/videoService';

const OWNER = 'iffi vaba mees';
let requests = [];
// In-memory QDN: what the mock publishes can be fetched back, like on a real node.
const store = new Map();
const keyOf = ({ service, name, identifier }) => `${service}|${name}|${identifier}`;

window.qortalRequest = async (request) => {
  requests.push(request);
  if (request.action === 'SEARCH_QDN_RESOURCES') return [];
  if (request.action === 'PUBLISH_QDN_RESOURCE') {
    if (request.data64) store.set(keyOf(request), request.data64);
    return { name: request.name, identifier: request.identifier };
  }
  if (request.action === 'FETCH_QDN_RESOURCE') {
    const data64 = store.get(keyOf(request));
    if (!data64) throw new Error('Resource does not exist');
    if (request.encoding === 'base64') return data64;
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data64), (c) => c.charCodeAt(0))));
  }
  return '';
};

const imageFile = async (name, color) => {
  const canvas = document.createElement('canvas');
  // Larger than every cover limit, so a render at a different size would give different bytes.
  canvas.width = 2000;
  canvas.height = 1125;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.fillRect(0, 0, 2000, 1125);
  context.fillStyle = '#fff';
  context.fillRect(250, 250, 750, 375);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return new File([blob], name, { type: 'image/png' });
};

const decode = (request) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(request.data64), (c) => c.charCodeAt(0))));

const summarize = (all) => all.filter((request) => request.action === 'PUBLISH_QDN_RESOURCE').map((request) => ({
  service: request.service,
  identifier: request.identifier,
  tag1: request.tag1 || '',
  data64: request.service === 'THUMBNAIL' ? request.data64 : undefined,
  document: request.service === 'DOCUMENT' ? decode(request) : undefined,
}));

const record = async (run) => {
  requests = [];
  await run();
  return summarize(requests);
};

window.runVideo = async ({ crossPublish, withThumbnail }) => {
  const form = {
    sourceType: 'upload',
    sourceUrl: '',
    videoFile: new File(['video bytes'], 'forest.mp4', { type: 'video/mp4' }),
    thumbnailFile: withThumbnail ? await imageFile('video-frame.png', '#2a6') : null,
    title: 'TEST - Forest walk',
    performer: '',
    playlist: '',
    newPlaylist: '',
    publishedDate: '',
    descriptionHtml: '<p>A <b>calm</b> walk.</p><img src=x onerror="alert(1)">',
    videoDuration: 12,
    quitterText: '',
    crossPublish,
  };
  let saved;
  const own = await record(async () => { saved = await publishVideo({ form, authorName: OWNER, authorAddress: 'Q' }); });
  let result;
  const cross = await record(async () => { result = await crossPublishItem({ kind: 'video', item: saved, form, authorName: OWNER }); });
  return { own, cross, result, saved: { identifier: saved.identifier, qdnVideo: saved.qdnVideo } };
};

window.runBlog = async ({ crossPublish, withCover, withVideo }) => {
  const videoId = 'ivm_att_0123456789abcdefghij';
  const attachments = new Map(withVideo ? [[videoId, new File(['clip'], 'clip.webm', { type: 'video/webm' })]] : []);
  const form = {
    title: 'TEST - Walk notes',
    contentHtml: `<p>Notes from the walk.</p>${withVideo ? `<p><span data-attachment="${videoId}" data-kind="video">clip.webm</span></p>` : ''}<script>alert(1)</script>`,
    attachments,
    coverFile: withCover ? await imageFile('cover.png', '#a62') : null,
    category: '',
    newCategory: '',
    tags: '',
    publishedDate: '',
    quitterText: '',
    crossPublish,
  };
  let saved;
  const own = await record(async () => { saved = await publishBlogPost({ form, authorName: OWNER, authorAddress: 'Q' }); });
  let result;
  const cross = await record(async () => { result = await crossPublishItem({ kind: 'blog', item: saved, form, authorName: OWNER }); });
  return { own, cross, result, videoId };
};

// Publishes an item with an image and cross-publishes it, then edits it without a new image.
// crossPublishFirst: false edits an item that was never cross-published before.
window.runEdit = async ({ kind, crossPublish, crossPublishFirst = true }) => {
  const image = await imageFile(kind === 'video' ? 'frame.png' : 'cover.png', '#36a');
  const base = kind === 'video'
    ? { sourceType: 'upload', sourceUrl: '', videoFile: new File(['v'], 'forest.mp4', { type: 'video/mp4' }), thumbnailFile: image,
      title: 'TEST - Edit me', performer: '', playlist: '', newPlaylist: '', publishedDate: '', descriptionHtml: '<p>One</p>', videoDuration: 12 }
    : { title: 'TEST - Edit me', contentHtml: '<p>One</p>', attachments: new Map(), coverFile: image,
      category: '', newCategory: '', tags: '', publishedDate: '' };
  const firstForm = { ...base, quitterText: '', crossPublish: crossPublishFirst ? crossPublish : {} };
  const saved = kind === 'video'
    ? await publishVideo({ form: firstForm, authorName: OWNER, authorAddress: 'Q' })
    : await publishBlogPost({ form: firstForm, authorName: OWNER, authorAddress: 'Q' });
  const first = await record(() => crossPublishItem({ kind, item: saved, form: firstForm, authorName: OWNER }));

  const editForm = { ...base, thumbnailFile: null, coverFile: null, videoFile: null, descriptionHtml: '<p>Two</p>',
    contentHtml: '<p>Two</p>', quitterText: '', crossPublish };
  let result;
  const edited = await record(async () => {
    const updated = kind === 'video'
      ? await updateVideo({ video: saved, form: editForm, authorName: OWNER })
      : await updateBlogPost({ post: saved, form: editForm, authorName: OWNER });
    result = await crossPublishItem({ kind, item: updated, form: editForm, authorName: OWNER, isEdit: true });
  });
  const thumbnail = kind === 'video' ? saved.qdnThumbnail : saved.coverResource;
  return { first, edited, result, thumbnail: store.get(keyOf(thumbnail)) };
};

window.crossPublishReady = true;
