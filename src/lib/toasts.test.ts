import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToast, dropToast, toastLife, type Toast } from './toasts.ts';

const one = (id: number, text = `t${id}`, tone: Toast['tone'] = 'ok') => ({
  id,
  text,
  tone,
});

test('a success or a note goes after 4 seconds, an error stays', () => {
  assert.equal(toastLife('ok'), 4000);
  assert.equal(toastLife('info'), 4000);
  assert.equal(toastLife('err'), null);
});

test('three toasts at most, the oldest goes first', () => {
  let list: Toast[] = [];
  for (const id of [1, 2, 3, 4]) list = addToast(list, one(id));
  assert.deepEqual(
    list.map((t) => t.id),
    [2, 3, 4]
  );
});

test('the same words again replace the older toast', () => {
  let list = addToast([], one(1, 'Saved'));
  list = addToast(list, one(2, 'Other'));
  list = addToast(list, one(3, 'Saved'));
  assert.deepEqual(
    list.map((t) => t.id),
    [2, 3]
  );
  // An error with the same words as a success is a different toast.
  list = addToast(list, one(4, 'Saved', 'err'));
  assert.equal(list.length, 3);
});

test('closing a toast takes only that one', () => {
  const list = [one(1), one(2)];
  assert.deepEqual(
    dropToast(list, 1).map((t) => t.id),
    [2]
  );
});

test('a busy toast stays until the work replaces it', () => {
  assert.equal(toastLife('busy'), null);
});
