import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bannerRole,
  checksNow,
  chipHasDot,
  countLabel,
  describedIds,
  loadingView,
  mostUrgent,
  moveIndex,
  typeAhead,
} from './app-ui.ts';

test('a count badge stops at 99+', () => {
  assert.equal(countLabel(0), '0');
  assert.equal(countLabel(7), '7');
  assert.equal(countLabel(99), '99');
  assert.equal(countLabel(100), '99+');
  assert.equal(countLabel(-3), '0');
});

test('a skeleton waits 300 ms and then stays at least 400 ms', () => {
  // A quick load never shows it.
  assert.deepEqual(loadingView(100, 0, null, false), {
    show: false,
    recheckIn: 200,
  });
  assert.deepEqual(loadingView(250, 0, null, true), {
    show: false,
    recheckIn: null,
  });
  // A slow one shows it at 300 ms.
  assert.deepEqual(loadingView(300, 0, null, false), {
    show: true,
    recheckIn: null,
  });
  // Done 100 ms after it showed: it stays 300 ms more.
  assert.deepEqual(loadingView(400, 0, 300, true), {
    show: true,
    recheckIn: 300,
  });
  assert.deepEqual(loadingView(700, 0, 300, true), {
    show: false,
    recheckIn: null,
  });
});

test('arrow keys move along tabs and wrap; Home and End jump', () => {
  assert.equal(moveIndex(0, 3, 'ArrowRight'), 1);
  assert.equal(moveIndex(2, 3, 'ArrowRight'), 0);
  assert.equal(moveIndex(0, 3, 'ArrowLeft'), 2);
  assert.equal(moveIndex(1, 3, 'Home'), 0);
  assert.equal(moveIndex(0, 3, 'End'), 2);
  assert.equal(moveIndex(0, 3, 'ArrowDown'), null);
  assert.equal(moveIndex(0, 3, 'ArrowDown', 'vertical'), 1);
  assert.equal(moveIndex(0, 0, 'ArrowRight'), null);
});

test('typing a letter jumps to the next menu item with it, skipping disabled', () => {
  const items = [
    { label: 'Copy link' },
    { label: 'Duplicate' },
    { label: 'Delete', disabled: true },
    { label: 'Download' },
  ];
  assert.equal(typeAhead(items, 0, 'd'), 1);
  assert.equal(typeAhead(items, 1, 'D'), 3);
  assert.equal(typeAhead(items, 3, 'd'), 1);
  assert.equal(typeAhead(items, 0, 'z'), null);
  assert.equal(typeAhead(items, 0, ' '), null);
});

test('only Live has a dot, and only errors interrupt', () => {
  assert.equal(chipHasDot('live'), true);
  for (const tone of ['ok', 'draft', 'fix', 'info', 'plain'] as const)
    assert.equal(chipHasDot(tone), false);
  assert.equal(bannerRole('err'), 'alert');
  assert.equal(bannerRole('warn'), 'status');
});

test('a screen shows its most urgent banner', () => {
  assert.equal(mostUrgent([]), null);
  assert.equal(
    mostUrgent([
      { tone: 'info' as const, id: 'tip' },
      { tone: 'warn' as const, id: 'changes' },
      { tone: 'err' as const, id: 'broken' },
    ])?.id,
    'broken'
  );
  assert.equal(
    mostUrgent([
      { tone: 'ok' as const, id: 'live' },
      { tone: 'warn' as const, id: 'changes' },
    ])?.id,
    'changes'
  );
});

test('fields check on leaving, then on each key once they showed an error', () => {
  assert.equal(checksNow('input', false), false);
  assert.equal(checksNow('blur', false), true);
  assert.equal(checksNow('input', true), true);
  assert.equal(describedIds('a', false, 'b', null), 'a b');
  assert.equal(describedIds(false, undefined), undefined);
});
