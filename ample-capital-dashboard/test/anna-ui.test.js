import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from '../server.js';

// Regression guard for the mobile Ask Anna close bug: the header ✕ control
// existed in markup but had no click binding (dropped in the text-only
// rewrite), trapping mobile users in the full-screen panel. These tests pin
// the wiring contract between index.html, anna.js, and the CSS modal rules.
// (Live click behaviour is additionally verified in-browser; see
// docs/ANNA_INTEGRATION.md.)

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const annaJs = readFileSync(join(root, 'public/js/anna.js'), 'utf8');
const appJs = readFileSync(join(root, 'public/js/app.js'), 'utf8');
const css = readFileSync(join(root, 'public/css/styles.css'), 'utf8');
const indexHtml = readFileSync(join(root, 'public/index.html'), 'utf8');

let server, base;
before(async () => {
  server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('panel markup contains toggle, scrim, panel, and a close button', async () => {
  const res = await fetch(`${base}/`);
  const html = await res.text();
  for (const id of ['anna-toggle', 'anna-scrim', 'anna-panel', 'anna-close']) {
    assert.match(html, new RegExp(`id="${id}"`), `#${id} present in served HTML`);
  }
  assert.match(html, /id="anna-close"[^>]*aria-label="Close Ask Anna panel"/);
  assert.match(indexHtml, /id="anna-panel"/);
});

test('every visible close affordance is wired to setOpen(false)', () => {
  // The ✕ button (regression: was unbound), backdrop, toggle, and Escape.
  assert.match(annaJs, /#anna-close['")\]]*[^;]*addEventListener\('click',\s*\(\)\s*=>\s*setOpen\(false\)\)/);
  assert.match(annaJs, /#anna-scrim['")\]]*[^;]*addEventListener\('click',\s*\(\)\s*=>\s*setOpen\(false\)\)/);
  assert.match(annaJs, /toggle\.addEventListener\('click',\s*\(\)\s*=>\s*setOpen\(!open\)\)/);
  assert.match(annaJs, /e\.key === 'Escape'/);
  assert.match(annaJs, /anna:close/);
});

test('close path restores toggle focus and clears inert + scroll lock hooks', () => {
  assert.match(annaJs, /toggle\.focus\(\)/, 'focus returns to the Ask Anna trigger on close');
  assert.match(annaJs, /appRoot\.inert = modal/, 'background inert follows modal mode');
  assert.match(annaJs, /toggle\.inert = modal/);
  assert.match(annaJs, /const modal = isModal\(\)/, 'inert applied only in mobile modal presentation');
  assert.match(annaJs, /dispatchEvent\(new CustomEvent\('anna:changed'\)\)/, 'scroll-lock sync notified');
  assert.match(appJs, /anna:changed/, 'app listens for Anna open/close to sync body lock');
});

test('mobile modal CSS scopes the scrim reveal to ≤700px (desktop stays non-modal)', () => {
  assert.match(css, /body:has\(\.anna-panel\.open\) \.anna-scrim\{opacity:1;pointer-events:auto;transition-duration:\.3s\}/);
  const mobileBlock = css.slice(css.indexOf('@media (max-width:700px)'));
  assert.match(mobileBlock, /body:has\(\.anna-panel\.open\) \.anna-scrim/, 'scrim reveal lives inside the mobile media query');
});
