// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { leaving, settled } from './leaving.ts';

test('waits for what was still being saved, also when it fails', async () => {
  assert.equal(await settled(), false);
  let done = () => {};
  let saved = false;
  leaving(
    new Promise<void>((resolve) => {
      done = resolve;
    }).then(() => {
      saved = true;
    })
  );
  leaving(Promise.reject(new Error('offline')));
  const waited = settled().then((any) => [any, saved]);
  done();
  assert.deepEqual(await waited, [true, true]);
  assert.equal(await settled(), false);
});
