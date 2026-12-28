import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../test/load-ui.ts';

const {
  notOnPageWords,
  productKind,
  productRows,
  productsShown,
  productsWaiting,
  sectionsByItem,
  SOLD_ROWS_MAX,
  soldByItem,
  soldSince,
  typeName,
} = await import('./product-rows.ts');
const { CREATOR_SELLING_WORDS } = await import('../selling-copy.ts');

const words = {
  payWhatYouWant: (least: string) => `Pay what you want, from ${least}`,
  free: 'Free',
  from: (least: string) => `From ${least}`,
  aMonth: (price: string) => `${price} a month`,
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
  const [row] = productRows([item('a')], {
    onPage: {},
    sold: soldByItem([]),
    words,
  });
  assert.deepEqual(row, {
    id: 'a',
    title: 'Guide a',
    typeKey: 'download',
    status: 'published',
    price: '$5',
    amount: 500,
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

test('a service whose packages differ in price reads "From" its least (#348)', () => {
  // As the section's list, the sale card and the buy page say it. Made-up
  // amounts.
  const packages = (small: number, large: number) =>
    item('s', {
      typeKey: 'service',
      variants: [
        {
          id: 'small',
          prices: [{ id: 'p1', mode: 'fixed', amount: small, currency: 'usd' }],
        },
        {
          id: 'large',
          prices: [{ id: 'p2', mode: 'fixed', amount: large, currency: 'usd' }],
        },
      ],
    });
  const [differ] = productRows([packages(1100, 2300)], {
    onPage: {},
    sold: soldByItem([]),
    words,
  });
  assert.equal(differ.price, 'From $11');
  // The same price for each package is that price, with no "From".
  const [same] = productRows([packages(1100, 1100)], {
    onPage: {},
    sold: soldByItem([]),
    words,
  });
  assert.equal(same.price, '$11');
  // A download with two variants keeps its first price: only what a
  // section sells by its packages or sizes says "From".
  const [download] = productRows(
    [{ ...packages(1100, 2300), typeKey: 'download' }],
    { onPage: {}, sold: soldByItem([]), words }
  );
  assert.equal(download.price, '$11');
});

test('a free product reads as Free and counts people who claimed (#365)', () => {
  const free = item('f', {
    variants: [
      { id: 'v', prices: [{ id: 'p', mode: 'free', currency: 'usd' }] },
    ],
  });
  const [row] = productRows([free], {
    onPage: {},
    sold: soldByItem([{ itemId: 'f', units: 3 }]),
    words,
  });
  assert.equal(row.price, 'Free');
  assert.equal(row.amount, 0);
  assert.equal(row.free, true);
  assert.equal(row.sold, 3);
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
    productRows([null, {}, { _id: '' }, 'x'], {
      onPage: {},
      sold: soldByItem([]),
      words,
    }).length,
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
    { units: { a: 3, b: 4 }, all: true }
  );
});

test('every product that sold is counted, past the five best sellers', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map((itemId) => ({
    itemId,
    units: 1,
  }));
  const [sixth, none] = productRows([item('f'), item('g')], {
    onPage: {},
    sold: soldByItem(rows),
    words,
  });
  assert.equal(sixth.sold, 1);
  assert.equal(none.sold, 0);
});

test('a product a full list of best sellers leaves out is unknown, never 0', () => {
  const rows = Array.from({ length: SOLD_ROWS_MAX }, (_, i) => ({
    itemId: `best-${i}`,
    units: 2,
  }));
  const [best, left] = productRows([item('best-0'), item('later')], {
    onPage: {},
    sold: soldByItem(rows),
    words,
  });
  assert.equal(best.sold, 2);
  assert.equal(left.sold, null);
});

test('the sold range starts 364 days back', () => {
  assert.equal(soldSince(new Date('2026-12-15T10:00:00Z')), '2025-12-16');
});

test('products are searched by any column, counted, filtered and sorted (#1065)', () => {
  const rows = productRows(
    [
      item('a', { title: 'Wallpapers', status: 'published' }),
      item('b', {
        title: 'Ebook',
        status: 'draft',
        variants: [
          {
            id: 'standard',
            prices: [{ id: 'p', mode: 'fixed', amount: 900, currency: 'usd' }],
          },
        ],
      }),
      item('c', { title: 'Presets', status: 'published', variants: [] }),
    ],
    {
      onPage: { a: [{ label: 'Featured product', blockId: 's1' }] },
      sold: { units: { a: 3, b: 7 }, all: true },
      words,
    }
  );
  const STATUS: Record<string, string> = {
    published: 'On sale',
    draft: 'Draft',
  };
  const productWords = {
    type: (key: string) => (key === 'download' ? 'Download' : key),
    status: (status: string) => STATUS[status] ?? status,
  };
  const query = (over: Record<string, unknown> = {}) => ({
    q: '',
    state: '',
    page: 1,
    rest: {},
    ...over,
  });
  const titles = (shown: { page: { rows: { title: string }[] } }) =>
    shown.page.rows.map((row) => row.title);
  const shownBy = (over: Record<string, unknown>) =>
    titles(productsShown(rows, query(over), productWords));

  // Buildbase's order until a header sorts.
  assert.deepEqual(shownBy({}), ['Wallpapers', 'Ebook', 'Presets']);
  // By status words, section name and price words.
  assert.deepEqual(shownBy({ q: 'on sale' }), ['Wallpapers', 'Presets']);
  assert.deepEqual(shownBy({ q: 'featured' }), ['Wallpapers']);
  assert.deepEqual(shownBy({ q: '$9' }), ['Ebook']);
  const drafts = productsShown(rows, query({ state: 'draft' }), productWords);
  assert.equal(drafts.state, 'draft');
  assert.deepEqual(titles(drafts), ['Ebook']);
  assert.equal(drafts.counts[''], 3);
  assert.equal(drafts.counts.published, 2);
  assert.equal(
    productsShown(rows, query({ state: 'nonsense' }), productWords).state,
    ''
  );
  // Price as money, largest first; no price last either way.
  assert.deepEqual(shownBy({ rest: { sort: '-price' } }), [
    'Ebook',
    'Wallpapers',
    'Presets',
  ]);
  assert.deepEqual(shownBy({ rest: { sort: 'sold' } }), [
    'Presets',
    'Wallpapers',
    'Ebook',
  ]);
  assert.deepEqual(shownBy({ rest: { sort: 'product' } }), [
    'Ebook',
    'Presets',
    'Wallpapers',
  ]);
});

test('a product’s sheet names the sections that take its kind (#1280)', () => {
  const { sheet } = CREATOR_SELLING_WORDS.productsTable;
  assert.equal(productKind('free-download'), 'free');
  assert.equal(productKind('tip'), 'tip');
  assert.equal(productKind('download'), 'download');
  assert.equal(productKind(undefined), 'download');
  assert.match(sheet.notOnPage[productKind('tip')], /Tip jar/);
  assert.doesNotMatch(sheet.notOnPage.tip, /Featured product|Free download/);
  assert.match(sheet.notOnPage[productKind('free-download')], /Free download/);
  assert.doesNotMatch(sheet.notOnPage.free, /Featured product|Tip jar/);
  assert.match(
    sheet.notOnPage[productKind('download')],
    /Featured product or Product in a list/
  );
  // A new tip says what it is, as a new free download does.
  assert.match(sheet.kind.tip, /Tip jar/);
});

test('a draft’s sheet says to publish it before a section can pick it', () => {
  const { sheet } = CREATOR_SELLING_WORDS.productsTable;
  for (const kind of [
    'download',
    'free',
    'tip',
    'shipped',
    'call',
    'service',
  ] as const) {
    // On sale: add the section and pick it there, as before.
    assert.equal(
      notOnPageWords(kind, 'published', sheet),
      sheet.notOnPage[kind]
    );
    assert.doesNotMatch(notOnPageWords(kind, 'published', sheet), /Publish/);
    // A draft: a section's list doesn't offer it, so publishing is first.
    const draft = notOnPageWords(kind, 'draft', sheet);
    assert.match(draft, /^Not on your page yet\. Publish it first, then add /);
    // The same sections, by the same names.
    assert.equal(
      draft.replace('Publish it first, then add ', 'Add '),
      sheet.notOnPage[kind]
    );
  }
  assert.match(notOnPageWords('service', 'draft', sheet), /Service section/);
  // The section's empty list says where a draft goes on sale.
  assert.match(
    CREATOR_SELLING_WORDS.saleCard.noProducts.body,
    /A draft shows here once you publish it in your Store, under Products\./
  );
});

test('no "No products yet" before Buildbase has answered once (#1280)', () => {
  const read = { loading: false, started: false, error: null, count: 0 };
  // The session is still loading: nothing asked, nothing answered.
  assert.equal(productsWaiting(read), true);
  assert.equal(
    productsWaiting({ ...read, loading: true, started: true }),
    true
  );
  // Answered: an empty list is empty, and a list or an error shows itself.
  assert.equal(productsWaiting({ ...read, started: true }), false);
  assert.equal(
    productsWaiting({ ...read, loading: true, started: true, count: 2 }),
    false
  );
  assert.equal(
    productsWaiting({ ...read, started: true, error: 'No answer' }),
    false
  );
});

test('a type is named in words before Buildbase’s names load', () => {
  const ours = CREATOR_SELLING_WORDS.productsTable.types;
  assert.equal(typeName('download', [], ours), 'Download');
  assert.equal(typeName('free-download', [], ours), 'Free download');
  // Buildbase's own name wins once it's here.
  const loaded = [{ key: 'download', name: 'Digital file' }];
  assert.equal(typeName('download', loaded, ours), 'Digital file');
  assert.equal(typeName('made-up', [], ours), 'made-up');
});
