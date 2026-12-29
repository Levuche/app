// Custom work on a live page (#348), against a local D1 with the app's real
// migrations and a stand-in renderer that answers with what it was given.
// Every price and name here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import {
  serviceText,
  type ServiceTerms,
} from '../../src/lib/selling/services.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { addSellerColumn } from '../../src/test/seller-column.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-services-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

const ITEM_ID = '64b0000000000000000000a1';
const TERMS: ServiceTerms = {
  days: 7,
  tiers: [
    {
      variantId: 'small',
      priceId: 'p1',
      name: 'Small',
      amount: 4000,
      depositBps: 5000,
    },
    {
      variantId: 'large',
      priceId: 'p2',
      name: 'Large',
      amount: 9000,
      depositBps: 5000,
    },
  ],
  questions: [
    {
      key: 'brief',
      label: 'What do you need?',
      kind: 'longText',
      required: true,
    },
  ],
};

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUILDBASE_API_TOKEN: 'org1:secret',
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'checkout.stripe.com',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** What a page was drawn with, as JSON. */
const renderer = {
  page: ({ sales }: { sales?: unknown }) => JSON.stringify({ sales }),
  buy: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => JSON.stringify({ missing: why }),
} as unknown as Renderer;

/** A live page with a Service on sale at `terms`. */
async function serviceSite(handle: string, terms = TERMS) {
  const store = siteStore(env.DB, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: 'service-card',
      props: {
        title: 'A made-up portrait',
        sell: { itemId: ITEM_ID, variantId: 'small', priceId: 'p1' },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'service-card'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, service)
       VALUES (?1, ?2, ?3, ?4, 'small', 'p1', 4000, 'usd', 'service',
       ?5, 't1', 'user-1', ?6)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      ITEM_ID,
      'a'.repeat(64),
      serviceText(terms)
    ),
    env.DB.prepare(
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
  return { site, blockId: row.id };
}

const drawn = async (response: Response) =>
  JSON.parse(await response.text()) as Record<string, unknown>;

test('the live page draws a service as its press confirmed it', async () => {
  const { blockId } = await serviceSite('service-live');
  const page = await drawn(
    await serve(
      new Request('https://service-live.levuche.page/'),
      env,
      renderer
    )
  );
  assert.deepEqual((page.sales as Record<string, unknown>)[blockId], {
    amount: 4000,
    currency: 'usd',
    buyHref: `/buy/${blockId}`,
    service: TERMS,
  });
});

/** Buildbase as the buy page asks it: what it answers, and every call. */
function standIn(terms = TERMS) {
  const calls: { path: string; body: Record<string, unknown> | null }[] = [];
  const now = {
    days: TERMS.days,
    stock: { small: 3, large: 3 } as Record<string, number>,
    orderId: '64b0000000000000000000f1',
    status: 200,
  };
  const real = globalThis.fetch;
  const json = (status: number, value: unknown) =>
    new Response(JSON.stringify(value), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({
      path: url.pathname,
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    if (url.pathname === '/api/v1/public/token/exchange')
      return json(200, { sessionId: 's1', expiresIn: 3600 });
    if (url.pathname === `/api/v1/public/items/${ITEM_ID}`)
      return json(200, {
        _id: ITEM_ID,
        title: 'A made-up portrait',
        typeKey: 'service',
        status: 'published',
        seller: {
          subject: { type: 'workspace', id: 'ws' },
          displayName: 'Sam',
        },
        data: { delivery_days: now.days },
        variants: terms.tiers.map((tier) => ({
          id: tier.variantId,
          label: tier.name,
          prices: [
            {
              id: tier.priceId,
              currency: 'usd',
              mode: 'fixed',
              amount: tier.amount,
              ...(tier.depositBps
                ? { deposit: { percentBps: tier.depositBps } }
                : {}),
            },
          ],
          stock: { mode: 'counted', available: now.stock[tier.variantId] },
          data: {},
        })),
        questions: [
          {
            slug: 'brief',
            title: 'What do you need?',
            type: 'text',
            required: true,
          },
        ],
      });
    return now.status === 200
      ? json(200, {
          order: { _id: now.orderId },
          url: 'https://checkout.stripe.com/c/pay/cs_test_1',
          token: 'made-up-order-token',
        })
      : json(now.status, { code: 'OUT_OF_STOCK' });
  }) as typeof fetch;
  return {
    calls,
    now,
    checkouts: () => calls.filter((one) => one.path.endsWith('/checkout')),
    restore: () => {
      globalThis.fetch = real;
    },
  };
}

const visit = (address: string, init: RequestInit = {}, country = 'US') => {
  const request = new Request(address, init);
  Object.defineProperty(request, 'cf', { value: { country } });
  return serve(request, env, renderer);
};
const press = async (
  address: string,
  fields: Record<string, string>,
  country?: string
) =>
  visit(
    address,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(address).origin,
        'CF-Connecting-IP': '203.0.113.9',
      },
      body: new URLSearchParams({
        [NONCE_FIELD]: await newNonce('org1:secret'),
        ...fields,
      }).toString(),
    },
    country
  );
