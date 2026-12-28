// Something shipped, on /buy and /order (#400): the form asks its size, how
// many and the country, Update only draws it again, a press starts one
// checkout at the size's confirmed price, and the order page follows the
// parcel with the city and country alone. Read against the e2e stand-in
// (e2e/stand-in-selling.mjs), with fetch swapped while each test runs.
// Every id, name, email, address and price here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  createSelling,
  MADE_UP_ADDRESS,
  STAND_IN_ORG,
} from '../../e2e/stand-in-selling.mjs';
import { siteStore } from '../../src/lib/db.ts';
import { policyStore } from '../../src/lib/policy-store.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { fullCode, NO_END } from '../../src/lib/selling/codes.ts';
import { keepCodesUntil } from '../../src/lib/selling/codes-until.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { forgetBuyReads } from './buy.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const TOKEN = `${STAND_IN_ORG}:made-up`;
const dir = mkdtempSync(join(tmpdir(), 'levuche-ship-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  const { DB } = proxy.env;
  env = {
    DB,
    BUILD_ID: 'test',
    SELLING: 'on',
    BUILDBASE_API_TOKEN: TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'bb.test',
    BUY_ITEM_CACHE_SECONDS: '60',
  };
  await DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
});
after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const renderer = {
  buy: ({ view }) => `buy ${JSON.stringify(view)}`,
  order: ({ order }) => `order ${JSON.stringify(order)}`,
  missing: ({ why }) => `missing ${why}`,
} as Partial<Renderer> as Renderer;

const SHIRT = {
  title: 'Test shirt',
  typeKey: 'physical',
  content: 'none',
  options: [
    {
      id: 'size',
      name: 'Size',
      values: [
        { id: 's', label: 'Small' },
        { id: 'l', label: 'Large' },
      ],
    },
  ],
  variants: [
    {
      id: 'small',
      optionValues: { size: 's' },
      amount: 2100,
      stock: 9,
      quantity: { min: 1, max: 3 },
    },
    {
      id: 'large',
      optionValues: { size: 'l' },
      amount: 2500,
      stock: 2,
      quantity: { min: 1, max: 3 },
    },
  ],
};

/** A live page selling the shirt, and a Buildbase that answers for it. */
async function shop(
  handle: string,
  { policy = true, freeOver = null as number | null } = {}
) {
  const workspaceId = `ws-${handle}`;
  const bb = createSelling({ host: 'https://bb.test', apiToken: TOKEN });
  const real = { fetch: globalThis.fetch, error: console.error };
  const logged: string[] = [];
  const calls: { method: string; path: string; status?: number }[] = [];
  const ask = (method: string, path: string, body?: unknown) =>
    bb.route(method, path, { body: async () => body ?? {} });
  console.error = (...said: unknown[]) => logged.push(said.join(' '));
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const call: (typeof calls)[number] = { method, path: url.pathname };
    calls.push(call);
    const answer = await bb.route(method, url.pathname, {
      headers: Object.fromEntries(new Headers(init?.headers)),
      query: url.searchParams,
      body: async () => JSON.parse(String(init?.body ?? '{}')),
    });
    call.status = answer?.status;
    return answer
      ? Response.json(answer.body, { status: answer.status })
      : Response.json({}, { status: 404 });
  }) as typeof fetch;

  await ask('POST', '/e2e/seller', { workspaceId, state: 'ready' });
  const made = await ask('POST', '/e2e/item', { workspaceId, ...SHIRT });
  const { item } = made!.body as {
    item: {
      _id: string;
      variants: { id: string; prices: { id: string; amount: number }[] }[];
    };
  };
  await ask('POST', '/e2e/shipping', {
    workspaceId,
    rates: [
      { name: 'Standard', amount: 500, countries: ['US', 'CA'], freeOver },
      { name: 'Express', amount: 900, countries: ['US', 'CA'] },
    ],
  });

  const DB = env.DB;
  const store = siteStore(DB, { workspaceId });
  const [first] = item.variants;
  const sell = {
    itemId: item._id,
    variantId: first.id,
    priceId: first.prices[0].id,
  };
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    { type: 'featured-pack', props: { title: 'Test shirt', sell } },
  ]);
  assert.ok(site);
  const row = await DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'featured-pack'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  if (policy) {
    const policies = policyStore(DB, { workspaceId });
    const written = await policies.create(site.id, 'shipping', {
      title: 'Shipping and returns',
      slug: 'shipping-and-returns',
      description: '',
      body: 'We post within two days.',
    });
    assert.ok(written && typeof written === 'object');
    await policies.publish(site.id, written.id, { note: null, by: 'user-1' });
  }
  const confirmation = crypto.randomUUID();
  await DB.batch([
    DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, choices)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, 2100, 'usd', 'physical', ?7, 't1',
       'user-1', ?8)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      sell.itemId,
      sell.variantId,
      sell.priceId,
      'a'.repeat(64),
      item.variants
        .map((one) => `${one.id}:${one.prices[0].id}:${one.prices[0].amount}`)
        .sort()
        .join(',')
    ),
    DB.prepare(
      'UPDATE sites SET selling_allowed = 1, legal = ?2 WHERE id = ?1'
    ).bind(
      site.id,
      JSON.stringify({
        terms: 'https://sam.example/terms',
        refund: 'https://sam.example/refund',
      })
    ),
  ]);
  assert.equal(
    await store.publish(site.id, 'user-1', null, undefined, [confirmation]),
    1
  );
  forgetBuyReads();
  const at = `https://${handle}.levuche.page/buy/${row.id}`;
  return {
    ask,
    finish: (orderId: string) => bb.finishCheckout(orderId, true),
    at,
    item,
    siteId: site.id,
    logged,
    calls,
    workspaceId,
    checkouts: () => calls.filter((one) => one.path.endsWith('/checkout')),
    /** Those that made an order: one with too few left is refused. */
    started: () =>
      calls.filter(
        (one) => one.path.endsWith('/checkout') && one.status === 200
      ),
    restore: () => {
      globalThis.fetch = real.fetch;
      console.error = real.error;
      forgetBuyReads();
    },
  };
}

