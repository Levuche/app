// One press on Buy makes one order, however often it's sent, and a free
// thing is claimed once: every kind of product, against the stand-in
// Buildbase's own routes and a local D1. Every id, name, email and amount
// here is made up.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { createSelling, STAND_IN_ORG } from '../../e2e/stand-in-selling.mjs';
import { siteStore } from '../../src/lib/db.ts';
import { readBuyItem } from '../../src/lib/selling/buy.ts';
import {
  newNonce,
  NONCE_FIELD,
  NONCE_MS,
} from '../../src/lib/selling/buy-nonce.ts';
import { newCallTimes } from '../../src/lib/selling/calls.ts';
import { PACKAGE_FIELD } from '../../src/lib/selling/service-buy.ts';
import { serviceText } from '../../src/lib/selling/services.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { forgetBuyReads } from './buy.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const dir = mkdtempSync(join(tmpdir(), 'levuche-one-press-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
/** Buildbase as it is, and with its next release (ORDER_METADATA on). */
const buildbases = {
  now: createSelling({ apiToken: TOKEN }),
  newer: createSelling({ apiToken: TOKEN, newer: true }),
};
type Which = keyof typeof buildbases;
const BOTH: readonly Which[] = ['now', 'newer'];
let which: Which = 'now';
const workerEnv = (): SitesEnv =>
  which === 'newer' ? { ...env, ORDER_METADATA: 'on' } : env;

const realFetch = globalThis.fetch;
/** Checkout answers so far, by status and code, busy ones included. */
let answers: string[] = [];
/** Buildbase makes the order, and its answer never reaches us. */
let lost = false;
/** Buildbase can't say how an order stands. */
let unread = false;
/** Keys whose first request is still running, as Buildbase keeps them. */
const running = new Set<string>();

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUYER_EMAILS: 'on',
    BUILDBASE_API_TOKEN: TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'localhost',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(new Headers(init?.headers));
    const checkout = url.pathname.endsWith('/checkout');
    const key = checkout ? headers['idempotency-key'] : undefined;
    if (key && running.has(key)) {
      answers.push('409 IDEMPOTENCY_IN_PROGRESS');
      return Response.json(
        { error: true, code: 'IDEMPOTENCY_IN_PROGRESS' },
        { status: 409 }
      );
    }
    const answer = await buildbases[which].route(
      init?.method ?? 'GET',
      url.pathname,
      {
        headers,
        query: url.searchParams,
        body: async () => JSON.parse(String(init?.body ?? '{}')),
      }
    );
    if (checkout) {
      if (key) running.add(key);
      // Slow, as a payment page is made: a second press comes meanwhile.
      await new Promise((done) => setTimeout(done, 60));
      if (key) running.delete(key);
      answers.push(`${answer?.status} ${answer?.body?.code ?? ''}`.trim());
      if (lost) throw new DOMException('timed out', 'TimeoutError');
    }
    if (unread && url.pathname.includes('/orders/'))
      return Response.json({}, { status: 503 });
    return Response.json(answer?.body ?? {}, {
      status: answer?.status ?? 404,
      headers: answer?.headers,
    });
  }) as typeof fetch;
});

beforeEach(() => {
  which = 'now';
  answers = [];
  lost = false;
  unread = false;
  forgetBuyReads();
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const renderer = {
  buy: ({ view }: { view: unknown }) => JSON.stringify(view),
  missing: ({ why }: { why: string }) => JSON.stringify({ missing: why }),
} as unknown as Renderer;

const TIP = { minimum: 300, suggested: 500, maximum: 5000 };
const KINDS = {
  download: {
    block: 'featured-pack',
    item: { typeKey: 'download', amount: 1200 },
  },
  tip: {
    block: 'tip-jar',
    item: { typeKey: 'tip', content: 'message', pwyw: TIP },
  },
  call: {
    block: 'booking-card',
    item: {
      typeKey: 'call',
      content: 'link',
      amount: 2500,
      booking: {
        ...newCallTimes('Europe/London'),
        weekly: Object.fromEntries(
          ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
            day,
            [{ from: '09:00', to: '17:00' }],
          ])
        ),
      },
    },
  },
  service: {
    block: 'service-card',
    item: {
      typeKey: 'service',
      content: 'manual',
      service: { days: 7, tiers: [{ amount: 4000 }] },
    },
  },
  free: {
    block: 'lead-magnet',
    item: { typeKey: 'free-download', amount: 0 },
  },
} as const;
type Kind = keyof typeof KINDS;
const KIND_NAMES = Object.keys(KINDS) as Kind[];

