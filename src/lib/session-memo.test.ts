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

test('an answer that a sign-out overtook is not kept', async () => {
  let clock = 0;
  const memo = sessionMemo<string>({ now: () => clock });
  let asked = 0;
  const load = async () => {
    asked += 1;
    // Signed out while Buildbase was still answering.
    await memo.forget('session-c');
    clock += 1;
    return 'maya';
  };
  assert.equal(await memo.get('session-c', load), 'maya');
  assert.equal(memo.size, 0);
  await memo.get('session-c', async () => {
    asked += 1;
    return null;
  });
  assert.equal(asked, 2);
});

test('memos with one name share what they remember and forget', async () => {
  const name = `shared-${Math.random()}`;
  const pages = sessionMemo<string>({ name });
  const signOutRoute = sessionMemo<string>({ name });
  await pages.get('session-d', async () => 'sam');
  await signOutRoute.forget('session-d');
  let asked = 0;
  await pages.get('session-d', async () => {
    asked += 1;
    return null;
  });
  assert.equal(asked, 1);
});

test('an answer that keep turns down is asked every time (#1111)', async () => {
  const memo = sessionMemo<{ guest: boolean }>({ keep: (v) => !v.guest });
  let asked = 0;
  const guest = async () => {
    asked += 1;
    return { guest: true };
  };
  await memo.get('s1', guest);
  await memo.get('s1', guest);
  assert.equal(asked, 2);
  assert.equal(memo.size, 0);
  // Once an account, it is remembered as before.
  await memo.get('s1', async () => ({ guest: false }));
  assert.deepEqual(await memo.get('s1', async () => ({ guest: true })), {
    guest: false,
  });
});
