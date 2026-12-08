// The affiliate code a new page keeps (Levuche affiliate program). Run with
// `npm test`; saving it in D1 is in db.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { referralFrom } from './affiliate-referral.ts';

const now = Date.UTC(2026, 11, 8, 12);
const day = 24 * 60 * 60 * 1000;

test('keeps a code and its click time', () => {
  assert.deepEqual(referralFrom(' maya_k ', String(now - day), now), {
    code: 'MAYA_K',
    clickedAt: '2026-12-07T12:00:00.000Z',
  });
});

test('drops a code that is missing or not a code', () => {
  for (const code of [
    undefined,
    '',
    'ab',
    'a'.repeat(33),
    'maya k',
    '<x>',
    ['MAYA'],
  ])
    assert.equal(referralFrom(code, String(now), now), null);
});

test('drops a click time that is missing, odd, too old or in the future', () => {
  for (const at of [
    undefined,
    '',
    'yesterday',
    '1e12',
    String(now + day),
    String(now - 366 * day),
  ])
    assert.equal(referralFrom('MAYA', at, now), null);
  // A few minutes ahead is the browser's clock.
  assert.ok(referralFrom('MAYA', String(now + 60_000), now));
});