/** A live page that sells one thing. */
async function sellingSite(kind: Kind, more: Record<string, unknown> = {}) {
  const handle = `one-${kind}-${crypto.randomUUID().slice(0, 8)}`;
  const workspaceId = `ws-${handle}`;
  const { block, item: given } = KINDS[kind];
  const ask = async (path: string, body: unknown) =>
    (await buildbases[which].route('POST', path, { body: async () => body }))!
      .body;
  await ask('/e2e/seller', { workspaceId, state: 'ready' });
  const { id: itemId, item } = await ask('/e2e/item', {
    workspaceId,
    title: 'A made-up thing',
    ...given,
    ...more,
  });
  const [variant] = item.variants;
  const [price] = variant.prices;
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    {
      type: block,
      props: {
        title: 'A made-up thing',
        sell: { itemId, variantId: variant.id, priceId: price.id },
      },
    },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = ?2`
  )
    .bind(site.id, block)
    .first<{ id: string }>();
  assert.ok(row);
  const { service } = readBuyItem(item, variant.id)!.live;
  const pressId = crypto.randomUUID();
  const tip = kind === 'tip';
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode, minimum, suggested, maximum,
       minutes, service)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'usd', ?8, ?9, 't1', 'user-1',
        ?10, ?11, ?12, ?13, ?14, ?15)`
    ).bind(
      pressId,
      site.id,
      row.id,
      itemId,
      variant.id,
      price.id,
      tip ? TIP.minimum : (price.amount ?? 0),
      given.typeKey,
      'a'.repeat(64),
      tip ? 'pwyw' : 'fixed',
      ...(tip ? [TIP.minimum, TIP.suggested, TIP.maximum] : [null, null, null]),
      kind === 'call' ? 30 : null,
      service ? serviceText(service) : null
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
  const publish = () =>
    store.publish(site.id, 'user-1', null, undefined, [pressId]);
  assert.ok(await publish());
  /** What Buildbase was asked for here, replays not counted. */
  const calls = async (kind: string) =>
    (
      (await buildbases[which].route('GET', '/e2e/calls', {}))!.body as {
        kind: string;
        workspaceId: string | null;
        status: number;
        orderId: string | null;
        asked: Record<string, unknown>;
      }[]
    ).filter(
      (one) =>
        one.kind === kind &&
        (one.workspaceId === workspaceId || one.workspaceId === null)
    );
  return {
    at: `https://${handle}.levuche.page/buy/${row.id}`,
    siteId: site.id,
    variantId: variant.id as string,
    publish,
    calls,
    orders: async () =>
      (await calls('checkout')).filter((one) => one.orderId !== null),
  };
}
type Site = Awaited<ReturnType<typeof sellingSite>>;

const WIFI = { ip: '203.0.113.9', country: 'US' };
const MOBILE = { ip: '2001:db8::7', country: 'CA' };

const visit = (url: string, init: RequestInit = {}, from = WIFI) => {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country: from.country } });
  return serve(request, workerEnv(), renderer);
};

interface View {
  state: string;
  news?: boolean;
  nonce?: string;
  retry?: string;
  values?: Record<string, unknown>;
  invalid?: unknown;
  service?: { choices?: { options: { soldOut?: boolean }[] } };
  call?: {
    pick?: { taken?: boolean; slots: { start: string }[] };
    booking?: { start: string };
  };
}
const look = async (url: string, init?: RequestInit) =>
  (await (await visit(url, init)).json()) as View;

