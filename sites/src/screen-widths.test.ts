// Picture sizes switch where the page does (#1189): the Worker keeps the
// widths itself (SCREEN_WIDTHS in pictures.ts) and this checks they match
// ui's GRID_BREAKPOINTS and ITEM_SCREENS, so a ui bump that moves the
// page's screens can't leave picture sizes behind. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../src/test/load-ui.ts';
import { SCREEN_WIDTHS } from './pictures.ts';

const { GRID_BREAKPOINTS, ITEM_SCREENS } = await import('@levuche/ui');

test('picture sizes switch at the page’s own screen widths', () => {
  assert.deepEqual(SCREEN_WIDTHS, {
    gridTablet: GRID_BREAKPOINTS.tablet * 16,
    gridDesktop: GRID_BREAKPOINTS.desktop * 16,
    itemsTablet: ITEM_SCREENS.tablet * 16,
    itemsComputer: ITEM_SCREENS.computer * 16,
  });
});
