// The selling checks' Buildbase half (selling.ts, #192), against the
// stand-in Buildbase's selling routes (e2e/stand-in-selling.mjs, which a
// contract test holds to Buildbase's published API): the seller and items as
// the checks read them, a 404 item read as gone, and anything else failing
// closed. Every amount and id here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';
import {
  createSelling,
  SELLER_STATES,
  SELLING_STATES,
} from '../../e2e/stand-in-selling.mjs';

const {
  buildbaseSelling,
  loadProducts,
  readItem,
  readProducts,
  readSeller,
  sellingPolicies,
} = await import('./selling.ts');
const { productOf, sellFor, titleAfterPick } =
  await import('./selling/products.ts');
const { formatPrice } = await import('./billing.ts');

/** Made up: no real price is ever written down. */
const MADE_UP_AMOUNT = 4321;
const HOST = 'http://localhost:3101';
const stand = createSelling({ host: HOST });

/** fetch, answered by the stand-in; every call kept. */
const asked: { url: string; session: string | null }[] = [];
const standInFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  const headers = Object.fromEntries(
    Object.entries((init?.headers ?? {}) as Record<string, string>).map(
      ([name, value]) => [name.toLowerCase(), value]
    )
  );
  asked.push({ url: url.pathname, session: headers['x-session-id'] ?? null });
  const answer = (await stand.route(init?.method ?? 'GET', url.pathname, {
    headers,
    query: url.searchParams,
    body: async () => ({}),
    member: () => undefined,
  })) as { status: number; body: unknown } | undefined;
  assert.ok(answer, `${url.pathname} is a stand-in route`);
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { 'content-type': 'application/json' },
  });
};

const source = buildbaseSelling({
  serverUrl: `${HOST}/`,
  sessionId: 'made-up-session',
  fetchFn: standInFetch,
});

async function helper(path: string, body: Record<string, unknown>) {
  const answer = (await stand.route('POST', path, {
    headers: {},
    query: new URLSearchParams(),
    body: async () => body,
    member: () => undefined,
  })) as { status: number; body: Record<string, unknown> };
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  return answer.body;
}

let count = 0;
const newWorkspace = () => `ws${String(++count).padStart(22, '0')}`;

test('the seller in each state, as the checks read it', async () => {
  for (const state of Object.keys(SELLER_STATES)) {
    const workspaceId = newWorkspace();
    await helper('/e2e/seller', { workspaceId, state });
    const seller = await source.seller(workspaceId);
    if (state === 'none') assert.equal(seller, null);
    else
      assert.deepEqual(
        seller,
        {
          canSell: SELLING_STATES.includes(state),
          payoutsPaused: state === 'payouts_paused',
        },
        state
      );
  }
  assert.ok(asked.every((call) => call.session === 'made-up-session'));
});

test('an item as the checks read it; removed reads as gone', async () => {
  const workspaceId = newWorkspace();
  await helper('/e2e/seller', { workspaceId, state: 'ready' });
  const { id } = (await helper('/e2e/item', {
    workspaceId,
    title: 'Made-up guide',
    amount: MADE_UP_AMOUNT,
  })) as { id: string };
  const item = await source.item(id);
  assert.deepEqual(item && { ...item, variants: undefined }, {
    id,
    title: 'Made-up guide',
    typeKey: 'download',
    seller: { type: 'workspace', id: workspaceId },
    variants: undefined,
  });
  assert.equal(item?.variants[0].prices[0].amount, MADE_UP_AMOUNT);
  await helper('/e2e/item', { id, workspaceId, state: 'removed' });
  assert.equal(await source.item(id), null);
});

test('anything else Buildbase answers fails closed', async () => {
  const workspaceId = newWorkspace();
  await helper('/e2e/selling-off', { off: true, workspaceId });
  await helper('/e2e/seller', { workspaceId, state: 'ready' });
  const { id } = (await helper('/e2e/item', { workspaceId })) as {
    id: string;
  };
  // 503 SELLING_UNAVAILABLE is not "gone": the check can't answer.
  await assert.rejects(() => source.item(id));
  await assert.rejects(() => source.item('not-an-id'));
  await assert.rejects(() =>
    buildbaseSelling({
      serverUrl: HOST,
      sessionId: null,
      fetchFn: standInFetch,
    }).seller(workspaceId)
  );
  await assert.rejects(() =>
    buildbaseSelling({
      serverUrl: HOST,
      sessionId: 's',
      fetchFn: async () => {
        throw new Error('offline');
      },
    }).seller(workspaceId)
  );
  assert.throws(() => readSeller('nope'));
  assert.throws(() => readSeller({ seller: 'nope' }));
  assert.throws(() => readItem({}));
});

