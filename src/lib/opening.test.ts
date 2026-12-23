import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOpening, onOpening, startOpening } from './opening.ts';

test('a screen is opening until every link that waits is done', () => {
  const heard: boolean[] = [];
  const stop = onOpening(() => heard.push(isOpening()));
  assert.equal(isOpening(), false);

  const first = startOpening();
  const second = startOpening();
  first();
  // React may clean up twice: the second time counts for nothing.
  first();
  assert.equal(isOpening(), true);
  second();
  assert.equal(isOpening(), false);
  assert.deepEqual(heard, [true, true, true, false]);

  stop();
  startOpening()();
  assert.equal(heard.length, 4);
});