/** The form as a buyer has it on screen, filled in. */
async function form(kind: Kind, site: Site): Promise<Record<string, string>> {
  let view = await look(site.at);
  let slot: string | undefined;
  if (kind === 'call') {
    assert.equal(view.nonce, undefined, 'no form, no mark');
    slot = view.call!.pick!.slots[0].start;
    view = await look(`${site.at}?slot=${encodeURIComponent(slot)}`);
  }
  assert.equal(view.state, 'open');
  assert.ok(view.nonce);
  return {
    name: 'Ana',
    email: 'ana@example.com',
    [NONCE_FIELD]: view.nonce,
    ...(slot ? { slot } : {}),
    ...(kind === 'tip' ? { amount: '5', 'q.message': 'Thank you!' } : {}),
    ...(kind === 'service' ? { [PACKAGE_FIELD]: site.variantId } : {}),
  };
}

const press = (at: string, fields: Record<string, string>, from = WIFI) =>
  visit(
    at,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(at).origin,
        'CF-Connecting-IP': from.ip,
      },
      body: new URLSearchParams(fields).toString(),
    },
    from
  );

/** Every press went on to the same page, and there is one order. */
async function oneOrder(site: Site, presses: Response[], said: string) {
  assert.deepEqual(
    presses.map((one) => one.status),
    presses.map(() => 303),
    said
  );
  assert.equal(
    new Set(presses.map((one) => one.headers.get('Location'))).size,
    1,
    said
  );
  assert.equal((await site.orders()).length, 1, said);
  assert.ok(!answers.some((one) => one.startsWith('422')), said);
}

test('pressed again, or three times at once: one order and one page to pay on', async () => {
  for (which of BOTH)
    for (const kind of KIND_NAMES) {
      const site = await sellingSite(kind);
      const fields = await form(kind, site);
      const at_once = await Promise.all([
        press(site.at, fields),
        press(site.at, fields),
        press(site.at, fields),
      ]);
      const later = await press(site.at, fields);
      await oneOrder(site, [...at_once, later], `${which} ${kind}`);
    }
});

test('each form has a mark of its own, on a page nobody keeps', async () => {
  const site = await sellingSite('download');
  const first = await visit(site.at);
  assert.equal(first.headers.get('Cache-Control'), 'no-store');
  assert.equal(first.headers.get('ETag'), null);
  const one = ((await first.json()) as View).nonce!;
  assert.notEqual((await look(site.at)).nonce, one);
  // Two buyers who type the same words still make two orders.
  const words = { name: 'Ana', email: 'ana@example.com' };
  await press(site.at, { ...words, nonce: one });
  await press(site.at, { ...words, nonce: (await look(site.at)).nonce! });
  assert.equal((await site.orders()).length, 2);
  // It's never in an address or a log, and a page that sells nothing has none.
  assert.equal(
    (await look(site.at.replace(/buy\/.*/, 'buy/nope'))).nonce,
    undefined
  );
});

test('from Wi-Fi to mobile between two presses: one order, once Buildbase can tell', async () => {
  for (const kind of ['download', 'tip'] as const) {
    which = 'newer';
    const site = await sellingSite(kind);
    const fields = await form(kind, site);
    await oneOrder(
      site,
      [await press(site.at, fields), await press(site.at, fields, MOBILE)],
      kind
    );
    const [{ asked }] = await site.orders();
    assert.deepEqual([...(asked.mayDiffer as string[])].sort(), [
      'buyerCountry',
      'buyerIp',
      'buyerIpCountry',
      'cancelUrl',
      'humanChecked',
      'mailFrom',
      'metadata',
      'referral',
    ]);
    // Until then the second network is a checkout of its own, as before,
    // and never a refusal.
    which = 'now';
    answers = [];
    const today = await sellingSite(kind);
    const same = await form(kind, today);
    for (const from of [WIFI, MOBILE])
      assert.equal((await press(today.at, same, from)).status, 303);
    assert.deepEqual(answers, ['200', '200']);
    const [before] = await today.orders();
    assert.equal('mayDiffer' in before.asked, false);
  }
});

