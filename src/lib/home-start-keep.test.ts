import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOME_START_MAX } from './home-start.ts';
import {
  KEEP_FOR_MS,
  keepMade,
  keptMade,
  madeInHash,
  markMade,
} from './home-start-keep.ts';

function tab() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

test('the page after the # is kept for the tab while they sign in', () => {
  const store = tab();
  assert.equal(keepMade('#made=eyJ2IjoxfQ', store), true);
  assert.deepEqual(keptMade(store), { made: 'eyJ2IjoxfQ', sent: false });
  // Back from signing in, with no # any more.
  assert.equal(keepMade('', store), false);
  assert.deepEqual(keptMade(store), { made: 'eyJ2IjoxfQ', sent: false });
});

test('the same page again was already made; another one was not', () => {
  const store = tab();
  keepMade('#made=one', store);
  markMade(store, true);
  keepMade('#made=one', store);
  assert.equal(keptMade(store)?.sent, true);
  keepMade('#made=two', store);
  assert.equal(keptMade(store)?.sent, false);
  markMade(store, true);
  markMade(store, false);
  assert.equal(keptMade(store)?.sent, false);
});

test('nothing odd, too long or a day old is used', () => {
  assert.equal(madeInHash('#made=<script>'), null);
  assert.equal(madeInHash(`#made=${'a'.repeat(HOME_START_MAX + 1)}`), null);
  assert.equal(madeInHash('#other=1'), null);
  const store = tab();
  keepMade('#made=one', store, 0);
  assert.equal(keptMade(store, KEEP_FOR_MS + 1), null);
  store.setItem('lv-home-page', '{broken');
  assert.equal(keptMade(store), null);
});

test('a browser that refuses storage keeps the page in the address', () => {
  const store = tab();
  store.setItem = () => {
    throw new Error('refused');
  };
  assert.equal(keepMade('#made=one', store), false);
});