const BUYER = { name: 'Asha', email: 'asha@example.com' };
const consents = async (siteId: string) =>
  (
    await env.DB.prepare(
      `SELECT order_id, item_id, kind, wording_version FROM buyer_consents
       WHERE site_id = ?1`
    )
      .bind(siteId)
      .all<Record<string, unknown>>()
  ).results;
const kept = async (siteId: string) => ({
  orders: (
    await env.DB.prepare('SELECT * FROM service_orders WHERE site_id = ?1')
      .bind(siteId)
      .all<Record<string, unknown>>()
  ).results,
  answers: (
    await env.DB.prepare('SELECT * FROM order_answers WHERE site_id = ?1')
      .bind(siteId)
      .all<Record<string, unknown>>()
  ).results,
});

test('the buy page asks for a package and the answers, at the confirmed terms', async () => {
  const { blockId } = await serviceSite('service-buy');
  const bb = standIn();
  try {
    const at = `https://service-buy.levuche.page/buy/${blockId}`;
    const view = await drawn(await visit(at));
    assert.equal(view.state, 'open');
    assert.equal(view.priceLine, 'From $40');
    const service = view.service as {
      choices: { options: { name: string; price: string }[] };
      questions: unknown[];
      deliveryLine: string;
    };
    assert.deepEqual(
      service.choices.options.map((one) => [one.name, one.price]),
      [
        ['Small', '$40'],
        ['Large', '$90'],
      ]
    );
    assert.deepEqual(service.questions, TERMS.questions);
    assert.match(service.deliveryLine, /7 days/);

    // The delivery time changed since the press: not on sale, no checkout.
    bb.now.days = 9;
    assert.equal((await drawn(await visit(at))).state, 'not-on-sale');
    const late = await press(at, {
      ...BUYER,
      variant: 'small',
      'q.brief': 'A cat',
    });
    assert.equal((await drawn(late)).state, 'not-on-sale');
    assert.equal(bb.checkouts().length, 0);
  } finally {
    bb.restore();
  }
});

test('a missing answer or package draws the form again and starts nothing', async () => {
  const { site, blockId } = await serviceSite('service-again');
  const bb = standIn();
  try {
    const at = `https://service-again.levuche.page/buy/${blockId}`;
    const answer = await press(at, { ...BUYER, 'q.brief': ' ' });
    assert.equal(answer.status, 422);
    const view = await drawn(answer);
    assert.deepEqual((view.invalid as Record<string, unknown>).service, {
      variant: true,
      answers: { brief: true },
    });
    assert.equal(bb.checkouts().length, 0);
    assert.deepEqual(await kept(site.id), { orders: [], answers: [] });
  } finally {
    bb.restore();
  }
});

