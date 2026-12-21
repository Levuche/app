// Buildbase's seller routes as the product tools call them (seller-items.ts,
// #787): the addresses and session header each call sends, prices checked
// the way a page shows them, and edits that keep a product's price id.
// Nothing here reaches the network. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildbaseSellerItems,
  changedProductBody,
  draftCheck,
  newProductBody,
  withFreeLimit,
  readProductPrice,
  SellerApiError,
  slugOf,
} from './seller-items.ts';

const WS = 'a'.repeat(24);
const ITEM = 'b'.repeat(24);

function recorder(answers: Record<string, () => Response> = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const make = answers[`${init?.method ?? 'GET'} ${String(url)}`];
    return make ? make() : Response.json({ docs: [] });
  }) as typeof fetch;
  return { calls, fetchFn };
}

test('every call goes to the workspace’s seller routes with the session', async () => {
  const base = `https://api.buildbase.app/api/v1/public/workspaces/${WS}`;
  const { calls, fetchFn } = recorder({
    [`GET ${base}/items/${ITEM}`]: () =>
      Response.json({ _id: ITEM, status: 'draft' }),
    [`POST ${base}/items`]: () =>
      Response.json({ code: 'ITEM_SLUG_TAKEN' }, { status: 409 }),
    [`POST ${base}/files/uploads`]: () =>
      Response.json({
        uploadId: 'u1',
        url: 'https://storage.buildbase.app/put',
        headers: { 'content-type': 'application/pdf', bad: 1 },
      }),
  });
  const api = buildbaseSellerItems({
    serverUrl: 'https://api.buildbase.app/',
    sessionId: 's1',
    fetchFn,
  });
  await api.list(WS, { status: 'draft', typeKey: 'download' });
  assert.equal(
    calls[0].url,
    `${base}/items?status=draft&typeKey=download&limit=50`
  );
  assert.equal(
    (calls[0].init.headers as Record<string, string>)['x-session-id'],
    's1'
  );
  assert.equal((await api.get(WS, ITEM))?.status, 'draft');
  assert.equal(await draftCheck(api, WS)(ITEM), true);
  await assert.rejects(
    () => api.create(WS, { title: 'x' }),
    (error: unknown) =>
      error instanceof SellerApiError &&
      error.status === 409 &&
      error.code === 'ITEM_SLUG_TAKEN'
  );
  const target = await api.startUpload(WS, {
    name: 'a.pdf',
    size: 3,
    contentType: 'application/pdf',
  });
  assert.deepEqual(target, {
    uploadId: 'u1',
    url: 'https://storage.buildbase.app/put',
    method: 'PUT',
    headers: { 'content-type': 'application/pdf' },
    maxBytes: null,
  });
  await api.releases(WS, `levuche-${ITEM}`);
  assert.equal(
    calls.at(-1)?.url,
    `${base}/releases?seriesId=levuche-${ITEM}&limit=10`
  );

  // An upload goes only to an https address.
  const before = calls.length;
  await assert.rejects(
    () =>
      api.sendUpload(
        { ...target, url: 'http://storage.buildbase.app/put' },
        new Uint8Array(3)
      ),
    SellerApiError
  );
  assert.equal(calls.length, before, 'nothing was sent');

  // No session, no call.
  const none = buildbaseSellerItems({
    serverUrl: 'https://api.buildbase.app',
    sessionId: null,
    fetchFn,
  });
  await assert.rejects(() => none.list(WS, {}), SellerApiError);
  assert.equal(calls.length, before);
});

test('prices are ones a page can show', () => {
  assert.deepEqual(
    readProductPrice({ mode: 'fixed', currency: 'usd', amount: 500 }),
    { price: { mode: 'fixed', currency: 'usd', amount: 500 } }
  );
  assert.ok(
    'price' in readProductPrice({ mode: 'pwyw', currency: 'eur', minimum: 100 })
  );
  for (const bad of [
    null,
    { mode: 'fixed', currency: 'usd', amount: 0 },
    { mode: 'fixed', currency: 'usd', amount: 1.5 },
    { mode: 'fixed', currency: 'us', amount: 100 },
    { mode: 'pwyw', currency: 'usd', minimum: 0 },
    { mode: 'pwyw', currency: 'usd', minimum: 300, suggested: 200 },
    { mode: 'free', currency: 'usd', amount: 0 },
  ])
    assert.ok('problem' in readProductPrice(bad), JSON.stringify(bad));
  // A free product, for the Free download section (#365).
  assert.deepEqual(readProductPrice({ mode: 'free', currency: 'usd' }), {
    price: { mode: 'free', currency: 'usd' },
  });
});

