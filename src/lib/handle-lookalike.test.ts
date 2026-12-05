// Handles that read as "levuche" are kept for Levuche, so no page can pass
// for ours (#251). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  handleProblem,
  handleSuggestions,
  looksLikeLevuche,
} from './handle.ts';

test('a handle with levuche anywhere in it is kept for Levuche', () => {
  for (const handle of ['levuche-support', 'mail-levuche', 'levucheblog'])
    assert.equal(handleProblem(handle), `${handle} is kept for Levuche.`);
});

test('look-alike letters and digits read as levuche', () => {
  for (const handle of [
    'levuch3',
    'ievuche',
    '1evuche',
    'levvche',
    'le-vu-che',
  ])
    assert.match(handleProblem(handle) ?? '', /kept for Levuche/, handle);
});

test('one letter changed, added or dropped still reads as levuche', () => {
  for (const handle of ['levuch', 'leuche', 'levuuche', 'levunche', 'lebuche'])
    assert.equal(looksLikeLevuche(handle), true, handle);
});

test('ordinary names that share a few letters are free to claim', () => {
  for (const handle of [
    'sam-rivera',
    'evelyn',
    'luche',
    'deluxe',
    'levitate',
    'lavache',
    'beluche',
    'clever-uchenna',
    'ananya-yoga',
    'lev',
  ])
    assert.equal(handleProblem(handle), null, handle);
});

test('no suggestion offered for a name reads as levuche', () => {
  assert.deepEqual(handleSuggestions('levuche'), []);
  for (const name of handleSuggestions('sam'))
    assert.equal(looksLikeLevuche(name), false, name);
});