function visit(url: string, init: RequestInit = {}, country = 'US') {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country } });
  return request;
}

const BUYER = { name: 'Ana Buyer', email: 'ana.buyer@example.com' };
const press = async (at: string, fields: Record<string, string>, own = env) =>
  serve(
    visit(at, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(at).origin,
        'CF-Connecting-IP': '203.0.113.9',
      },
      body: new URLSearchParams({
        [NONCE_FIELD]: await newNonce(TOKEN),
        ...fields,
      }).toString(),
    }),
    own,
    renderer
  );

interface Drawn {
  state: string;
  values?: { name?: string; email?: string };
  invalid?: Record<string, unknown>;
  ship?: {
    priceLine: string;
    line: string;
    country: string | null;
    noShipping: boolean;
    left: number | null;
    quantity: { value: number } | null;
    invalid: Record<string, unknown>;
    axes: { selected?: string; values: { soldOut?: boolean }[] }[];
    countries: { code: string }[];
  };
}
const drawn = async (response: Response) => {
  const text = await response.text();
  assert.match(text, /^buy /);
  return JSON.parse(text.slice(4)) as Drawn;
};

test('the buy page asks for the size and country, with the seller’s own rates', async () => {
  const bb = await shop('shipopen');
  try {
    const response = await serve(visit(bb.at), env, renderer);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    const view = await drawn(response);
    assert.equal(view.state, 'open');
    assert.equal(view.ship?.priceLine, 'From $21');
    assert.equal(view.ship?.country, 'US');
    assert.deepEqual(
      view.ship?.countries.map((one) => one.code),
      ['CA', 'US']
    );
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
  }
});

test('Update draws the picks again and never starts a checkout, however often', async () => {
  const bb = await shop('shiprefresh');
  try {
    for (const quantity of ['1', '2', '2'])
      await press(bb.at, { refresh: '1', 'option.size': 'l', quantity });
    const response = await press(bb.at, {
      ...BUYER,
      refresh: '1',
      'option.size': 'l',
      quantity: '2',
      country: 'CA',
    });
    assert.equal(response.status, 200);
    const view = await drawn(response);
    assert.equal(view.ship?.priceLine, '$50 (2 × $25)');
    assert.equal(view.ship?.country, 'CA');
    assert.equal(view.ship?.left, 2);
    assert.equal(
      view.ship?.line,
      'Shipping: Standard $5; Express $9. You pick one when you pay.'
    );
    assert.deepEqual(view.values, BUYER);
    assert.deepEqual(view.ship?.invalid, {});
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
  }
});