test('a changed price keeps its id, and view-only fields aren’t sent', () => {
  const body = changedProductBody(
    {
      _id: ITEM,
      status: 'draft',
      typeKey: 'download',
      createdAt: 'then',
      title: 'Guide',
      variants: [
        {
          id: 'v1',
          prices: [{ id: 'p9', currency: 'usd', mode: 'fixed', amount: 100 }],
          stock: { mode: 'none' },
        },
      ],
    },
    {
      title: 'Guide two',
      price: { mode: 'fixed', currency: 'usd', amount: 900 },
    }
  );
  assert.equal(body.title, 'Guide two');
  for (const key of ['_id', 'status', 'createdAt'])
    assert.equal(key in body, false, key);
  assert.deepEqual(body.variants, [
    {
      id: 'v1',
      prices: [{ id: 'p9', currency: 'usd', mode: 'fixed', amount: 900 }],
      stock: { mode: 'none' },
    },
  ]);
});

test('a slug comes from the title', () => {
  assert.equal(slugOf('Pottery Guide: Vol. 2!'), 'pottery-guide-vol-2');
  assert.equal(slugOf('Crème brûlée'), 'creme-brulee');
});

test('a new product with a free price is a free download, any other a download', () => {
  const made = (price: Parameters<typeof newProductBody>[0]['price']) =>
    newProductBody({ title: 'Glaze chart', price });
  assert.equal(
    made({ mode: 'free', currency: 'usd' }).typeKey,
    'free-download'
  );
  // One claim per buyer (#1279): without it one email claims again and again.
  assert.deepEqual(made({ mode: 'free', currency: 'usd' }).variants, [
    {
      id: 'standard',
      prices: [{ id: 'price', currency: 'usd', mode: 'free' }],
      stock: { mode: 'none', perBuyerLimit: 1 },
    },
  ]);
  // A paid download has no limit.
  assert.deepEqual(
    made({ mode: 'fixed', currency: 'usd', amount: 1200 }).variants,
    [
      {
        id: 'standard',
        prices: [{ id: 'price', currency: 'usd', mode: 'fixed', amount: 1200 }],
        stock: { mode: 'none' },
      },
    ]
  );
  assert.equal(
    made({ mode: 'fixed', currency: 'usd', amount: 1200 }).typeKey,
    'download'
  );
  assert.equal(
    made({ mode: 'pwyw', currency: 'usd', minimum: 500 }).typeKey,
    'download'
  );
});

test('a free download changed by an agent gets the one-per-buyer limit (#1279)', () => {
  const free = (stock: Record<string, unknown>) => ({
    _id: ITEM,
    status: 'draft',
    typeKey: 'free-download',
    title: 'Glaze chart',
    variants: [
      {
        id: 'v1',
        prices: [{ id: 'p1', currency: 'usd', mode: 'free' }],
        stock,
      },
    ],
  });
  // Made before the fix: a change of words adds the limit.
  assert.deepEqual(
    changedProductBody(free({ mode: 'none' }), { title: 'Chart' }).variants,
    [
      {
        id: 'v1',
        prices: [{ id: 'p1', currency: 'usd', mode: 'free' }],
        stock: { mode: 'none', perBuyerLimit: 1 },
      },
    ]
  );
  // A limit the seller set stays.
  assert.deepEqual(
    (
      changedProductBody(free({ mode: 'none', perBuyerLimit: 3 }), {
        title: 'Chart',
      }).variants as { stock: unknown }[]
    )[0].stock,
    { mode: 'none', perBuyerLimit: 3 }
  );
  // A paid download's variants aren't touched.
  const paid = changedProductBody(
    {
      _id: ITEM,
      typeKey: 'download',
      title: 'Guide',
      variants: [{ id: 'v1', prices: [], stock: { mode: 'none' } }],
    },
    { title: 'Guide two' }
  );
  assert.deepEqual(paid.variants, [
    { id: 'v1', prices: [], stock: { mode: 'none' } },
  ]);
  // A free download with no variant gets one with the limit.
  assert.deepEqual(
    (
      changedProductBody(
        { _id: ITEM, typeKey: 'free-download', title: 'X', variants: [] },
        { price: { mode: 'free', currency: 'usd' } }
      ).variants as { stock: unknown }[]
    )[0].stock,
    { mode: 'none', perBuyerLimit: 1 }
  );
});

test('withFreeLimit changes only a free download’s variants with no limit', () => {
  assert.equal(withFreeLimit({ typeKey: 'download', variants: [] }), null);
  assert.equal(
    withFreeLimit({
      typeKey: 'free-download',
      variants: [{ id: 'v', stock: { mode: 'none', perBuyerLimit: 1 } }],
    }),
    null
  );
  assert.deepEqual(
    withFreeLimit({
      typeKey: 'free-download',
      variants: [{ id: 'v', stock: { mode: 'none' } }, { id: 'w' }],
    }),
    [
      { id: 'v', stock: { mode: 'none', perBuyerLimit: 1 } },
      { id: 'w', stock: { mode: 'none', perBuyerLimit: 1 } },
    ]
  );
});
