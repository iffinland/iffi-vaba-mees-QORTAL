// Browser fixture for tests/comment-sanitizing.test.mjs: renders the real comment components.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import InlineComments from '../../src/components/common/InlineComments';
import RichTextEditor from '../../src/components/common/RichTextEditor';
import VideoCommentsModal from '../../src/components/videos/VideoCommentsModal';

const noop = async () => false;

window.renderComments = (messageHtml) => {
  const comments = [
    { id: 'c1', parentId: '', authorName: 'Visitor', authorAddress: 'Qvisitor', messageHtml, created: 1, updated: 1 },
    { id: 'c2', parentId: 'c1', authorName: 'Visitor', authorAddress: 'Qvisitor', messageHtml, created: 2, updated: 2 },
  ];
  const views = {
    inlineComments: <InlineComments comments={comments} isLoading={false} isSaving={false}
      onAddComment={noop} onEditComment={noop} onLoadMore={noop} canLoadMore={false} profile={null} />,
    videoComments: <VideoCommentsModal isOpen comments={comments} isLoading={false} isSaving={false}
      onAddComment={noop} onEditComment={noop} onClose={() => {}} profile={null} video={{ title: 'Video' }} />,
    basicEditor: <RichTextEditor value={messageHtml} onChange={() => {}} />,
  };
  const hosts = {};
  for (const [name, element] of Object.entries(views)) {
    const host = document.createElement('div');
    host.dataset.view = name;
    document.body.append(host);
    flushSync(() => createRoot(host).render(element));
    hosts[name] = host;
  }
  return hosts;
};
