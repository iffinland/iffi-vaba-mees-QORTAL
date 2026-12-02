// Renders comments in headless Chrome through the Vite dev server, because the sanitizer and
// RichTextContent need a real DOM. Skipped when no Chrome/Chromium binary is available
// (set CHROME_PATH to point at one).
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const findChrome = () => [process.env.CHROME_PATH, 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']
  .filter(Boolean)
  .find((binary) => spawnSync(binary, ['--version'], { stdio: 'ignore' }).status === 0);
const chromeBinary = findChrome();

const MALICIOUS = [
  '<p>Plain text <b>bold</b> <a href="https://example.com/">link</a></p>',
  '<img src="x" onerror="window.__xss = \'img\'">',
  '<script>window.__xss = \'script\'</script>',
  '<a href="javascript:window.__xss = \'href\'" onclick="window.__xss = \'click\'">bad link</a>',
  '<p onmouseover="window.__xss = \'hover\'">hover</p>',
].join('');

let server;
let chrome;
let profileDir;
let socket;
let messageId = 0;
const pending = new Map();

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

before(async () => {
  if (!chromeBinary) return;
  server = await createServer({
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false },
    optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-dev-runtime'] },
  });
  await server.listen();
  const origin = server.resolvedUrls.local[0].replace(/\/$/, '');

  profileDir = await mkdtemp(join(tmpdir(), 'ivm-comment-test-'));
  chrome = spawn(chromeBinary, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profileDir}`,
    '--no-first-run', '--no-default-browser-check', 'about:blank',
  ], { stdio: 'ignore' });
  let port;
  for (let attempt = 0; attempt < 100 && !port; attempt += 1) {
    port = (await readFile(join(profileDir, 'DevToolsActivePort'), 'utf8').catch(() => '')).split('\n')[0];
    if (!port) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(port, 'Chrome did not open a debugging port');

  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  socket = new WebSocket(target.webSocketDebuggerUrl);
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    const handler = pending.get(message.id);
    if (!handler) return;
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(message.error.message));
    else handler.resolve(message.result);
  };
  await new Promise((resolve) => { socket.onopen = resolve; });
  await send('Page.enable');
  await send('Page.navigate', { url: `${origin}/tests/fixtures/comment-render.html` });
  await evaluate(`new Promise((resolve, reject) => {
    const started = Date.now();
    (function wait() {
      if (window.renderComments) resolve();
      else if (Date.now() - started > 20000) reject(new Error('Fixture did not load'));
      else setTimeout(wait, 50);
    })();
  })`);
});

after(async () => {
  socket?.close();
  if (chrome) {
    const exited = new Promise((resolve) => chrome.once('exit', resolve));
    chrome.kill();
    await exited;
  }
  await server?.close();
  if (profileDir) await rm(profileDir, { recursive: true, force: true });
});

test('comments render without scripts or event handlers, keeping text, bold and links', { skip: !chromeBinary && 'Chrome not found' }, async () => {
  const views = JSON.parse(await evaluate(`(async () => {
    const hosts = window.renderComments(${JSON.stringify(MALICIOUS)});
    // Give a failed <img> time to fire onerror, if one were ever rendered.
    await new Promise((resolve) => setTimeout(resolve, 500));
    const report = {};
    for (const [name, host] of Object.entries(hosts)) {
      const scope = name === 'basicEditor' ? host.querySelector('[contenteditable]') : host;
      const bodies = name === 'basicEditor' ? [scope] : Array.from(scope.querySelectorAll('div'))
        .filter((node) => node.textContent.startsWith('Plain text') && !node.querySelector('div'));
      const all = Array.from(scope.querySelectorAll('*'));
      report[name] = {
        bodies: bodies.length,
        text: bodies.map((node) => node.textContent),
        bold: bodies.map((node) => node.querySelector('b')?.textContent),
        links: bodies.map((node) => Array.from(node.querySelectorAll('a'), (a) => ({
          text: a.textContent, href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel'),
        }))),
        scripts: scope.querySelectorAll('script').length,
        images: scope.querySelectorAll('img').length,
        handlers: all.flatMap((node) => Array.from(node.attributes, (attr) => attr.name)).filter((name) => /^on/i.test(name)),
      };
    }
    report.xss = window.__xss ?? null;
    return JSON.stringify(report);
  })()`));

  assert.equal(views.xss, null, 'no injected code may run');
  for (const name of ['inlineComments', 'videoComments', 'basicEditor']) {
    const view = views[name];
    const expectedBodies = name === 'basicEditor' ? 1 : 2; // comment + reply
    assert.equal(view.bodies, expectedBodies, `${name}: comment bodies`);
    assert.equal(view.scripts, 0, `${name}: no <script>`);
    assert.equal(view.images, 0, `${name}: no <img>`);
    assert.deepEqual(view.handlers, [], `${name}: no event-handler attributes`);
    for (let index = 0; index < expectedBodies; index += 1) {
      assert.match(view.text[index], /^Plain text bold link/, `${name}: plain text`);
      assert.equal(view.bold[index], 'bold', `${name}: bold`);
      assert.deepEqual(view.links[index], [
        { text: 'link', href: 'https://example.com/', target: '_blank', rel: 'noopener noreferrer' },
        { text: 'bad link', href: null, target: null, rel: null },
      ], `${name}: links`);
    }
  }
});
