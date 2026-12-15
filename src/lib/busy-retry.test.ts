// One more try when Buildbase is busy (src/lib/busy-retry.ts). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { retryBusy } from './busy-retry.ts';

const fail = (status: number) => Object.assign(new Error('no'), { status });
const noWait = async () => {};

test('a busy answer is tried once more', async () => {
  let tries = 0;
  const value = await retryBusy(
    async () => {
      tries += 1;
      if (tries === 1) throw fail(429);
      return 'ok';
    },
    { sleep: noWait }
  );
  assert.equal(value, 'ok');
  assert.equal(tries, 2);
});

test('a second busy answer, or any other failure, is thrown', async () => {
  let tries = 0;
  await assert.rejects(
    retryBusy(
      async () => {
        tries += 1;
        throw fail(503);
      },
      { sleep: noWait }
    ),
    { status: 503 }
  );
  assert.equal(tries, 2);
  tries = 0;
  await assert.rejects(
    retryBusy(
      async () => {
        tries += 1;
        throw fail(401);
      },
      { sleep: noWait }
    ),
    { status: 401 }
  );
  assert.equal(tries, 1);
});