test('the page is published again between two presses: one order', async () => {
  for (which of BOTH) {
    const site = await sellingSite('download');
    const fields = await form('download', site);
    const first = await press(site.at, fields);
    assert.ok(await site.publish());
    await oneOrder(site, [first, await press(site.at, fields)], which);
  }
});

test('anything put right or changed is a new checkout, never "try again"', async () => {
  const changes: [Kind, Record<string, string>][] = [
    ['download', { name: 'Anna' }],
    ['download', { email: 'anna@example.com' }],
    ['download', { newsConsent: 'yes' }],
    ['tip', { amount: '7' }],
    ['tip', { 'q.message': 'Thank you so much!' }],
    ['service', { 'q.extra': 'In blue, please' }],
  ];
  for (which of BOTH)
    for (const [kind, change] of changes) {
      const said = `${which} ${kind} ${Object.keys(change)[0]}`;
      const site = await sellingSite(kind);
      const fields = await form(kind, site);
      const first = await press(site.at, fields);
      const second = await press(site.at, { ...fields, ...change });
      assert.deepEqual([first.status, second.status], [303, 303], said);
      assert.notEqual(
        first.headers.get('Location'),
        second.headers.get('Location'),
        said
      );
      assert.equal((await site.orders()).length, 2, said);
      // Back to the first words: the first checkout again.
      const third = await press(site.at, fields);
      assert.equal(
        third.headers.get('Location'),
        first.headers.get('Location'),
        said
      );
    }
  assert.ok(answers.every((one) => one === '200'));
});

test('a changed message reaches the creator with the order it was sent for', async () => {
  const site = await sellingSite('tip');
  const fields = await form('tip', site);
  await press(site.at, fields);
  await press(site.at, fields);
  await press(site.at, { ...fields, 'q.message': 'New words' });
  const { results } = await env.DB.prepare(
    'SELECT order_id AS id, message FROM tip_messages WHERE site_id = ?1'
  )
    .bind(site.siteId)
    .all<{ id: string; message: string }>();
  const [first, second] = await site.orders();
  assert.deepEqual(
    new Map(results.map((one) => [one.id, one.message])),
    new Map([
      [first.orderId!, 'Thank you!'],
      [second.orderId!, 'New words'],
    ])
  );
});

test('another time of a call is another booking', async () => {
  const site = await sellingSite('call');
  const fields = await form('call', site);
  const first = await press(site.at, fields);
  const { slots } = (await look(site.at)).call!.pick!;
  const second = await press(site.at, { ...fields, slot: slots[3].start });
  assert.equal(second.status, 303);
  assert.notEqual(
    second.headers.get('Location'),
    first.headers.get('Location')
  );
  assert.deepEqual(
    (await site.orders()).map((one) => one.asked.slotStart),
    [fields.slot, slots[3].start]
  );
});

test('a form older than 25 minutes sells once more, once', async () => {
  const site = await sellingSite('download');
  const fields = {
    name: 'Ana',
    email: 'ana@example.com',
    [NONCE_FIELD]: await newNonce(TOKEN, Date.now() - NONCE_MS - 60_000),
  };
  await oneOrder(
    site,
    await Promise.all([press(site.at, fields), press(site.at, fields)]),
    'old form'
  );
  // Drawn again, it has a mark from now.
  const again = (await (
    await press(site.at, { ...fields, email: 'nope' })
  ).json()) as View;
  assert.ok(again.nonce);
  assert.notEqual(again.nonce, fields.nonce);
});

/** The cookies an answer set, as the browser sends them back. */
const cookiesOf = (answer: Response) =>
  answer.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');

test('after a time-out, Try again and a press: still one order', async () => {
  for (const kind of KIND_NAMES) {
    const site = await sellingSite(kind);
    const at = `${site.at}?tz=Asia%2FTokyo`;
    const fields = await form(kind, site);
    lost = true;
    const slow = await press(at, fields);
    lost = false;
    assert.equal(slow.status, 503, kind);
    const Cookie = cookiesOf(slow);
    const { state, retry } = (await slow.json()) as View;
    assert.equal(state, 'busy', kind);
    const back = new URL(retry!, at).href;
    const view = await look(back, { headers: { Cookie } });
    assert.equal(view.state, 'open', kind);
    assert.equal(view.nonce, fields.nonce, kind);
    assert.equal(view.values?.email, fields.email, kind);
    assert.equal(view.call?.booking?.start, fields.slot, kind);
    await oneOrder(
      site,
      [await press(kind === 'call' ? at : site.at, fields)],
      kind
    );
  }
});

