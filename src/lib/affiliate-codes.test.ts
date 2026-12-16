// A person's own affiliate code, read from Buildbase's answer to their own
// session (src/lib/my-affiliate.ts). Run with `npm test`; keeping it in D1
// and putting it on pages is in db.test.ts, the badge in sites' serve.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  codeFromAffiliates,
  FRESH_FOR_MS,
  isFresh,
} from './affiliate-codes.ts';

const programId = 'a'.repeat(24);
const row = (over: Record<string, unknown> = {}) => ({
  _id: 'b'.repeat(24),
  programId,
  status: 'active',
  code: 'maya_k',
  ...over,
});

test('takes their active code in the app’s program, upper case', () => {
  assert.equal(codeFromAffiliates({ docs: [row()] }, programId), 'MAYA_K');
  // Another program's row first doesn't matter.
  assert.equal(
    codeFromAffiliates(
      {
        docs: [
          row({ programId: 'c'.repeat(24), code: 'SELLER' }),
          row({ code: 'MINE' }),
        ],
      },
      programId
    ),
    'MINE'
  );
});

test('no code while they wait, are paused or banned, or never joined', () => {
  for (const status of ['pending', 'paused', 'banned', undefined])
    assert.equal(
      codeFromAffiliates({ docs: [row({ status })] }, programId),
      null
    );
  assert.equal(codeFromAffiliates({ docs: [] }, programId), null);
  assert.equal(
    codeFromAffiliates(
      { docs: [row({ programId: 'c'.repeat(24) })] },
      programId
    ),
    null
  );
});

test('an answer that isn’t Buildbase’s list, or a code that isn’t one, is none', () => {
  for (const answer of [
    null,
    undefined,
    'x',
    [],
    {},
    { docs: 'x' },
    { docs: [null] },
  ])
    assert.equal(codeFromAffiliates(answer, programId), null);
  for (const code of ['', 'ab', 'a'.repeat(33), 'maya k', 7, null])
    assert.equal(
      codeFromAffiliates({ docs: [row({ code })] }, programId),
      null
    );
});

test('a kept answer counts for a few hours', () => {
  const now = Date.UTC(2026, 11, 16, 12);
  const at = (ms: number) => new Date(now - ms).toISOString();
  assert.equal(isFresh(null, now), false);
  assert.equal(isFresh({ code: null, readAt: at(60_000) }, now), true);
  assert.equal(
    isFresh({ code: 'MAYA', readAt: at(FRESH_FOR_MS - 1) }, now),
    true
  );
  assert.equal(isFresh({ code: 'MAYA', readAt: at(FRESH_FOR_MS) }, now), false);
  assert.equal(isFresh({ code: 'MAYA', readAt: 'not a time' }, now), false);
});
