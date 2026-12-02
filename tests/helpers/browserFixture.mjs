// Opens a fixture page from the Vite dev server in headless Chrome and evaluates code in it.
// Comment rendering needs a real DOM. Without Chrome/Chromium the browser tests are skipped
// (set CHROME_PATH to point at a binary).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

export const chromeBinary = [process.env.CHROME_PATH, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  .filter(Boolean)
  .find((binary) => spawnSync(binary, ['--version'], { stdio: 'ignore' }).status === 0);

export const openFixture = async (fixturePath, readyGlobal) => {
  const profileDir = await mkdtemp(join(tmpdir(), 'ivm-browser-test-'));
  // Each fixture server gets its own dependency cache: test files run in parallel, and servers
  // sharing node_modules/.vite overwrite each other's optimized dependencies.
  const server = await createServer({
    cacheDir: join(profileDir, 'vite-cache'),
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime'] },
  });
  await server.listen();
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');

  const chrome = spawn(chromeBinary, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });
  let socket;

  const close = async () => {
    socket?.close();
    const exited = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
    await server.close();
    await rm(profileDir, { recursive: true, force: true });
  };

  try {
    let port;
    for (let attempt = 0; attempt < 100 && !port; attempt += 1) {
      port = (await readFile(join(profileDir, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
      if (!port) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(port, 'Chrome did not open a debugging port');

    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    socket = new WebSocket(target.webSocketDebuggerUrl);
    let messageId = 0;
    const pending = new Map();
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      const handler = pending.get(message.id);
      if (!handler) return;
      pending.delete(message.id);
      if (message.error) handler.reject(new Error(message.error.message));
      else handler.resolve(message.result);
    };
    await new Promise((resolve) => { socket.onopen = resolve; });
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++messageId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
      return result.value;
    };

    await send('Page.enable');
    await send('Page.navigate', { url: `${origin}/${fixturePath}` });
    await evaluate(`new Promise((resolve, reject) => {
      const started = Date.now();
      (function wait() {
        if (window[${JSON.stringify(readyGlobal)}]) resolve();
        else if (Date.now() - started > 20000) reject(new Error('Fixture did not load'));
        else setTimeout(wait, 50);
      })();
    })`);
    return { evaluate, close };
  } catch (error) {
    await close();
    throw error;
  }
};