test('back from the payment page, the same words lead to the same one', async () => {
  const site = await sellingSite('download');
  const fields = await form('download', site);
  const paying = await press(site.at, fields);
  const view = await look(`${site.at}?back=1`, {
    headers: { Cookie: cookiesOf(paying) },
  });
  assert.equal(view.nonce, fields.nonce);
  await oneOrder(site, [paying, await press(site.at, fields)], 'back');
  // A plain visit is a new form, even in the same browser.
  const plain = await look(site.at, {
    headers: { Cookie: cookiesOf(paying) },
  });
  assert.notEqual(plain.nonce, fields.nonce);
  // One left for longer than 25 minutes comes back with a new mark.
  const old = await newNonce(TOKEN, Date.now() - NONCE_MS);
  const late = await press(site.at, { ...fields, nonce: old });
  const returned = await look(`${site.at}?back=1`, {
    headers: { Cookie: cookiesOf(late) },
  });
  assert.notEqual(returned.nonce, old);
});

/** Pays an order on Stripe's page, whatever the buyer does after. */
const pay = (orderId: string) =>
  assert.ok(buildbases[which].finishCheckout(orderId, true));

test('once an order is paid, the same form buys once more, and only once', async () => {
  for (which of BOTH)
    for (const kind of ['tip', 'download', 'service'] as const) {
      const said = `${which} ${kind}`;
      const site = await sellingSite(kind);
      const fields = await form(kind, site);
      const paying = await press(site.at, fields);
      const [first] = await site.orders();
      pay(first.orderId!);
      // Back from Stripe's page, never by the thanks page.
      const view = await look(`${site.at}?back=1`, {
        headers: { Cookie: cookiesOf(paying) },
      });
      const again = { ...fields, nonce: view.nonce! };
      const next = await Promise.all([
        press(site.at, again),
        press(site.at, again),
      ]);
      next.push(await press(site.at, again));
      assert.deepEqual(
        next.map((one) => one.status),
        [303, 303, 303],
        said
      );
      const pages = new Set(next.map((one) => one.headers.get('Location')));
      assert.equal(pages.size, 1, said);
      assert.ok(!pages.has(paying.headers.get('Location')), said);
      const orders = await site.orders();
      assert.equal(orders.length, 2, said);
      // And a third time, once that one is paid too.
      pay(orders[1].orderId!);
      const third = await press(site.at, again);
      assert.equal(third.status, 303, said);
      assert.equal((await site.orders()).length, 3, said);
      assert.ok(!answers.some((one) => one.startsWith('422')), said);
    }
});

test('when Buildbase can’t say whether it’s paid, no second order starts', async () => {
  const site = await sellingSite('tip');
  const fields = await form('tip', site);
  const first = await press(site.at, fields);
  pay((await site.orders())[0].orderId!);
  unread = true;
  await oneOrder(site, [first, await press(site.at, fields)], 'unread');
});

test('the last one, once paid, is sold out for a second purchase', async () => {
  const site = await sellingSite('download', { stock: 1 });
  const fields = await form('download', site);
  await press(site.at, fields);
  pay((await site.orders())[0].orderId!);
  const again = await press(site.at, fields);
  assert.equal(((await again.json()) as View).state, 'sold-out');
  assert.equal((await site.orders()).length, 1);
});

/** The orders this page's buyers said yes to emails for. */
const yeses = async (site: Site) =>
  (
    await env.DB.prepare(
      `SELECT order_id AS id FROM buyer_consents
       WHERE site_id = ?1 AND kind = 'seller-news'`
    )
      .bind(site.siteId)
      .all<{ id: string }>()
  ).results.map((one) => one.id);