test('readSeller and readItem keep only what the checks compare', () => {
  // An older answer without abilities sells only while active.
  assert.deepEqual(readSeller({ seller: { status: 'active' } }), {
    canSell: true,
    payoutsPaused: false,
  });
  assert.deepEqual(readSeller({ seller: { status: 'restricted' } }), {
    canSell: false,
    payoutsPaused: false,
  });
  assert.deepEqual(
    readSeller({
      seller: {
        status: 'active',
        abilities: { canSell: true, canGetPaid: false },
      },
    }),
    { canSell: true, payoutsPaused: true }
  );
  assert.equal(readSeller({ seller: null }), null);
  // Draft and archived items can't be bought.
  for (const status of ['draft', 'archived'])
    assert.equal(readItem({ _id: 'i', status }), null);
  const item = readItem({
    _id: 'i',
    status: 'unlisted',
    title: 'T',
    typeKey: 'download',
    seller: { subject: { type: 'workspace', id: 'w' } },
    variants: [
      {
        id: 'v',
        prices: [
          {
            id: 'old',
            currency: 'usd',
            mode: 'fixed',
            amount: 1,
            retired: true,
          },
          { id: 'pwyw', currency: 'usd', mode: 'custom' },
          { id: 'now', currency: 'usd', mode: 'fixed', amount: MADE_UP_AMOUNT },
        ],
      },
    ],
  });
  assert.deepEqual(item?.variants, [
    {
      id: 'v',
      prices: [
        { id: 'pwyw', currency: 'usd', amount: null },
        { id: 'now', currency: 'usd', amount: MADE_UP_AMOUNT },
      ],
    },
  ]);
});

test('a selling page’s policies: linked or written and published', () => {
  assert.deepEqual(sellingPolicies({}, []), {
    terms: false,
    refund: false,
    privacy: false,
  });
  assert.deepEqual(
    sellingPolicies({ terms: 'https://example.com/terms' }, [
      { kind: 'refund', newest: { version: 1 } },
      { kind: 'privacy', newest: null },
    ] as never),
    { terms: true, refund: true, privacy: false }
  );
});

test('the product picker lists the page’s own items, at their price now (#188)', async () => {
  const workspaceId = newWorkspace();
  const made = await helper('/e2e/item', {
    workspaceId,
    title: 'Made-up guide',
    amount: MADE_UP_AMOUNT,
  });
  const removed = await helper('/e2e/item', { workspaceId, title: 'Gone' });
  await helper('/e2e/item', { id: removed.id, state: 'removed' });
  await helper('/e2e/item', { workspaceId: newWorkspace(), title: 'Not ours' });

  const products = await source.products(workspaceId);
  assert.deepEqual(
    products.map((one) => [one.itemId, one.title, one.price]),
    [
      [
        made.id,
        'Made-up guide',
        formatPrice({ amount: MADE_UP_AMOUNT, currency: 'usd' }),
      ],
    ]
  );
  const [product] = products;
  assert.equal(product.amount, MADE_UP_AMOUNT);
  assert.deepEqual(sellFor(product), {
    itemId: made.id,
    variantId: 'default',
    priceId: product.priceId,
  });
  assert.equal(productOf(sellFor(product), products), product);
  assert.equal(productOf({ itemId: 'x' }, products), null);
  assert.equal(productOf(sellFor(product), null), null);

  // A new price shows at once: the picker reads Buildbase every time.
  await helper('/e2e/item', { id: made.id, amount: MADE_UP_AMOUNT + 100 });
  const [now] = await source.products(workspaceId);
  assert.equal(
    now.price,
    formatPrice({ amount: MADE_UP_AMOUNT + 100, currency: 'usd' })
  );
  // The saved sell names the item: the product is still the one picked.
  assert.equal(productOf(sellFor(product), [now])?.itemId, made.id);
});

test('an item of another seller, or with no fixed price, is no product', () => {
  const item = (seller: string, amount: number | null) => ({
    _id: 'item1',
    title: 'Made-up',
    typeKey: 'download',
    status: 'published',
    seller: { subject: { type: 'workspace', id: seller } },
    variants: [
      {
        id: 'v1',
        prices: [
          amount === null
            ? { id: 'p1', currency: 'usd', mode: 'free' }
            : { id: 'p1', currency: 'usd', mode: 'fixed', amount },
        ],
      },
    ],
  });
  assert.equal(readProducts({ docs: [item('ws-a', 100)] }, 'ws-a').length, 1);
  assert.deepEqual(readProducts({ docs: [item('ws-b', 100)] }, 'ws-a'), []);
  assert.deepEqual(readProducts({ docs: [item('ws-a', null)] }, 'ws-a'), []);
  assert.deepEqual(
    readProducts({ docs: [{ ...item('ws-a', 100), status: 'draft' }] }, 'ws-a'),
    []
  );
  assert.throws(() => readProducts({ items: [] }, 'ws-a'));
});

test('the products fail closed when Buildbase doesn’t answer', async () => {
  const failing = {
    products: async () => {
      throw new Error('no answer');
    },
  };
  const said = console.error;
  console.error = () => {};
  try {
    assert.equal(await loadProducts(failing, 'ws-a'), null);
  } finally {
    console.error = said;
  }
});

test('the title follows the product, unless the creator wrote their own', () => {
  const product = (title: string) =>
    ({ title }) as Parameters<typeof titleAfterPick>[2];
  assert.equal(titleAfterPick('', null, product('Guide')), 'Guide');
  assert.equal(titleAfterPick(undefined, null, product('Guide')), 'Guide');
  assert.equal(
    titleAfterPick('Guide', product('Guide'), product('Course')),
    'Course'
  );
  assert.equal(
    titleAfterPick('My best guide', product('Guide'), product('Course')),
    'My best guide'
  );
});
