// Whether a section is linked to a real product (B4): the shared check
// behind "does this section sell". Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  hasProductSetting,
  linksToProduct,
  productRefs,
  type ProductField,
} from './product-link.ts';

const PRODUCT = { itemId: 'item_1', variantId: 'var_1', priceId: 'price_1' };
const isProduct = (ref: unknown) =>
  typeof ref === 'object' && ref !== null && 'itemId' in ref;

// A card with its own product, like a booking or membership card.
const CARD: ProductField[] = [
  { name: 'title', type: 'text' },
  { name: 'price', type: 'text' },
  { name: 'href', type: 'link' },
  { name: 'sell', type: 'product' },
];

// Products in a list, like a grid of products or a pricing table's plans,
// and one inside a group.
const LIST: ProductField[] = [
  {
    name: 'plans',
    type: 'list',
    fields: [
      { name: 'name', type: 'text' },
      { name: 'sell', type: 'product' },
      { name: 'yearlySell', type: 'product' },
    ],
  },
  {
    name: 'extra',
    type: 'group',
    fields: [{ name: 'sell', type: 'product' }],
  },
];

test('a section can sell when any setting, at any depth, takes a product', () => {
  assert.ok(hasProductSetting(CARD));
  assert.ok(hasProductSetting(LIST));
  assert.ok(
    !hasProductSetting([
      { name: 'title', type: 'text' },
      { name: 'links', type: 'list', fields: [{ name: 'href', type: 'link' }] },
    ])
  );
});

test('a card with a typed price and no product is not linked to one', () => {
  const typed = {
    title: 'Book a free call',
    price: 'Free',
    href: 'https://cal.example/call',
  };
  assert.deepEqual(productRefs(CARD, typed), []);
  assert.equal(linksToProduct(CARD, typed, isProduct), false);
  // Cleared, or never set.
  assert.equal(
    linksToProduct(CARD, { ...typed, sell: null }, isProduct),
    false
  );
  assert.equal(linksToProduct(CARD, undefined, isProduct), false);
  assert.equal(linksToProduct(CARD, [], isProduct), false);
});

test('a card linked to a product sells', () => {
  assert.equal(linksToProduct(CARD, { sell: PRODUCT }, isProduct), true);
  // A ref the caller doesn't accept, such as one naming nothing, doesn't.
  assert.equal(
    linksToProduct(CARD, { sell: { itemId: '' } }, () => false),
    false
  );
});

test('a product in any list item or group counts, and only there', () => {
  const none = { plans: [{ name: 'Basic' }, { name: 'Pro' }] };
  assert.equal(linksToProduct(LIST, none, isProduct), false);
  const second = {
    plans: [{ name: 'Basic' }, { name: 'Pro', yearlySell: PRODUCT }],
  };
  assert.deepEqual(productRefs(LIST, second), [PRODUCT]);
  assert.equal(linksToProduct(LIST, second, isProduct), true);
  assert.equal(
    linksToProduct(LIST, { extra: { sell: PRODUCT } }, isProduct),
    true
  );
  // A product saved under a name the settings don't have isn't read.
  assert.equal(
    linksToProduct(LIST, { sell: PRODUCT, plans: 'not a list' }, isProduct),
    false
  );
});