test('back from the payment page, the last one is still there to press for', async () => {
  const tiers = [{ amount: 4000, stock: 1 }, { amount: 6000 }];
  for (const [kind, stock] of [
    ['download', { stock: 1 }],
    ['service', { service: { days: 7, tiers: tiers.slice(0, 1) } }],
    ['service', { service: { days: 7, tiers } }],
  ] as [Kind, Record<string, unknown>][]) {
    const site = await sellingSite(kind, stock);
    const fields = await form(kind, site);
    const first = await press(site.at, fields);
    const view = await look(`${site.at}?back=1`, {
      headers: { Cookie: cookiesOf(first) },
    });
    assert.equal(view.state, 'open', kind);
    assert.equal(view.nonce, fields.nonce, kind);
    assert.ok(!view.service?.choices?.options[0].soldOut, kind);
    await oneOrder(site, [first, await press(site.at, fields)], kind);
    // Anybody else, and the same buyer on a new visit, sees it gone.
    const fresh = await look(site.at, {
      headers: { Cookie: cookiesOf(first) },
    });
    if (fresh.state === 'open')
      assert.equal(fresh.service!.choices!.options[0].soldOut, true);
    else assert.equal(fresh.state, 'sold-out');
  }
});

test('back with the box for emails ticked: still ticked, and the last one still theirs', async () => {
  for (which of BOTH) {
    const site = await sellingSite('download', { stock: 1 });
    const fields = { ...(await form('download', site)), newsConsent: 'yes' };
    const first = await press(site.at, fields);
    const view = await look(`${site.at}?back=1`, {
      headers: { Cookie: cookiesOf(first) },
    });
    assert.equal(view.news, true, which);
    assert.equal(view.values?.news, true, which);
    await oneOrder(site, [first, await press(site.at, fields)], which);
    const [order] = await site.orders();
    assert.deepEqual(await yeses(site), [order.orderId], which);
  }
});

test('back with the box for a reminder ticked: still ticked, and still one order', async () => {
  for (which of BOTH) {
    const site = await sellingSite('download', { stock: 1 });
    const fields = { ...(await form('download', site)), remindMe: 'yes' };
    const first = await press(site.at, fields);
    const view = await look(`${site.at}?back=1`, {
      headers: { Cookie: cookiesOf(first) },
    });
    assert.equal(view.values?.remind, true, which);
    await oneOrder(site, [first, await press(site.at, fields)], which);
  }
});

test('the box left as it is now decides: a yes taken back is never kept', async () => {
  for (which of BOTH) {
    const site = await sellingSite('download');
    const fields = await form('download', site);
    await press(site.at, { ...fields, newsConsent: 'yes' });
    await press(site.at, fields);
    const [ticked, empty] = await site.orders();
    assert.notEqual(ticked.orderId, empty.orderId);
    assert.deepEqual(await yeses(site), [ticked.orderId], which);
  }
  // Drawn again for a mistake, the box is as they left it; a new visit's
  // is empty.
  const site = await sellingSite('download');
  const fields = await form('download', site);
  const typo = { ...fields, email: 'nope', newsConsent: 'yes' };
  const drawn = (await (await press(site.at, typo)).json()) as View;
  assert.equal(drawn.values?.news, true);
  assert.equal((await look(site.at)).values, undefined);
});

test('the last one is still the buyer’s when they press again', async () => {
  for (const [kind, stock] of [
    ['download', { stock: 1 }],
    ['service', { service: { days: 7, tiers: [{ amount: 4000, stock: 1 }] } }],
  ] as [Kind, Record<string, unknown>][]) {
    const site = await sellingSite(kind, stock);
    const fields = await form(kind, site);
    const first = await press(site.at, fields);
    await oneOrder(site, [first, await press(site.at, fields)], kind);
    // Somebody else finds it gone.
    const other = await press(site.at, { ...fields, email: 'bo@example.com' });
    assert.notEqual(other.status, 303, kind);
    assert.equal(((await other.json()) as View).state, 'sold-out', kind);
    assert.equal((await site.orders()).length, 1, kind);
  }
});

