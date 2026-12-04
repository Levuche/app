// What a creator types in an address box becomes a handle, and the box
// lets through what the server tidies (#288). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  handleFrom,
  handleProblem,
  handleSuggestions,
  TYPED_HANDLE_PATTERN,
} from './handle.ts';

test('dots and underscores become hyphens', () => {
  assert.equal(handleFrom('ananya.yoga'), 'ananya-yoga');
  assert.equal(handleFrom('ananya_yoga'), 'ananya-yoga');
  assert.equal(handleFrom('__ananya..yoga__'), 'ananya-yoga');
});

test('accents are dropped, not turned into hyphens', () => {
  assert.equal(handleFrom('Anaïs'), 'anais');
  assert.equal(handleFrom('Les Phénomènes'), 'les-phenomenes');
  assert.equal(handleFrom('Zoë.Café'), 'zoe-cafe');
  assert.equal(handleFrom('Straße Ørsted'), 'strasse-orsted');
});

test('capitals and spaces around it are tidied', () => {
  assert.equal(handleFrom('AnanyaYoga'), 'ananyayoga');
  assert.equal(handleFrom('  ananya-yoga '), 'ananya-yoga');
});

test('a long name is cut without a hyphen at its end', () => {
  const fixed = handleFrom('a'.repeat(29) + '.yoga');
  assert.equal(fixed, 'a'.repeat(29));
  assert.equal(handleProblem(fixed), null);
  assert.equal(handleFrom('...'), '');
});

test('suggestions start from the fixed name', () => {
  assert.equal(handleSuggestions('ananya.yoga')[0], 'ananya-yoga-page');
  assert.equal(handleSuggestions('Anaïs')[0], 'anais-page');
});

test('the address box lets capitals and spaces through, not dots', () => {
  // As the browser reads a pattern attribute: the whole value, v flag.
  const box = new RegExp(`^(?:${TYPED_HANDLE_PATTERN})$`, 'v');
  for (const typed of ['AnanyaYoga', 'ananya-yoga ', ' sam-rivera'])
    assert.equal(box.test(typed), true, typed);
  for (const typed of ['ananya.yoga', 'ananya_yoga', 'an--a', '-sam'])
    assert.equal(box.test(typed), false, typed);
});
