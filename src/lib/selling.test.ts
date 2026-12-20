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