test('a press buys the picked package and keeps the answers by order', async () => {
  const { site, blockId } = await serviceSite('service-press');
  const bb = standIn();
  const lines: string[] = [];
  const { log, error } = console;
  console.log = console.error = (...all: unknown[]) => {
    lines.push(all.join(' '));
  };
  try {
    const at = `https://service-press.levuche.page/buy/${blockId}`;
    const sent = await press(at, {
      ...BUYER,
      variant: 'large',
      'q.brief': 'A cat, asleep',
      euConsent: 'yes',
      // Never read from the form.
      amount: '1',
      priceId: 'cheap',
    });
    assert.equal(sent.status, 303);
    assert.equal(
      sent.headers.get('Location'),
      'https://checkout.stripe.com/c/pay/cs_test_1'
    );
    const [checkout] = bb.checkouts();
    assert.equal(checkout.body?.variantId, 'large');
    assert.equal(checkout.body?.priceId, 'p2');
    // The whole price: the deposit is Buildbase's to take from it.
    assert.equal(checkout.body?.amount, 9000);
    // Buildbase refuses a field it doesn't know, so no answer goes there.
    assert.doesNotMatch(JSON.stringify(checkout.body), /asleep/);

    const { orders, answers } = await kept(site.id);
    assert.equal(orders.length, 1);
    assert.equal(orders[0].order_id, bb.now.orderId);
    assert.equal(orders[0].package, 'Large');
    assert.equal(orders[0].delivery_days, 7);
    assert.equal(orders[0].order_token, 'made-up-order-token');
    assert.deepEqual(
      answers.map((one) => [one.question, one.answer]),
      [['What do you need?', 'A cat, asleep']]
    );
    // Their yes to the card being charged the rest, with its words' version.
    assert.deepEqual(await consents(site.id), [
      {
        order_id: bb.now.orderId,
        item_id: ITEM_ID,
        kind: 'card-on-file',
        wording_version: '1',
      },
    ]);
    // Neither the buyer's name nor email is kept, and nothing is logged.
    assert.doesNotMatch(JSON.stringify({ orders, answers }), /asha/i);
    assert.doesNotMatch(lines.join('\n'), /asha|asleep|made-up-order-token/i);
  } finally {
    console.log = log;
    console.error = error;
    bb.restore();
  }
});

test('a deposit starts nothing until the buyer agrees to the later charge', async () => {
  const { site, blockId } = await serviceSite('service-card');
  const bb = standIn();
  try {
    const at = `https://service-card.levuche.page/buy/${blockId}`;
    const { card } = (await drawn(await visit(at))).service as {
      card: unknown;
    };
    assert.deepEqual(card, { later: null, sometimes: false });
    const { euConsent: _yes, ...unticked } = FORM;
    const answer = await press(at, unticked);
    assert.equal(answer.status, 422);
    const view = await drawn(answer);
    assert.deepEqual((view.invalid as Record<string, unknown>).service, {
      card: true,
    });
    // What they typed is still there to go on with.
    assert.deepEqual((view.values as Record<string, unknown>).service, {
      variant: 'large',
      answers: { brief: FORM['q.brief'] },
    });
    assert.equal(bb.checkouts().length, 0);
    assert.deepEqual(await consents(site.id), []);
  } finally {
    bb.restore();
  }
});

test('a service paid whole keeps no card and asks for no yes', async () => {
  const { site, blockId } = await serviceSite('service-whole', {
    ...TERMS,
    tiers: TERMS.tiers.map((tier) => ({ ...tier, depositBps: null })),
  });
  const bb = standIn({
    ...TERMS,
    tiers: TERMS.tiers.map((tier) => ({ ...tier, depositBps: null })),
  });
  try {
    const at = `https://service-whole.levuche.page/buy/${blockId}`;
    const service = (await drawn(await visit(at))).service as object;
    assert.equal('card' in service, false);
    const { euConsent: _yes, ...fields } = FORM;
    assert.equal((await press(at, fields)).status, 303);
    assert.deepEqual(await consents(site.id), []);
  } finally {
    bb.restore();
  }
});