test('a discount code that ends free shipping says so before the payment page (#263)', async () => {
  const bb = await shop('shipcode', { freeOver: 5000 });
  const switched = { ...env, DISCOUNT_CODES: 'on' };
  const apply = async (more: Record<string, string>) =>
    drawn(
      await press(
        bb.at,
        {
          'option.size': 'l',
          quantity: '2',
          country: 'US',
          code_check: '1',
          ...more,
        },
        switched
      )
    );
  try {
    await keepCodesUntil(env.DB, bb.siteId, NO_END);
    const made = await bb.ask(
      'POST',
      `/api/v1/public/workspaces/${bb.workspaceId}/coupons`,
      {
        code: fullCode(bb.siteId, 'SUMMER'),
        kind: 'percent',
        percentBps: 2000,
      }
    );
    assert.equal(made!.status, 201);
    const without = await apply({ code: '' });
    assert.match(without.ship!.line, /Standard free/i);
    const view = await apply({ code: 'SUMMER' });
    assert.equal(view.ship!.priceLine, '$40 with SUMMER');
    assert.match(view.ship!.line, /Standard \$5; Express \$9/);
  } finally {
    bb.restore();
  }
});

test('a press starts the picked size, that many, to that country, at its confirmed price', async () => {
  const bb = await shop('shippress');
  try {
    const response = await press(bb.at, {
      ...BUYER,
      'option.size': 'l',
      quantity: '2',
      country: 'CA',
      // Not the form's to say: the size and its price come from the press.
      variantId: 'small',
      priceId: 'made-up',
      amount: '1',
    });
    assert.equal(response.status, 303);
    assert.match(response.headers.get('Location') ?? '', /^https:\/\/bb\.test/);
    const large = bb.item.variants[1];
    const [call] = (
      (await bb.ask('GET', '/e2e/calls'))!.body as {
        kind: string;
        asked: Record<string, unknown>;
      }[]
    ).filter((one) => one.kind === 'checkout');
    assert.equal(call.asked.variantId, 'large');
    assert.equal(call.asked.priceId, large.prices[0].id);
    assert.equal(call.asked.quantity, 2);
    assert.equal(call.asked.amount, 2500);
    assert.equal(call.asked.buyerCountry, 'CA');
    assert.equal(call.asked.buyerIpCountry, 'US');

    // Back from the payment page, the picks are as they were left, the last
    // two of them held by this very order.
    forgetBuyReads();
    const Cookie = response.headers
      .getSetCookie()
      .map((one) => one.split(';')[0])
      .join('; ');
    const back = await drawn(
      await serve(
        visit(`${bb.at}?back=1`, { headers: { Cookie } }),
        env,
        renderer
      )
    );
    assert.deepEqual(back.values, BUYER);
    assert.equal(back.ship?.axes[0].selected, 'l');
    assert.equal(back.ship?.country, 'CA');
    assert.equal(back.ship?.quantity?.value, 2);
    assert.equal(back.ship?.axes[0].values[1].soldOut, undefined);
    assert.equal(bb.checkouts().length, 1);
  } finally {
    bb.restore();
  }
});

test('a press missing a pick, or with one the page never offered, starts nothing', async () => {
  const bb = await shop('shipwrong');
  try {
    const good = { ...BUYER, 'option.size': 'l', country: 'US' };
    for (const [fields, wrong] of [
      [{ 'option.size': '' }, { options: { size: true } }],
      [{ 'option.size': 'retired' }, { options: { size: true } }],
      [{ quantity: '3' }, { quantity: true }],
      [{ country: 'AU' }, { country: true }],
      [{ country: 'DE' }, { country: true }],
    ] as const) {
      const asked = bb.checkouts().length;
      const response = await press(bb.at, { ...good, ...fields });
      assert.equal(response.status, 422, JSON.stringify(fields));
      const view = await drawn(response);
      assert.deepEqual(view.ship?.invalid, wrong);
      assert.deepEqual(view.values, BUYER);
      // Only too many is asked about: they may be this press's own.
      assert.equal(
        bb.checkouts().length - asked,
        'quantity' in fields ? 1 : 0,
        JSON.stringify(fields)
      );
    }
    // Name and email are checked in the same go as the picks.
    const both = await drawn(await press(bb.at, { country: 'US' }));
    assert.deepEqual(both.invalid, { name: true, email: true });
    assert.deepEqual(both.ship?.invalid, { options: { size: true } });
    assert.equal(bb.checkouts().length, 1);
    assert.equal(bb.started().length, 0);
  } finally {
    bb.restore();
  }
});

