// The part of a clip a browser asks for (app#999). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askedRange } from './byte-range.ts';

test('no Range header, or one this can’t read, asks for the whole clip', () => {
  assert.equal(askedRange(null, 100), null);
  assert.equal(askedRange('bytes=-', 100), null);
  assert.equal(askedRange('bytes=0-10,20-30', 100), null);
  assert.equal(askedRange('items=0-10', 100), null);
});

test('a range is read as its first byte and how many', () => {
  assert.deepEqual(askedRange('bytes=0-1', 100), { offset: 0, length: 2 });
  assert.deepEqual(askedRange('bytes=10-', 100), { offset: 10, length: 90 });
  assert.deepEqual(askedRange('bytes=90-500', 100), { offset: 90, length: 10 });
  assert.deepEqual(askedRange('bytes=-30', 100), { offset: 70, length: 30 });
  assert.deepEqual(askedRange('bytes=-300', 100), { offset: 0, length: 100 });
});

test('a range past the end can’t be answered', () => {
  assert.equal(askedRange('bytes=100-', 100), 'unsatisfiable');
  assert.equal(askedRange('bytes=50-10', 100), 'unsatisfiable');
  assert.equal(askedRange('bytes=-0', 100), 'unsatisfiable');
});