test('a press Buildbase is still working on is asked for again, then says busy', async () => {
  const site = await sellingSite('download');
  const fields = await form('download', site);
  const standIn = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input).endsWith('/checkout')) return standIn(input, init);
    asked += 1;
    return Response.json({ code: 'IDEMPOTENCY_IN_PROGRESS' }, { status: 409 });
  }) as typeof fetch;
  try {
    const answer = await press(site.at, fields);
    assert.equal(answer.status, 503);
    assert.equal(asked, 6);
    const { state, retry } = (await answer.json()) as View;
    assert.equal(state, 'busy');
    const back = await look(new URL(retry!, site.at).href, {
      headers: { Cookie: cookiesOf(answer) },
    });
    assert.equal(back.nonce, fields.nonce);
  } finally {
    globalThis.fetch = standIn;
  }
});

test('a form with no mark, or one that isn’t ours, is drawn once more as it was', async () => {
  for (const kind of KIND_NAMES) {
    const site = await sellingSite(kind);
    const fields = await form(kind, site);
    const [at, own] = fields.nonce.split('.');
    const counted: string[] = [];
    env.BUY_LIMITER = {
      limit: async ({ key }: { key: string }) => {
        counted.push(key);
        return { success: true };
      },
    };
    try {
      for (const nonce of [
        undefined,
        '',
        `${at}.${own}.${'0'.repeat(32)}`,
        await newNonce(`${STAND_IN_ORG}:the-key-before`),
      ]) {
        const { nonce: _, ...typed } = fields;
        const answer = await press(site.at, {
          ...typed,
          ...(nonce === undefined ? {} : { nonce }),
        });
        assert.equal(answer.status, 200, kind);
        const view = (await answer.json()) as View;
        assert.equal(view.state, 'open', kind);
        assert.equal(view.invalid, undefined, kind);
        assert.equal(view.values?.name, fields.name, kind);
        assert.equal(view.values?.email, fields.email, kind);
        assert.equal(view.values?.amount, fields.amount, kind);
        assert.equal(view.values?.message, fields['q.message'], kind);
        assert.equal(view.call?.booking?.start, fields.slot, kind);
        assert.ok(view.nonce && view.nonce !== nonce, kind);
        assert.equal((await site.orders()).length, 0, kind);
        assert.deepEqual(counted, [], kind);
        fields.nonce = view.nonce;
      }
      await oneOrder(site, [await press(site.at, fields)], kind);
    } finally {
      delete env.BUY_LIMITER;
    }
  }
});

test('a free thing asked for again looks like the first time and sends the receipt', async () => {
  which = 'newer';
  const site = await sellingSite('free');
  const claim = async (from = WIFI) =>
    press(site.at, await form('free', site), from);
  const first = await claim();
  // With a new form, from another network: the same status, words, headers.
  const again = await claim(MOBILE);
  assert.equal(again.status, 303);
  assert.equal(again.status, first.status);
  assert.deepEqual([...again.headers], [...first.headers]);
  assert.equal(await again.text(), await first.text());
  assert.equal((await site.orders()).length, 1);
  const sent = (await site.calls('resend-receipts')).at(-1)!;
  assert.equal(sent.asked.email, 'ana@example.com');
  assert.match(String(sent.asked.sellerId), /^[a-f0-9]{24}$/);
  assert.equal(sent.asked.withinHours, 24);

  // Too soon after another press: the same again.
  env.CLAIM_LIMITER = { limit: async () => ({ success: false }) };
  try {
    const soon = await claim();
    assert.equal(soon.status, first.status);
    assert.deepEqual([...soon.headers], [...first.headers]);
  } finally {
    delete env.CLAIM_LIMITER;
  }
  assert.equal((await site.orders()).length, 1);
});

test('until Buildbase can send a receipt again, a second claim is told so', async () => {
  const site = await sellingSite('free');
  assert.equal((await press(site.at, await form('free', site))).status, 303);
  const again = await press(site.at, await form('free', site));
  assert.equal(again.status, 409);
  assert.equal(((await again.json()) as View).state, 'claimed-already');
  assert.equal((await site.orders()).length, 1);
});
