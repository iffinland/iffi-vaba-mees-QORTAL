// Browser fixture for tests/comment-ownership.test.mjs: renders the real comment components and
// hooks with a spoofed comment whose payload claims the owner's identity.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import InlineComments from '../../src/components/common/InlineComments';
import VideoCommentsModal from '../../src/components/videos/VideoCommentsModal';
import { useBlogComments } from '../../src/hooks/useBlogComments';
import { useGalleryComments } from '../../src/hooks/useGalleryComments';
import { useVideoComments } from '../../src/hooks/useVideoComments';

const noop = async () => false;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const mount = (element) => {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(element));
  return { host, unmount: () => { root.unmount(); host.remove(); } };
};

window.renderOwnership = async ({ profile, comments }) => {
  const report = {};
  const views = {
    inlineComments: <InlineComments comments={comments} isLoading={false} isSaving={false}
      onAddComment={noop} onEditComment={noop} onLoadMore={noop} canLoadMore={false} profile={profile} />,
    videoComments: <VideoCommentsModal isOpen comments={comments} isLoading={false} isSaving={false}
      onAddComment={noop} onEditComment={noop} onClose={() => {}} profile={profile} video={{ title: 'Video' }} />,
  };
  for (const [name, element] of Object.entries(views)) {
    const { host, unmount } = mount(element);
    // Each comment body is "[body-<id>]", so every Edit button can be traced to its comment:
    // the nearest ancestor holding a body is that comment's block (top-level blocks also hold replies).
    const bodyIds = (node) => comments.filter((comment) => node.textContent.includes(`[body-${comment.id}]`));
    const editFor = Array.from(host.querySelectorAll('button'))
      .filter((button) => button.textContent.trim() === 'Edit')
      .map((button) => {
        let node = button;
        while (!bodyIds(node).length) node = node.parentElement;
        const owners = bodyIds(node);
        return { button, id: (owners.find((comment) => !comment.parentId) || owners[0]).id };
      });
    for (const { button } of editFor) flushSync(() => button.click());
    report[name] = {
      editButtonsFor: editFor.map(({ id }) => id).sort(),
      editorContents: Array.from(host.querySelectorAll('[contenteditable]'), (editor) => editor.textContent).filter(Boolean),
      shownNames: Array.from(host.querySelectorAll('strong'), (node) => node.textContent),
    };
    unmount();
  }
  return report;
};

// Runs editComment from each comment hook against a mocked Qortal bridge.
window.runHookEdits = async ({ profile, comments }) => {
  const report = {};
  for (const [name, useHook] of Object.entries({ blog: useBlogComments, video: useVideoComments, gallery: useGalleryComments })) {
    const published = [];
    window.qortalRequest = async (request) => {
      if (request.action === 'PUBLISH_QDN_RESOURCE') published.push(request.identifier);
      return request.action === 'SEARCH_QDN_RESOURCES' ? [] : {};
    };
    let api;
    function Harness() {
      api = useHook({ profile, notify: () => {} });
      return null;
    }
    const { unmount } = mount(<Harness />);
    await api.openComments({ identifier: 'entity-1', title: 'Entity' });
    await tick();
    const results = {};
    for (const comment of comments) {
      results[comment.id] = await api.editComment({ comment, messageHtml: '<p>edited</p>' });
      await tick();
    }
    report[name] = { results, published };
    unmount();
  }
  return report;
};
