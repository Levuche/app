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
  readAllSales,
  readContents,
  readItem,
  readSeller,
  sellingPolicies,
  sellingPolicyDrafts,
} = await import('./selling.ts');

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
          id: seller?.id,
          canSell: SELLING_STATES.includes(state),
          payoutsPaused: state === 'payouts_paused',
          ...(state === 'paused' ? { stopped: 'team' } : {}),
          ...(state === 'restricted' ? { stopped: 'account' } : {}),
        },
        state
      );
    // Its id, to be kept with the page.
    if (seller) assert.ok(seller.id);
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
    // The countries it sells to, so a free item limited to some can be
    // refused (#365); none named here.
    buyerCountries: [],
    variants: undefined,
  });
  assert.equal(item?.variants[0].prices[0].amount, MADE_UP_AMOUNT);
  await helper('/e2e/item', { id, workspaceId, state: 'removed' });
  assert.equal(await source.item(id), null);
});

test('what an item gives buyers, as its seller reads it (#357)', async () => {
  const workspaceId = newWorkspace();
  await helper('/e2e/seller', { workspaceId, state: 'ready' });
  const { id } = (await helper('/e2e/item', { workspaceId })) as {
    id: string;
  };
  // A file with a published release gives buyers something.
  assert.deepEqual(await source.contents(workspaceId, id), { default: true });
  for (const [content, gives] of [
    ['draft-file', false],
    ['none', false],
    ['link', true],
    ['message', true],
  ] as const) {
    await helper('/e2e/item', { id, content });
    assert.deepEqual(
      await source.contents(workspaceId, id),
      { default: gives },
      content
    );
  }
  // Another workspace's item can't be read as its seller: fail closed.
  await assert.rejects(() => source.contents(newWorkspace(), id));
});

test('whether every call gets a link from the creator’s own setting (#265)', async () => {
  const workspaceId = newWorkspace();
  await helper('/e2e/seller', { workspaceId, state: 'ready' });
  assert.equal(await source.callLinks(workspaceId), false);
  const answering = (body: unknown, status = 200) =>
    buildbaseSelling({
      serverUrl: 'https://buildbase.example',
      sessionId: 'made-up-session',
      fetchFn: async () => Response.json(body, { status }),
    });
  const view = {
    available: { google: false, microsoft: false, zoom: false },
    connections: [],
    meeting: { provider: 'link', linkUrl: 'https://meet.example.com/room' },
  };
  assert.equal(await answering(view).callLinks(workspaceId), true);
  // An answer it can't use, or none, is never a yes.
  await assert.rejects(() => answering({}).callLinks(workspaceId));
  await assert.rejects(() => answering(view, 503).callLinks(workspaceId));
});

