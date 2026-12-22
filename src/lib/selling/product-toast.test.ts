import assert from 'node:assert/strict';
import { test } from 'node:test';
import { productChange } from './product-toast.ts';

const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');

test('a save that leaves the status alone says Saved (#1040)', () => {
  assert.equal(productChange('draft', 'draft'), 'saved');
  assert.equal(productChange('published', 'published'), 'saved');
  assert.equal(productChange(undefined, 'draft'), 'saved');
  assert.equal(productChange(null, 'draft'), 'saved');
  // The form answered without a status: nothing to claim but the save.
  assert.equal(productChange('draft', undefined), 'saved');
  assert.equal(productChange('draft', ''), 'saved');
  // A status this app doesn't know yet is still a save, never a guess.
  assert.equal(productChange('draft', 'something_new'), 'saved');
});

test('publishing says it is on sale, from any status', () => {
  assert.equal(productChange('draft', 'published'), 'onSale');
  assert.equal(productChange(undefined, 'published'), 'onSale');
  assert.equal(productChange('unlisted', 'published'), 'onSale');
  assert.equal(productChange('archived', 'published'), 'onSale');
});

test('the other changes each have their own words', () => {
  assert.equal(productChange('published', 'unlisted'), 'linkOnly');
  assert.equal(productChange('published', 'archived'), 'archived');
  assert.equal(productChange('draft', 'archived'), 'archived');
  assert.equal(productChange('draft', 'pending_review'), 'review');
  assert.equal(productChange('published', 'draft'), 'offSale');
  assert.equal(productChange('unlisted', 'draft'), 'offSale');
  // Turned down, then saved again as a draft: it was never on sale.
  assert.equal(productChange('rejected', 'draft'), 'saved');
});

test('every change has words, and a status change reads as its status', () => {
  const words = CREATOR_SELLING_WORDS.productsTable;
  for (const change of [
    'saved',
    'onSale',
    'linkOnly',
    'offSale',
    'archived',
    'review',
  ] as const) {
    assert.ok(words.sheet.changed[change], change);
  }
  // The toast and the table's status column say the same thing.
  assert.equal(words.sheet.changed.onSale, words.statuses.published);
  assert.equal(words.sheet.changed.linkOnly, words.statuses.unlisted);
  assert.equal(words.sheet.changed.archived, words.statuses.archived);
  assert.equal(words.sheet.changed.review, words.statuses.pending_review);
});
