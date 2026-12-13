// The editor's preview of a hover or a tap (ui#318, #767).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoverPreviewOf } from './hover-preview.ts';

test('a new hover or tap is previewed, staying still and other changes are not (#767)', () => {
  assert.equal(hoverPreviewOf({}, { cardHover: 'glow' }), 'hover');
  assert.equal(hoverPreviewOf({}, { buttonHover: 'tint' }), 'hover');
  assert.equal(hoverPreviewOf({}, { rowHover: 'lift' }), 'hover');
  assert.equal(hoverPreviewOf({ hover: 'lift' }, { hover: 'zoom' }), 'hover');
  assert.equal(hoverPreviewOf({}, { tap: 'press' }), 'press');
  // The tap wins when both change at once.
  assert.equal(hoverPreviewOf({}, { tap: 'press', hover: 'glow' }), 'press');
  // Staying still shows nothing, nor does a change to anything else.
  assert.equal(hoverPreviewOf({ tap: 'press' }, { tap: 'none' }), null);
  assert.equal(hoverPreviewOf({ rowHover: 'glow' }, {}), null);
  assert.equal(hoverPreviewOf({ title: 'A' }, { title: 'B' }), null);
  assert.equal(hoverPreviewOf({ hover: 'tint' }, { hover: 'tint' }), null);
});