test('a buyer in the UK asks for the work to start now, and the EU can’t order yet', async () => {
  // Paid whole, so the box holds nothing about a card.
  const whole = {
    ...TERMS,
    tiers: TERMS.tiers.map((tier) => ({ ...tier, depositBps: null })),
  };
  const { site, blockId } = await serviceSite('service-uk', whole);
  const bb = standIn(whole);
  bb.now.orderId = '64b0000000000000000000e3';
  try {
    const at = `https://service-uk.levuche.page/buy/${blockId}`;
    for (const [country, state, start] of [
      ['GB', 'open', true],
      ['IM', 'open', true],
      ['US', 'open', undefined],
      ['DE', 'not-sold-here', undefined],
      ['IN', 'not-sold-here', undefined],
    ] as const) {
      const view = await drawn(await visit(at, {}, country));
      assert.equal(view.state, state, country);
      if (state === 'open')
        assert.equal(
          (view.service as { start?: true }).start,
          start,
          `${country} is asked`
        );
    }
    // Without the yes, the form comes back and nothing starts.
    const { euConsent: _yes, ...unticked } = FORM;
    const refused = await press(at, unticked, 'GB');
    assert.equal(refused.status, 422);
    assert.deepEqual(
      ((await drawn(refused)).invalid as Record<string, unknown>).service,
      { card: true }
    );
    assert.equal(bb.checkouts().length, 0);
    // With it, the order starts and the yes is kept with its words' version.
    assert.equal((await press(at, FORM, 'GB')).status, 303);
    assert.deepEqual(await consents(site.id), [
      {
        order_id: bb.now.orderId,
        item_id: ITEM_ID,
        kind: 'start-now',
        wording_version: '1',
      },
    ]);
  } finally {
    bb.restore();
  }
});

test('one tick in the UK covers a deposit’s card and starting now, kept apart', async () => {
  const { site, blockId } = await serviceSite('service-uk-deposit');
  const bb = standIn();
  // An order keeps each yes once, so it can't share the other tests' order.
  bb.now.orderId = '64b0000000000000000000e4';
  try {
    const at = `https://service-uk-deposit.levuche.page/buy/${blockId}`;
    assert.equal((await press(at, FORM, 'GB')).status, 303);
    assert.deepEqual((await consents(site.id)).map((one) => one.kind).sort(), [
      'card-on-file',
      'start-now',
    ]);
  } finally {
    bb.restore();
  }
});

test('a refused checkout keeps no answers', async () => {
  const { site, blockId } = await serviceSite('service-refused');
  const bb = standIn();
  bb.now.status = 409;
  try {
    const answer = await press(
      `https://service-refused.levuche.page/buy/${blockId}`,
      { ...BUYER, variant: 'small', 'q.brief': 'A cat', euConsent: 'yes' }
    );
    assert.equal((await drawn(answer)).state, 'sold-out');
    assert.deepEqual(await kept(site.id), { orders: [], answers: [] });
  } finally {
    bb.restore();
  }
});

test('answers that can’t be kept stop the buyer before they pay', async () => {
  const { site, blockId } = await serviceSite('service-lost');
  const bb = standIn();
  // Not an id Buildbase gives, so the row is refused.
  bb.now.orderId = 'o1';
  try {
    const answer = await press(
      `https://service-lost.levuche.page/buy/${blockId}`,
      { ...BUYER, variant: 'small', 'q.brief': 'A cat', euConsent: 'yes' }
    );
    assert.equal(answer.status, 503);
    assert.equal((await drawn(answer)).state, 'busy');
    assert.deepEqual(await kept(site.id), { orders: [], answers: [] });
  } finally {
    bb.restore();
  }
});

test('a package with no spots left can’t be bought, and all of them gone is sold out', async () => {
  const { site, blockId } = await serviceSite('service-spots');
  const bb = standIn();
  bb.now.stock = { small: 0, large: 2 };
  // Asked all the same, since the last spot may be this press's own.
  bb.now.status = 409;
  try {
    const at = `https://service-spots.levuche.page/buy/${blockId}`;
    const fields = {
      ...BUYER,
      variant: 'small',
      'q.brief': 'A cat',
      euConsent: 'yes',
    };
    const answer = await press(at, fields);
    assert.equal(answer.status, 409);
    const view = await drawn(answer);
    assert.equal(view.state, 'open');
    assert.deepEqual((view.invalid as Record<string, unknown>).service, {
      variant: true,
    });
    bb.now.stock = { small: 0, large: 0 };
    assert.equal((await drawn(await visit(at))).state, 'sold-out');
    assert.equal((await drawn(await press(at, fields))).state, 'sold-out');
    assert.deepEqual(await kept(site.id), { orders: [], answers: [] });
  } finally {
    bb.restore();
  }
});

