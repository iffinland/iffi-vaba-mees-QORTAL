// Renders comments in headless Chrome through the Vite dev server (see helpers/browserFixture.mjs).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromeBinary, openFixture } from './helpers/browserFixture.mjs';

const MALICIOUS = [
  '<p>Plain text <b>bold</b> <a href="https://example.com/">link</a></p>',
  '<img src="x" onerror="window.__xss = \'img\'">',
  '<script>window.__xss = \'script\'</script>',
  '<a href="javascript:window.__xss = \'href\'" onclick="window.__xss = \'click\'">bad link</a>',
  '<p onmouseover="window.__xss = \'hover\'">hover</p>',
].join('');

let page;

before(async () => {
  if (chromeBinary) page = await openFixture('tests/fixtures/comment-render.html', 'renderComments');
});

after(async () => {
  await page?.close();
});

test('comments render without scripts or event handlers, keeping text, bold and links', { skip: !chromeBinary && 'Chrome not found' }, async () => {
  const views = JSON.parse(await page.evaluate(`(async () => {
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
