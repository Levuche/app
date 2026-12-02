// Addresses typed without https:// are completed in the editor. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fullLink } from './full-link.ts';

test('puts https:// in front of a web address typed without it', () => {
  assert.equal(fullLink('example.com/cakes'), 'https://example.com/cakes');
  assert.equal(fullLink(' www.shop.in '), 'https://www.shop.in');
  assert.equal(
    fullLink('shop.co.uk?ref=1#top'),
    'https://shop.co.uk?ref=1#top'
  );
});

test('leaves full links, other kinds of link and plain text as they were', () => {
  for (const value of [
    'https://example.com',
    'http://example.com',
    'mailto:me@example.com',
    'tel:+911234567890',
    '/about',
    '#contact',
    'me@example.com',
    'not a link',
    'cakes',
    '',
  ]) {
    assert.equal(fullLink(value), value);
  }
});
