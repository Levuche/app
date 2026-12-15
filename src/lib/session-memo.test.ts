// Who a session is, remembered for a few seconds (src/lib/session-memo.ts).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sessionMemo } from './session-memo.ts';

test('a session is asked once while remembered, then again', async () => {
  let clock = 0;
  const memo = sessionMemo<string>({ ttl: 30_000, now: () => clock });
  let asked = 0;
  const load = async () => {
    asked += 1;
    return 'maya';
  };
  assert.equal(await memo.get('session-a', load), 'maya');
  assert.equal(await memo.get('session-a', load), 'maya');
  assert.equal(asked, 1);
  clock = 30_001;
  await memo.get('session-a', load);
  assert.equal(asked, 2);
});

test('a signed-out answer is never kept, and sign-out forgets', async () => {
  const memo = sessionMemo<string>();
  let asked = 0;
  assert.equal(
    await memo.get('gone', async () => {
      asked += 1;
      return null;
    }),
    null
  );
  await memo.get('gone', async () => {
    asked += 1;
    return null;
  });
  assert.equal(asked, 2);
  await memo.get('session-b', async () => 'sam');
  await memo.forget('session-b');
  assert.equal(memo.size, 0);
});

test('sessions are kept apart, and the oldest goes when full', async () => {
  const memo = sessionMemo<string>({ max: 2 });
  await memo.get('one', async () => 'a');
  await memo.get('two', async () => 'b');
  assert.equal(await memo.get('one', async () => 'x'), 'a');
  await memo.get('three', async () => 'c');
  assert.equal(memo.size, 2);
  assert.equal(await memo.get('one', async () => 'again'), 'again');
});