/** The form fields an answer kept in the buyer's browser, as it sends them. */
const cookiesOf = (answer: Response) =>
  answer.headers
    .getSetCookie()
    .filter((one) => !one.includes('Max-Age=0'))
    .map((one) => one.split(';')[0])
    .join('; ');

const FORM = {
  ...BUYER,
  variant: 'large',
  'q.brief': 'A cat, asleep\nOn a blue chair',
  euConsent: 'yes',
};

test('going back from the payment page keeps what the buyer typed', async () => {
  const { site, blockId } = await serviceSite('service-back');
  const bb = standIn();
  try {
    const at = `https://service-back.levuche.page/buy/${blockId}`;
    const sent = await press(at, { ...FORM, newsConsent: 'yes' });
    assert.equal(sent.status, 303);
    const back = String(bb.checkouts()[0].body?.cancelUrl);
    assert.equal(back, `${at}?back=1`);
    // No detail of the buyer's in the address, on the way out or back.
    assert.doesNotMatch(back, /asha|cat/i);

    // Only for this buy page, and out of reach of any script.
    const [cookie] = sent.headers.getSetCookie();
    assert.match(cookie, /^buy_form_0=/);
    assert.match(cookie, new RegExp(`; Path=/buy/${blockId}; `));
    for (const part of ['Max-Age=3600', 'HttpOnly', 'Secure', 'SameSite=Lax'])
      assert.ok(cookie.includes(part), part);

    const Cookie = cookiesOf(sent);
    const again = await visit(back, { headers: { Cookie } });
    assert.equal(again.status, 200);
    assert.match(again.headers.get('Cache-Control') ?? '', /no-store/);
    const view = await drawn(again);
    assert.equal(view.state, 'open');
    assert.deepEqual(view.values, {
      ...BUYER,
      news: true,
      service: {
        variant: 'large',
        answers: { brief: FORM['q.brief'] },
      },
    });
    assert.equal(
      (view.service as { choices: { selected?: string } }).choices.selected,
      'large'
    );
    assert.equal(view.invalid, undefined);
    assert.equal(view.action, `/buy/${blockId}`);

    // A visit that isn't a way back draws an empty form, as ever, and so
    // does a way back with nothing kept, or with something made up.
    for (const [address, header] of [
      [at, Cookie],
      [back, ''],
      [back, 'buy_form_0=1.nonsense'],
    ] as const) {
      const fresh = await drawn(
        await visit(address, { headers: { Cookie: header } })
      );
      assert.equal(fresh.state, 'open');
      assert.equal(fresh.values, undefined);
    }

    // Still nothing of the buyer's name or email on our side.
    assert.doesNotMatch(JSON.stringify(await kept(site.id)), /asha/i);
  } finally {
    bb.restore();
  }
});

test('a press that meets a busy Buildbase keeps the form for Try again', async () => {
  const { blockId } = await serviceSite('service-busy');
  const bb = standIn();
  try {
    const at = `https://service-busy.levuche.page/buy/${blockId}`;
    for (const fail of ['item', 'checkout'] as const) {
      const working = globalThis.fetch;
      globalThis.fetch = (async (
        input: RequestInfo | URL,
        init?: RequestInit
      ) =>
        fail === 'item' || String(input).endsWith('/checkout')
          ? new Response('{}', { status: 503 })
          : working(input, init)) as typeof fetch;
      const answer = await press(at, FORM);
      globalThis.fetch = working;
      const view = await drawn(answer);
      assert.equal(view.state, 'busy', fail);
      assert.equal(view.retry, `/buy/${blockId}?back=1`, fail);
      // Tried again too soon: the next try still brings it back.
      globalThis.fetch = (async () =>
        new Response('{}', { status: 503 })) as typeof fetch;
      const soon = await drawn(await visit(`${at}?back=1`));
      globalThis.fetch = working;
      assert.equal(soon.state, 'busy', fail);
      assert.equal(soon.retry, `/buy/${blockId}?back=1`, fail);
      const again = await drawn(
        await visit(`${at}?back=1`, { headers: { Cookie: cookiesOf(answer) } })
      );
      assert.equal(again.state, 'open', fail);
      assert.deepEqual(
        again.values,
        {
          ...BUYER,
          service: { variant: 'large', answers: { brief: FORM['q.brief'] } },
        },
        fail
      );
    }
  } finally {
    bb.restore();
  }
});

