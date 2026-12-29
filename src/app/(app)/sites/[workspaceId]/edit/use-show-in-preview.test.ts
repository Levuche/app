// When the editor's preview moves to the open section. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scrollFor } from './use-show-in-preview.ts';

const box = { top: 100, height: 600, scrolled: 1000 };

test('a section out of view is brought to the top of the preview', () => {
  assert.equal(scrollFor(box, { top: 2100, height: 200 }), 2976);
  assert.equal(scrollFor(box, { top: -700, height: 200 }), 176);
  // Never above the page's own top.
  assert.equal(scrollFor(box, { top: -900, height: 200 }), 0);
  // Only its edge shows.
  assert.equal(scrollFor(box, { top: 650, height: 200 }), 1526);
});

test('a section in view stays where it is', () => {
  assert.equal(scrollFor(box, { top: 100, height: 200 }), null);
  assert.equal(scrollFor(box, { top: 500, height: 200 }), null);
  // Taller than the preview, and filling half of it.
  assert.equal(scrollFor(box, { top: 300, height: 2000 }), null);
});
