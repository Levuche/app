// A picture that fails to load on a live page shows a quiet panel in the
// page's colours, not the browser's broken icon and alt text (#680). Live
// pages run no script, so it's a rule in site.css. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const css = readFileSync(new URL('./site.css', import.meta.url), 'utf8');

const rule = (selector: string) =>
  new RegExp(
    `(?:^|\\n)${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`
  ).exec(css)?.[1];

test('a broken picture is covered by a panel in the page’s colours', () => {
  const after = rule('img::after');
  assert.ok(after, 'site.css has an img::after rule');
  assert.match(after, /content:\s*''/);
  assert.match(after, /position:\s*absolute/);
  assert.match(after, /inset:\s*0/);
  assert.match(after, /border-radius:\s*inherit/);
  assert.match(after, /background:\s*var\(--site-surface-2/);
});

test('only pictures not already placed get a position for the panel', () => {
  const holder = rule('img:not(.absolute, .fixed)');
  assert.ok(holder, 'site.css gives the other pictures a position');
  assert.match(holder, /position:\s*relative/);
  // Never every picture: an absolutely placed one (a player's cover) would
  // lose its place on the page.
  assert.equal(/(?:^|\n)img\s*\{[^}]*position/.test(css), false);
});
