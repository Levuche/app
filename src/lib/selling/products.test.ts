// The product picker (#188): which products a selling section can sell and
// what a pick writes. Run with `npm test`. Every id and amount is made up.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LiveItem } from './gates.ts';
import {
  pageProduct,
  pageProducts,
  pickedItem,
  pickedPrice,
  pickRefusal,
  productItem,
  productSell,
  SECTION_ITEM_TYPES,
  SECTION_PRICE_MODES,
  sectionTakes,
  summaryOf,
  unlistedProduct,
  wordsFromProduct,
} from './products.ts';

const WORKSPACE = 'ws-1';
const TYPES = SECTION_ITEM_TYPES['featured-pack'];

const item = (over: Partial<LiveItem> = {}): LiveItem => ({
  id: 'item-1',
  title: 'Wallpapers',
  typeKey: 'download',
  seller: { type: 'workspace', id: WORKSPACE },
  variants: [
    {
      id: 'default',
      prices: [{ id: 'usd-1200', currency: 'usd', amount: 1200 }],
    },
  ],
  ...over,
});

const FIXED = {
  priceMode: 'fixed',
  minimum: null,
  suggested: null,
  maximum: null,
} as const;

test('Featured product sells downloads first, and things shipped (#349)', () => {
  assert.deepEqual(TYPES, ['download', 'physical']);
});

test('a section sells only its own workspace’s products, of its types, with a fixed price', () => {
  assert.deepEqual(pageProduct(item(), WORKSPACE, TYPES), {
    id: 'item-1',
    title: 'Wallpapers',
    typeKey: 'download',
    variantId: 'default',
    priceId: 'usd-1200',
    amount: 1200,
    currency: 'usd',
    ...FIXED,
  });
  assert.equal(pageProduct(null, WORKSPACE, TYPES), null);
  // Another workspace's, or a user's.
  assert.equal(
    pageProduct(
      item({ seller: { type: 'workspace', id: 'ws-2' } }),
      WORKSPACE,
      TYPES
    ),
    null
  );
  assert.equal(
    pageProduct(
      item({ seller: { type: 'user', id: WORKSPACE } }),
      WORKSPACE,
      TYPES
    ),
    null
  );
  // A type the section doesn't take yet.
  assert.equal(
    pageProduct(item({ typeKey: 'course' }), WORKSPACE, TYPES),
    null
  );
  // Free or pay what you want: no fixed price to show.
  const free = item({
    variants: [
      {
        id: 'default',
        prices: [{ id: 'usd-free', currency: 'usd', amount: null }],
      },
    ],
  });
  assert.equal(pageProduct(free, WORKSPACE, TYPES), null);
  // Ids ui wouldn't take.
  const odd = item({
    variants: [
      {
        id: 'a b',
        prices: [{ id: 'usd-1200', currency: 'usd', amount: 1200 }],
      },
    ],
  });
  assert.equal(pageProduct(odd, WORKSPACE, TYPES), null);
  // The first variant with a fixed price.
  const second = item({
    variants: [
      {
        id: 'free',
        prices: [{ id: 'usd-free', currency: 'usd', amount: null }],
      },
      { id: 'paid', prices: [{ id: 'eur-900', currency: 'eur', amount: 900 }] },
    ],
  });
  assert.equal(pageProduct(second, WORKSPACE, TYPES)?.priceId, 'eur-900');
  assert.deepEqual(
    pageProducts(
      [item(), null, item({ id: 'item-2', typeKey: 'course' })],
      WORKSPACE,
      TYPES
    ).map((one) => one.id),
    ['item-1']
  );
});

test('a pick writes the item, its variant and its price, and the editor reads them back', () => {
  const product = pageProduct(item(), WORKSPACE, TYPES);
  assert.ok(product);
  const sell = productSell(product);
  assert.deepEqual(sell, {
    itemId: 'item-1',
    variantId: 'default',
    priceId: 'usd-1200',
  });
  assert.equal(pickedItem({ sell }), 'item-1');
  assert.equal(pickedItem({}), null);
  assert.equal(pickedItem({ sell: { planVersionId: 'plan-1' } }), null);
  assert.deepEqual(pickedPrice({ sell }, item()), {
    amount: 1200,
    currency: 'usd',
    ...FIXED,
  });
  assert.deepEqual(pickedPrice({ sell }, productItem(product, WORKSPACE)), {
    amount: 1200,
    currency: 'usd',
    ...FIXED,
  });
  // Gone, another item, or a price no longer on it.
  assert.equal(pickedPrice({ sell }, null), null);
  assert.equal(pickedPrice({ sell }, item({ id: 'item-2' })), null);
  assert.equal(
    pickedPrice(
      { sell },
      item({
        variants: [
          {
            id: 'default',
            prices: [{ id: 'usd-1500', currency: 'usd', amount: 1500 }],
          },
        ],
      })
    ),
    null
  );
});

