// Browser fixture for tests/video-form-warnings.test.mjs: renders the real video publish form and
// records React's console errors while switching between video sources.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import VideoPublishModal from '../../src/components/videos/VideoPublishModal';

const SOURCES = ['Upload file', 'Q-Tube link', 'Qortal video bridge', 'Upload file', 'Qortal video bridge', 'Q-Tube link', 'Upload file'];

window.qortalRequest = async () => [];

window.switchSources = async (editVideo) => {
  const errors = [];
  const original = console.error;
  console.error = (...args) => { errors.push(args.map(String).join(' ')); };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(
      <VideoPublishModal isOpen playlists={[]} isPublishing={false} editVideo={editVideo}
        crossPublishName="iffi vaba mees" onClose={() => {}} onPublish={async () => {}} />,
    ));
    await new Promise((resolve) => setTimeout(resolve, 50));
    for (const label of SOURCES) {
      const button = Array.from(host.querySelectorAll('button')).find((candidate) => candidate.textContent === label);
      flushSync(() => button.click());
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    return errors.filter((error) => /controlled|uncontrolled/i.test(error));
  } finally {
    console.error = original;
    root.unmount();
    host.remove();
  }
};
