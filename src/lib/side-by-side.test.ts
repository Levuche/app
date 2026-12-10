// The editor's preview with every screen side by side (#733).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SIDE_BY_SIDE_GAP, sideBySideScale } from './side-by-side.ts';

const SCREENS = [390, 820, 1200];

test('every screen is scaled by the same amount to fit the room', () => {
  const room = 960;
  const scale = sideBySideScale(room, SCREENS);
  const used =
    SCREENS.reduce((sum, width) => sum + width * scale, 0) +
    SIDE_BY_SIDE_GAP * 2;
  assert.ok(Math.abs(used - room) < 0.001, `fills ${used} of ${room}`);
  assert.ok(scale < 0.4);
});

test('screens are never drawn larger than their own size', () => {
  assert.equal(sideBySideScale(5000, SCREENS), 1);
});

test('nothing to measure yet leaves the screens at their own size', () => {
  assert.equal(sideBySideScale(0, SCREENS), 1);
  assert.equal(sideBySideScale(800, []), 1);
});

test('a very narrow room keeps a scale that still draws', () => {
  assert.equal(sideBySideScale(30, SCREENS), 0.1);
});
