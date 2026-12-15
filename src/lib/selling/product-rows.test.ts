import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';

const { productRows, sectionsByItem, soldByItem, soldSince } =
  await import('./product-rows.ts');

const words = {
  payWhatYouWant: (least: string) => `Pay what you want, from ${least}`,
};

const item = (id: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  title: ` Guide ${id} `,
  typeKey: 'download',
  status: 'published',
  variants: [
    {
      id: 'standard',
      prices: [{ id: 'price', mode: 'fixed', amount: 500, currency: 'usd' }],
    },
  ],
  ...extra,
});

test('a row has the title, type, status and first price in words', () => {
  const [row] = productRows([item('a')], { onPage: {}, sold: {}, words });
  assert.deepEqual(row, {
    id: 'a',
    title: 'Guide a',
    typeKey: 'download',
    status: 'published',
    price: '$5',
    onPage: [],
    sold: 0,
  });
});

test('pay what you want reads as its least; no price reads as nothing', () => {
  const pwyw = item('b', {
    variants: [
      {
        id: 'v',
        prices: [
          {
            id: 'p',
            mode: 'pwyw',
            minimum: 100,
            suggested: 500,
            currency: 'usd',
          },
        ],
      },
    ],
  });
  const none = item('c', { variants: [] });
  const rows = productRows([pwyw, none], { onPage: {}, sold: null, words });
  assert.equal(rows[0].price, 'Pay what you want, from $1');
  assert.equal(rows[1].price, '');
});

test('sold is null for every row when the figures did not load', () => {
  const rows = productRows([item('a'), item('b')], {
    onPage: {},
    sold: null,
    words,
  });
  assert.deepEqual(
    rows.map((one) => one.sold),
    [null, null]
  );
});

test('rows without an id are left out', () => {
  assert.equal(
    productRows([null, {}, { _id: '' }, 'x'], { onPage: {}, sold: {}, words })
      .length,
    0
  );
});

test('the sections that pick an item, in page order', () => {
  const sell = (itemId: string) => ({
    itemId,
    variantId: 'standard',
    priceId: 'price',
  });
  const draft = {
    pages: [
      {
        blocks: [
          { id: '1', type: 'featured-pack', props: { sell: sell('a') } },
          { id: '2', type: 'text', props: {} },
          { id: '3', type: 'pack-row', props: { sell: sell('a') } },
          { id: '4', type: 'pack-row', props: { sell: sell('b') } },
          { id: '5', type: 'featured-pack', props: {} },
        ],
      },
    ],
  };
  const shown = sectionsByItem(draft);
  assert.deepEqual(Object.keys(shown).sort(), ['a', 'b']);
  assert.equal(shown.a.length, 2);
  assert.equal(shown.b.length, 1);
  assert.deepEqual(sectionsByItem(null), {});
});

test('units add up across an item’s variants', () => {
  assert.deepEqual(
    soldByItem([
      { itemId: 'a', units: 2 },
      { itemId: 'a', units: 1 },
      { itemId: 'b', units: 4 },
    ]),
    { a: 3, b: 4 }
  );
});

test('the sold range starts 364 days back', () => {
  assert.equal(soldSince(new Date('2026-12-15T10:00:00Z')), '2025-12-16');
});