test('readContents: a variant takes the benefits it names, or all', () => {
  const body = {
    variants: [
      { id: 'all' },
      { id: 'link', benefitIds: ['l'] },
      { id: 'f', benefitIds: ['f'] },
    ],
    benefits: [
      { id: 'f', kind: 'file', seriesId: 's1' },
      { id: 'l', kind: 'link', url: ' ' },
    ],
  };
  // The file's series has no published release, and the link no address.
  assert.deepEqual(readContents(body, new Set()), {
    all: false,
    link: false,
    f: false,
  });
  assert.deepEqual(readContents(body, new Set(['s1'])), {
    all: true,
    link: false,
    f: true,
  });
  // A message needs words; a key or a manual delivery gives something.
  assert.deepEqual(
    readContents(
      {
        variants: [{ id: 'm' }],
        benefits: [{ id: 'm', kind: 'message', text: '' }],
      },
      new Set()
    ),
    { m: false }
  );
  assert.deepEqual(
    readContents(
      { variants: [{ id: 'k' }], benefits: [{ id: 'k', kind: 'license_key' }] },
      new Set()
    ),
    { k: true }
  );
  assert.deepEqual(
    readContents({ variants: [{ id: 'n' }], benefits: [] }, new Set()),
    { n: false }
  );
  assert.throws(() => readContents({}, new Set()));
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
    summary: 'A made-up line',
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
  // For a section with no words of its own (#1038).
  assert.equal(item?.summary, 'A made-up line');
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

test('a selling policy with only a draft reads as a draft, not as missing', () => {
  assert.deepEqual(sellingPolicyDrafts({}, []), {
    terms: false,
    refund: false,
    privacy: false,
  });
  assert.deepEqual(
    sellingPolicyDrafts({ privacy: 'https://example.com/privacy' }, [
      // Never published: waiting.
      { kind: 'refund', newest: null, draft: true },
      // Published, with a newer draft: it already counts.
      { kind: 'terms', newest: { version: 1 }, draft: true },
      // A draft, but a link already covers it.
      { kind: 'privacy', newest: null, draft: true },
    ] as never),
    { terms: false, refund: true, privacy: false }
  );
});

/** A made-up sales list of `total` orders, 50 a page, and what was asked. */
function salesList(total: number, { says = true } = {}) {
  const pages: number[] = [];
  let open = 0;
  let together = 0;
  const fetchFn: typeof fetch = async (input) => {
    const page = Number(new URL(String(input)).searchParams.get('page'));
    pages.push(page);
    together = Math.max(together, ++open);
    // Later pages answer first, so the order can't come from the timing.
    await new Promise((done) => setTimeout(done, 20 - page));
    open--;
    const from = (page - 1) * 50;
    return Response.json({
      docs: Array.from({ length: Math.min(50, total - from) }, (_, at) => ({
        _id: (from + at + 1).toString(16).padStart(24, '0'),
        paymentStatus: 'paid',
        buyer: { type: 'guest', email: 'buyer@example.com', name: 'Test' },
        currency: 'USD',
        total: MADE_UP_AMOUNT,
        refunded: 0,
        dispute: null,
        lines: [{ itemId: '5'.padStart(24, '0'), itemTitle: 'Test' }],
        paidAt: '2026-12-08T04:00:00.000Z',
        createdAt: '2026-12-08T03:59:00.000Z',
      })),
      hasNextPage: page * 50 < total,
      ...(says ? { totalDocs: total } : {}),
    });
  };
  const read = (max: number) =>
    readAllSales({
      serverUrl: HOST,
      sessionId: 'made-up-session',
      workspaceId: 'ws1',
      max,
      fetchFn,
    });
  return { read, pages, together: () => together };
}

test('all the orders come in order, a few pages at a time', async () => {
  const ids = (orders: { id: string }[]) =>
    orders.map((order) => parseInt(order.id, 16));
  const upTo = (n: number) => Array.from({ length: n }, (_, at) => at + 1);

  const many = salesList(430);
  const all = await many.read(1000);
  assert.deepEqual(ids(all.orders), upTo(430));
  assert.equal(all.more, false);
  // Each page once, none past the last, and never more than five at once.
  assert.deepEqual(
    [...many.pages].sort((a, b) => a - b),
    upTo(9)
  );
  assert.equal(many.together(), 5);

  // Past the most it reads, it stops there and says there are more.
  const past = salesList(430);
  const some = await past.read(200);
  assert.deepEqual(ids(some.orders), upTo(200));
  assert.equal(some.more, true);
  assert.equal(past.pages.length, 4);

  // One page, or none, is one ask.
  for (const total of [0, 7, 50]) {
    const few = salesList(total);
    const read = await few.read(1000);
    assert.deepEqual(ids(read.orders), upTo(total));
    assert.equal(read.more, false);
    assert.deepEqual(few.pages, [1]);
  }

  // Not told how many there are, it goes on a page at a time.
  const silent = salesList(120, { says: false });
  assert.deepEqual(ids((await silent.read(1000)).orders), upTo(120));
  assert.equal(silent.together(), 1);
});

test('one page of orders failing fails the read, never a list with a hole', async () => {
  const { read } = salesList(0);
  assert.ok(await read(50));
  await assert.rejects(
    readAllSales({
      serverUrl: HOST,
      sessionId: 'made-up-session',
      workspaceId: 'ws1',
      max: 1000,
      fetchFn: async (input) =>
        new URL(String(input)).searchParams.get('page') === '3'
          ? new Response(null, { status: 503 })
          : Response.json({ docs: [], hasNextPage: true, totalDocs: 400 }),
    })
  );
});