test('a Free download takes only a free download, never one limited to countries (#365)', () => {
  const FREE = SECTION_PRICE_MODES['lead-magnet'];
  assert.deepEqual(FREE, ['free']);
  assert.deepEqual(SECTION_ITEM_TYPES['lead-magnet'], [
    'free-download',
    'download',
  ]);
  assert.deepEqual(sectionTakes('lead-magnet'), {
    types: ['free-download', 'download'],
    modes: ['free'],
  });
  const gift = item({
    variants: [
      {
        id: 'default',
        prices: [{ id: 'gift', currency: 'usd', amount: null, mode: 'free' }],
      },
    ],
  });
  assert.equal(pageProduct(gift, WORKSPACE, TYPES, FREE)?.priceMode, 'free');
  assert.equal(pageProduct(gift, WORKSPACE, TYPES, FREE)?.amount, 0);
  // A paid section never lists it; the Free download never lists a paid one.
  assert.equal(pageProduct(gift, WORKSPACE, TYPES), null);
  assert.equal(pageProduct(item(), WORKSPACE, TYPES, FREE), null);
  const limited = { ...gift, buyerCountries: ['US'] };
  assert.equal(pickRefusal(limited, FREE), 'free-countries');
  assert.equal(pickRefusal(limited, ['fixed', 'pwyw']), null);
  assert.equal(pageProduct(limited, WORKSPACE, TYPES, FREE), null);
});

test('the picker lists a free download in a Free download, and only there', () => {
  const { types, modes } = sectionTakes('lead-magnet');
  const gift = item({
    id: 'gift-1',
    typeKey: 'free-download',
    variants: [
      {
        id: 'standard',
        prices: [{ id: 'price', currency: 'usd', amount: null, mode: 'free' }],
      },
    ],
  });
  const listed = pageProducts([gift, item()], WORKSPACE, types, modes);
  assert.deepEqual(
    listed.map((one) => [one.id, one.typeKey, one.priceMode, one.amount]),
    [['gift-1', 'free-download', 'free', 0]]
  );
  assert.deepEqual(productSell(listed[0]), {
    itemId: 'gift-1',
    variantId: 'standard',
    priceId: 'price',
  });
  // A paid section never lists a free download.
  for (const section of ['featured-pack', 'pack-row'] as const) {
    const takes = sectionTakes(section);
    assert.deepEqual(
      pageProducts([gift], WORKSPACE, takes.types, takes.modes),
      []
    );
  }
  // A free download has no buyer countries; were one given, it's refused.
  assert.equal(pickRefusal(gift, modes), null);
  assert.equal(
    pageProduct({ ...gift, buyerCountries: ['US'] }, WORKSPACE, types, modes),
    null
  );
});

test('a picked product the picker can’t list keeps its name (#1039)', () => {
  // A draft, as an agent's pick_product leaves it: named, and marked a draft.
  assert.deepEqual(
    unlistedProduct({
      _id: 'item-9',
      title: '  Pilot wallpapers ',
      status: 'draft',
    }),
    { title: 'Pilot wallpapers', draft: true }
  );
  // One taken off sale since: named, not a draft.
  assert.deepEqual(
    unlistedProduct({
      _id: 'item-9',
      title: 'Pilot wallpapers',
      status: 'archived',
    }),
    { title: 'Pilot wallpapers', draft: false }
  );
  // Gone, unreadable or with no name: nothing to show but the plain words.
  assert.equal(unlistedProduct(null), null);
  assert.equal(unlistedProduct({ _id: 'item-9', status: 'draft' }), null);
  assert.equal(unlistedProduct({ title: 7, status: 'draft' }), null);
  // A name is cut to what a list row can show.
  assert.equal(
    unlistedProduct({ title: 'a'.repeat(500), status: 'draft' })?.title.length,
    120
  );
});

test('a section takes the product’s title and summary only where it has none (#1038)', () => {
  const picked = pageProduct(
    item({ summary: 'Twelve made-up wallpapers.' }),
    WORKSPACE,
    TYPES
  )!;
  assert.equal(picked.summary, 'Twelve made-up wallpapers.');
  assert.deepEqual(wordsFromProduct({}, picked), {
    title: 'Wallpapers',
    detail: 'Twelve made-up wallpapers.',
  });
  // Spaces alone are no words; the creator's own words always stay.
  assert.deepEqual(wordsFromProduct({ title: 'Mine', detail: '  ' }, picked), {
    detail: 'Twelve made-up wallpapers.',
  });
  assert.deepEqual(
    wordsFromProduct({ title: 'Mine', detail: 'My own line' }, picked),
    {}
  );
  // A product with no summary leaves the line empty.
  assert.deepEqual(
    wordsFromProduct({}, pageProduct(item(), WORKSPACE, TYPES)!),
    { title: 'Wallpapers' }
  );
  assert.deepEqual(summaryOf({ summary: ' A line ' }), { summary: 'A line' });
  for (const summary of [undefined, null, 7, '', '  '])
    assert.deepEqual(summaryOf({ summary }), {});
});
