import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createServer, isPathInsideRoot } from '../server.js';

let server, base;
before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('serves the SPA shell and JS modules', async () => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  const html = await home.text();
  assert.match(html, /AMPL Capital/);
  assert.match(html, /js\/app\.js/);
  const js = await fetch(`${base}/js/logic.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
});

test('path containment rejects sibling-prefix directories (public-evil)', () => {
  const root = join('app', 'public');
  assert.equal(isPathInsideRoot(root, join('app', 'public', 'js', 'app.js')), true);
  assert.equal(isPathInsideRoot(root, root), true);
  assert.equal(isPathInsideRoot(root, join('app', 'public-evil', 'secret.txt')), false);
  assert.equal(isPathInsideRoot(root, join('app', 'server.js')), false);
});

test('refuses path traversal and dotfiles', async () => {
  assert.equal((await fetch(`${base}/../package.json`)).status, 404);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  assert.equal((await fetch(`${base}/nope.js`)).status, 404);
});