test('too many unpaid checkouts says so, and keeps the form', async () => {
  const { blockId } = await serviceSite('service-open');
  const bb = standIn();
  try {
    const at = `https://service-open.levuche.page/buy/${blockId}`;
    const working = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/checkout')
        ? Response.json(
            { code: 'TOO_MANY_OPEN_CHECKOUTS', message: 'made up' },
            { status: 429 }
          )
        : working(input, init)) as typeof fetch;
    const answer = await press(at, FORM);
    globalThis.fetch = working;
    assert.equal(answer.status, 429);
    const view = await drawn(answer);
    assert.equal(view.state, 'payments-open');
    assert.equal(view.retry, `/buy/${blockId}?back=1`);
    const again = await drawn(
      await visit(`${at}?back=1`, { headers: { Cookie: cookiesOf(answer) } })
    );
    assert.equal(again.state, 'open');
    assert.deepEqual(again.values, {
      ...BUYER,
      service: { variant: 'large', answers: { brief: FORM['q.brief'] } },
    });
  } finally {
    bb.restore();
  }
});

test('a page only visited keeps nothing in the browser', async () => {
  const { blockId } = await serviceSite('service-visit');
  const bb = standIn();
  try {
    const answer = await visit(
      `https://service-visit.levuche.page/buy/${blockId}`
    );
    assert.deepEqual(answer.headers.getSetCookie(), []);
  } finally {
    bb.restore();
  }
});

// Last in this file: from here on the rows have a place for their seller.
test('an order names the seller Buildbase answered, and the page keeps it', async () => {
  const {
    site: { id: siteId },
    blockId,
  } = await serviceSite('service-seller');
  await addSellerColumn(env.DB);
  const bb = standIn();
  const working = globalThis.fetch;
  let seller: unknown = { id: 'seller-made-up' };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const answer = await working(input, init);
    if (!String(input).endsWith('/checkout')) return answer;
    const body = (await answer.json()) as { order: object };
    return Response.json({ ...body, order: { ...body.order, seller } });
  }) as typeof fetch;
  try {
    const at = `https://service-seller.levuche.page/buy/${blockId}`;
    // Nobody knows who sells: the buyer isn't sent on to pay.
    seller = null;
    bb.now.orderId = '64b0000000000000000000e1';
    assert.equal((await drawn(await press(at, FORM))).state, 'busy');
    assert.deepEqual(await kept(siteId), { orders: [], answers: [] });

    seller = { id: 'seller-made-up' };
    bb.now.orderId = '64b0000000000000000000e2';
    assert.equal((await press(at, FORM)).status, 303);
    const { orders, answers } = await kept(siteId);
    assert.deepEqual(
      [...orders, ...answers].map((row) => row.seller_id),
      ['seller-made-up', 'seller-made-up']
    );
    // So does their yes to the later charge.
    const { results: yeses } = await env.DB.prepare(
      'SELECT kind, seller_id FROM buyer_consents WHERE site_id = ?1'
    )
      .bind(siteId)
      .all();
    assert.equal(yeses.length, 1);
    assert.equal(yeses[0].seller_id, 'seller-made-up');
    const page = await siteStore(env.DB, {
      workspaceId: 'ws-service-seller',
    }).get(siteId);
    assert.equal(page?.sellerRef, 'seller-made-up');
  } finally {
    bb.restore();
  }
});
