// A new policy's address: cut after a whole word, and a second one with a
// similar title gets an address its own check takes (#289). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeSlug, MAX_POLICY_SLUG, slugError, slugFrom } from './policies.ts';

const COURSES = 'Condiciones generales de venta para todos los cursos';
const WORKSHOPS = 'Condiciones generales de venta para todos los talleres';

test('a long title is cut after a whole word, not mid-word', () => {
  assert.equal(slugFrom(COURSES), 'condiciones-generales-de-venta-para');
  assert.ok(slugFrom(COURSES).length <= MAX_POLICY_SLUG);
});

test('two similar long titles get two addresses the check takes', () => {
  const first = freeSlug(slugFrom(COURSES), new Set());
  const second = freeSlug(slugFrom(WORKSHOPS), new Set([first]));
  assert.equal(first, 'condiciones-generales-de-venta-para');
  assert.equal(second, 'condiciones-generales-de-venta-para-2');
  assert.equal(slugError(second, new Set([first])), null);
});

test('a cut that lands on a dash never leaves two dashes before the number', () => {
  // 38 characters then a dash: room for "-2" means cutting at the dash.
  const base = `${'a'.repeat(19)}-${'b'.repeat(18)}-cc`;
  const taken = new Set([slugFrom(base)]);
  const next = freeSlug(slugFrom(base), taken);
  assert.equal(slugError(next, taken), null, next);
  assert.doesNotMatch(next, /--/);
});

test('the next free number is used, and a kept address gets one too', () => {
  assert.equal(
    freeSlug('shipping', new Set(['shipping', 'shipping-2'])),
    'shipping-3'
  );
  assert.equal(freeSlug('help', new Set()), 'help-2');
});

test('one very long word is still cut to fit', () => {
  const word = 'a'.repeat(60);
  assert.equal(freeSlug(slugFrom(word), new Set()), 'a'.repeat(40));
  const second = freeSlug(slugFrom(word), new Set(['a'.repeat(40)]));
  assert.equal(second, `${'a'.repeat(38)}-2`);
});

test('a title with no letters gets policy', () => {
  assert.equal(freeSlug(slugFrom('!!!'), new Set()), 'policy');
});
