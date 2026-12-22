import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepReturn, RETURN_FOR_MS, takeReturn } from './sign-in-return.ts';

function memory() {
  const kept = new Map<string, string>();
  return {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
}

test('the address signing in started from comes back once', () => {
  const store = memory();
  const path = '/new?showcase=abc&quick=1&utm_campaign=xmas26&fbclid=IwAR0';
  keepReturn(path, store);
  assert.equal(takeReturn(store), path);
  assert.equal(takeReturn(store), null);
});

test('a kept address is dropped after an hour', () => {
  const store = memory();
  keepReturn('/new', store, 1000);
  assert.equal(takeReturn(store, 1000 + RETURN_FOR_MS), '/new');
  keepReturn('/new', store, 1000);
  assert.equal(takeReturn(store, 1001 + RETURN_FOR_MS), null);
});

test('only a path on this app is kept or followed', () => {
  for (const path of [
    'https://elsewhere.example/new',
    '//elsewhere.example',
    '/\\elsewhere.example',
    'javascript:alert(1)',
    '',
  ]) {
    const store = memory();
    keepReturn(path, store);
    assert.equal(takeReturn(store), null, path);
    // Put there by hand, it still isn't followed.
    store.setItem(
      'lv-sign-in-return',
      JSON.stringify({ path, at: Date.now() })
    );
    assert.equal(takeReturn(store), null, path);
  }
});

test('broken or refused storage reads as nothing kept', () => {
  const store = memory();
  store.setItem('lv-sign-in-return', '{not json');
  assert.equal(takeReturn(store), null);
  const refused = () => {
    throw new Error('refused');
  };
  const closed = { getItem: refused, setItem: refused, removeItem: refused };
  keepReturn('/new', closed);
  assert.equal(takeReturn(closed), null);
});