test('a size that sells out meanwhile is drawn as gone; the whole product, as sold out', async () => {
  const bb = await shop('shipgone');
  const pick = { ...BUYER, 'option.size': 'l', country: 'US' };
  const stock = (small: number, large: number) =>
    bb.ask('POST', '/e2e/item', {
      id: bb.item._id,
      stocks: { small, large },
    });
  try {
    // Read while there were two; gone by the press's own read.
    await serve(visit(bb.at), env, renderer);
    await stock(9, 0);
    const response = await press(bb.at, pick);
    assert.equal(response.status, 422);
    const view = await drawn(response);
    assert.match(view.ship?.line ?? '', /^That one is sold out/);
    assert.equal(view.ship?.axes[0].values[1].soldOut, true);
    assert.equal(bb.started().length, 0);
    await stock(0, 0);
    const small = { ...pick, 'option.size': 's' };
    assert.equal((await drawn(await press(bb.at, small))).state, 'sold-out');
    forgetBuyReads();
    const closed = await serve(visit(bb.at), env, renderer);
    assert.equal((await drawn(closed)).state, 'sold-out');
  } finally {
    bb.restore();
  }
});

test('no rate, or no Shipping and returns policy: the page takes no orders', async () => {
  const none = await shop('shipnopolicy', { policy: false });
  try {
    const view = await drawn(await serve(visit(none.at), env, renderer));
    assert.equal(view.state, 'not-taking-orders');
  } finally {
    none.restore();
  }
  const bb = await shop('shipnorate');
  try {
    // The rates went after the page was read: Buildbase refuses, and the
    // buyer is told it doesn't go there, not that it's off sale.
    await serve(visit(bb.at), env, renderer);
    await bb.ask('POST', '/e2e/shipping', {
      workspaceId: bb.workspaceId,
      rates: [],
    });
    const refused = await press(bb.at, {
      ...BUYER,
      'option.size': 's',
      country: 'US',
    });
    assert.equal(refused.status, 409);
    assert.equal((await drawn(refused)).ship?.noShipping, true);
    forgetBuyReads();
    const view = await drawn(await serve(visit(bb.at), env, renderer));
    assert.equal(view.state, 'not-taking-orders');
  } finally {
    bb.restore();
  }
});

test('the order page follows the parcel, and no street, name or email is drawn or logged', async () => {
  const bb = await shop('shiporder');
  try {
    const started = await press(bb.at, {
      ...BUYER,
      'option.size': 'l',
      country: 'US',
    });
    const orderId = new URL(
      started.headers.get('Location') ?? ''
    ).searchParams.get('order')!;
    bb.finish(orderId);
    const [receipt] = (await bb.ask('GET', '/e2e/receipts'))!.body as {
      link: string;
    }[];
    const read = async () => {
      const response = await serve(visit(receipt.link), env, renderer);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
      const text = await response.text();
      for (const secret of [
        MADE_UP_ADDRESS.line1,
        MADE_UP_ADDRESS.postalCode,
        MADE_UP_ADDRESS.name,
      ])
        assert.equal(text.includes(secret), false, secret);
      return JSON.parse(text.replace(/^order /, '')).shipped as {
        parcels: Record<string, unknown>[];
      } & Record<string, unknown>;
    };
    const paid = await read();
    assert.deepEqual(paid.items, [
      {
        name: 'Test shirt',
        options: ['Size: Large'],
        quantity: 1,
        amount: 2500,
      },
    ]);
    assert.deepEqual(paid.method, { name: 'Standard', amount: 500 });
    assert.deepEqual(paid.to, { city: 'Testville', country: 'US' });
    assert.equal(paid.parcels[0].status, 'preparing');

    await bb.ask('POST', '/e2e/shipment', {
      orderId,
      carrier: 'USPS',
      trackingNumber: '9400',
      trackingUrl: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400',
    });
    const [sent] = (await read()).parcels;
    assert.equal(sent.status, 'shipped');
    assert.match(String(sent.trackingHref), /^https:\/\/tools\.usps\.com\//);
    await bb.ask('POST', '/e2e/shipment', { orderId, status: 'delivered' });
    assert.equal((await read()).parcels[0].status, 'delivered');

    const all = bb.logged.join('\n');
    for (const secret of [
      BUYER.name,
      BUYER.email,
      ...Object.values(MADE_UP_ADDRESS),
    ])
      if (secret) assert.equal(all.includes(secret), false, secret);
  } finally {
    bb.restore();
  }
});
