// Booking a call on /buy (#370): the free times as links, the zone, the
// press that books only a time still free, and free calls. Read against the
// stand-in Buildbase's own routes (e2e/stand-in-selling.mjs), so holds and
// refusals are the ones the browser tests see. Every id, name, email and
// amount here is made up.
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
import { newCallTimes } from '../../src/lib/selling/calls.ts';
import type { CallNote } from '../../src/lib/selling/booking.ts';
import type { OrderView } from '../../src/lib/selling/order.ts';
import type { CallView } from '../../src/lib/selling/times.ts';
import { newNonce, NONCE_FIELD } from '../../src/lib/selling/buy-nonce.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { forgetBuyReads } from './buy.ts';
import type { OrderChange } from './order.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const API_TOKEN = `${STAND_IN_ORG}:e2e-not-a-key`;
const DAY = 86_400_000;
const dir = mkdtempSync(join(tmpdir(), 'levuche-calls-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;
let selling: ReturnType<typeof createSelling>;
/** Every path asked of Buildbase, in order. */
let asked: string[] = [];
/** Paths that answer 500 for now. */
let broken: RegExp | null = null;
const realFetch = globalThis.fetch;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILD_ID: 'test',
    SELLING: 'on',
    BUILDBASE_API_TOKEN: API_TOKEN,
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'localhost',
    BUY_ITEM_CACHE_SECONDS: '0',
  };
  await env.DB.prepare(
    `UPDATE ops_flags SET value = 1 WHERE name = 'selling'`
  ).run();
  selling = createSelling({ apiToken: API_TOKEN });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push(url.pathname);
    if (broken?.test(url.pathname)) return new Response('{}', { status: 500 });
    const answer = await selling.route(init?.method ?? 'GET', url.pathname, {
      headers: Object.fromEntries(new Headers(init?.headers)),
      query: url.searchParams,
      body: async () => JSON.parse(String(init?.body ?? '{}')),
    });
    return new Response(JSON.stringify(answer?.body ?? {}), {
      status: answer?.status ?? 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
});

beforeEach(() => {
  asked = [];
  broken = null;
  forgetBuyReads();
});

after(async () => {
  globalThis.fetch = realFetch;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const renderer = {
  buy: ({ site, view }) => `buy ${site.handle} ${JSON.stringify(view)}`,
  order: (drawn) => `order ${JSON.stringify(drawn)}`,
  missing: ({ why }) => `missing ${why}`,
} as Partial<Renderer> as Renderer;

/** Every day 9 to 5 in London, so a test never meets a weekend. */
const HOURS = {
  ...newCallTimes('Europe/London'),
  weekly: Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day) => [
      day,
      [{ from: '09:00', to: '17:00' }],
    ])
  ),
};

/** A live page whose Booking section sells a call. */
async function callSite(
  handle: string,
  given: { amount?: number; booking?: Record<string, unknown> } = {}
) {
  const workspaceId = `ws-${handle}`;
  const amount = given.amount ?? 2500;
  const ask = async (path: string, body: unknown) =>
    (await selling.route('POST', path, { body: async () => body }))!.body;
  await ask('/e2e/seller', { workspaceId, state: 'ready' });
  const { id: itemId, item } = await ask('/e2e/item', {
    workspaceId,
    title: 'A made-up call',
    typeKey: 'call',
    content: 'link',
    amount,
    booking: { ...HOURS, ...given.booking },
  });
  const [variant] = item.variants;
  const sell = {
    itemId,
    variantId: variant.id,
    priceId: variant.prices[0].id,
  };
  const store = siteStore(env.DB, { workspaceId });
  const site = await store.create(handle, [
    ...starterBlocks(handle),
    { type: 'booking-card', props: { title: 'Book me', sell } },
  ]);
  assert.ok(site);
  const row = await env.DB.prepare(
    `SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
     WHERE p.site_id = ?1 AND b.type = 'booking-card'`
  )
    .bind(site.id)
    .first<{ id: string }>();
  assert.ok(row);
  const confirmation = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, minutes)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'usd', 'call', ?8, 't1',
       'user-1', 30)`
    ).bind(
      confirmation,
      site.id,
      row.id,
      itemId,
      sell.variantId,
      sell.priceId,
      amount,
      'a'.repeat(64)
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
  const checkouts = async () =>
    (
      (await selling.route('GET', '/e2e/calls', {
        query: new URLSearchParams({ workspaceId }),
      }))!.body as {
        kind: string;
        asked: Record<string, unknown>;
        status: number;
        code: string | null;
        orderId: string;
      }[]
    ).filter((one) => one.kind === 'checkout');
  return {
    at: `https://${handle}.levuche.page/buy/${row.id}`,
    itemId: itemId as string,
    change: (more: Record<string, unknown>) =>
      ask('/e2e/item', { id: itemId, ...more }),
    take: (slotStart: string) =>
      ask('/e2e/take-slot', { id: itemId, slotStart }),
    checkouts,
    /** Those that made a booking: a time that's gone is refused. */
    started: async () => (await checkouts()).filter((one) => one.orderId),
  };
}

function visit(
  url: string,
  init: RequestInit = {},
  timezone?: string,
  country = 'US'
) {
  const request = new Request(url, init);
  Object.defineProperty(request, 'cf', { value: { country, timezone } });
  return request;
}

interface View {
  state: string;
  call?: CallView;
  priceLine?: string;
  claim?: unknown;
  values?: { name?: string; email?: string };
  invalid?: { email?: boolean; places?: boolean };
}

async function viewOf(answer: Response | Promise<Response>) {
  const response = await answer;
  const text = await response.text();
  assert.match(text, /^buy /, `${response.status} ${text}`);
  return {
    status: response.status,
    ...(JSON.parse(text.replace(/^buy \S+ /, '')) as View),
  };
}

const open = (
  at: string,
  query: Record<string, string> = {},
  timezone?: string
) =>
  viewOf(
    serve(
      visit(`${at}?${new URLSearchParams(query)}`, {}, timezone),
      env,
      renderer
    )
  );

const press = async (
  at: string,
  fields: Record<string, string>,
  query: Record<string, string> = {},
  workerEnv: SitesEnv = env
) =>
  serve(
    visit(`${at}?${new URLSearchParams(query)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Origin: new URL(at).origin,
        'CF-Connecting-IP': '203.0.113.9',
      },
      body: new URLSearchParams({
        [NONCE_FIELD]: await newNonce(API_TOKEN),
        name: 'Ana',
        email: 'ana@example.com',
        ...fields,
      }).toString(),
    }),
    workerEnv,
    renderer
  );

test('the page opens on the free times, in the buyer’s zone, never kept', async () => {
  const { at } = await callSite('calltimes');
  const response = await serve(visit(at, {}, 'Asia/Kolkata'), env, renderer);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.equal(response.headers.get('Referrer-Policy'), 'same-origin');
  const view = await viewOf(response);
  assert.equal(view.state, 'open');
  assert.equal(view.priceLine, '$25');
  const { call } = view;
  assert.ok(call?.pick);
  assert.equal(call.booking, undefined);
  assert.equal(call.zone, 'Asia/Kolkata');
  assert.equal(call.creatorZone, 'Europe/London');
  assert.equal(call.minutes, 30);
  assert.ok(call.pick.slots.length > 100, 'two weeks of times');
  assert.ok(call.pick.later);
  assert.equal(call.pick.earlier, undefined);
  assert.equal(call.pick.taken, undefined);

  // A zone chosen wins; one that isn't falls back; with none, the creator's.
  assert.equal(
    (await open(at, { tz: 'America/New_York' }, 'Asia/Kolkata')).call?.zone,
    'America/New_York'
  );
  assert.equal(
    (await open(at, { tz: 'Mars/Base' }, 'Asia/Kolkata')).call?.zone,
    'Asia/Kolkata'
  );
  assert.equal((await open(at)).call?.zone, 'Europe/London');
});

test('later dates, and dates that aren’t, stay on real pages of times', async () => {
  const { at } = await callSite('calldates');
  const first = (await open(at)).call!.pick!;
  const second = (await open(at, { from: first.later! })).call!.pick!;
  assert.equal(second.from, first.later);
  assert.equal(second.earlier, first.from);
  assert.ok(second.slots[0].start > first.slots.at(-1)!.start);
  for (const from of ['1999-01-01', 'never', '2027-02-31'])
    assert.equal((await open(at, { from })).call!.pick!.from, first.from);
  // Past the last day booked: the last page, never an error.
  const last = (await open(at, { from: '2999-01-01' })).call!.pick!;
  assert.equal(last.later, undefined);
});

test('a picked time brings the form; one that’s gone brings the times back', async () => {
  const { at, take } = await callSite('callpick');
  const { slots } = (await open(at)).call!.pick!;
  const [slot, other] = slots;
  const picked = (await open(at, { slot: slot.start, tz: 'Asia/Kolkata' }))
    .call!;
  assert.equal(picked.pick, undefined);
  assert.equal(picked.booking?.start, slot.start);
  assert.equal(picked.booking?.end, slot.end);
  assert.match(
    picked.booking!.changeHref,
    /^\/buy\/[\w-]+\?tz=Asia%2FKolkata&day=\d{4}-\d\d-\d\d$/
  );
  assert.equal(picked.places, undefined);

  await take(slot.start);
  const gone = (await open(at, { slot: slot.start })).call!;
  assert.equal(gone.booking, undefined);
  assert.equal(gone.pick?.taken, true);
  assert.ok(gone.pick?.day, 'its day stays open');
  assert.ok(!gone.pick?.slots.some((one) => one.start === slot.start));
  assert.ok(gone.pick?.slots.some((one) => one.start === other.start));

  // In the past, off the hours, or not a time at all.
  for (const wrong of [
    '2020-01-06T09:00:00.000Z',
    new Date(Date.parse(other.start) + 60_000).toISOString(),
    '2999-01-01T09:00:00.000Z',
    'soon',
  ]) {
    const view = await open(at, { slot: wrong });
    assert.equal(view.status, 200);
    assert.equal(view.call?.pick?.taken, true, wrong);
  }
});

test('the press holds the picked time and goes on to pay, in the same zone', async () => {
  const { at, checkouts, started } = await callSite('callpay');
  const [slot] = (await open(at)).call!.pick!.slots;
  const response = await press(
    at,
    { slot: slot.start, amount: '1', quantity: '1' },
    { tz: 'Asia/Kolkata' }
  );
  assert.equal(response.status, 303);
  assert.match(
    response.headers.get('Location') ?? '',
    /^http:\/\/localhost:3101\/item-checkout/
  );
  const [sent] = await checkouts();
  assert.equal(sent.asked.slotStart, slot.start);
  assert.equal(sent.asked.quantity, 1);
  assert.equal(sent.asked.amount, 2500);
  const { origin } = new URL(at);
  assert.equal(sent.asked.successUrl, `${origin}/order?tz=Asia%2FKolkata`);
  assert.equal(sent.asked.cancelUrl, `${at}?tz=Asia%2FKolkata`);

  // Held: the next buyer for it is told, and nothing more is started.
  const late = await viewOf(press(at, { slot: slot.start }));
  assert.equal(late.status, 409);
  assert.equal(late.call?.pick?.taken, true);
  assert.equal((await started()).length, 1);
  // Left unpaid, it's free again.
  const back = selling.finishCheckout(sent.orderId, false);
  assert.equal(back, `${at}?tz=Asia%2FKolkata`);
  assert.equal(
    (await open(at, { slot: slot.start })).call?.booking?.start,
    slot.start
  );
});

test('a time taken between our read and the hold brings the times back', async () => {
  const { at, take, checkouts } = await callSite('callrace');
  const [slot] = (await open(at)).call!.pick!.slots;
  // Someone takes it just as our checkout reaches Buildbase.
  const standIn = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).endsWith('/checkout')) await take(slot.start);
    return standIn(input, init);
  }) as typeof fetch;
  try {
    const view = await viewOf(press(at, { slot: slot.start }));
    assert.equal(view.status, 409);
    assert.equal(view.state, 'open');
    assert.equal(view.call?.pick?.taken, true);
    assert.ok(!view.call?.pick?.slots.some((one) => one.start === slot.start));
    assert.equal((await checkouts())[0].code, 'SLOT_UNAVAILABLE');
  } finally {
    globalThis.fetch = standIn;
  }
});

test('a press with no time, or a wrong email, starts nothing', async () => {
  const { at, checkouts } = await callSite('callform');
  const [slot] = (await open(at)).call!.pick!.slots;
  for (const fields of [{}, { slot: 'soon' }] as Record<string, string>[]) {
    const none = await viewOf(press(at, fields));
    assert.equal(none.status, 422);
    assert.ok(none.call?.pick);
    assert.equal(none.call.pick.taken, undefined);
  }
  // The form comes back with the time still picked.
  const wrong = await viewOf(press(at, { slot: slot.start, email: 'ana' }));
  assert.equal(wrong.status, 422);
  assert.equal(wrong.invalid?.email, true);
  assert.equal(wrong.call?.booking?.start, slot.start);
  assert.equal(wrong.call?.booking?.end, slot.end);
  assert.equal(wrong.values?.name, 'Ana');
  assert.equal((await checkouts()).length, 0);
});

test('a group session sells places, up to what the time has left', async () => {
  const { at, checkouts, started } = await callSite('callgroup', {
    booking: { seatsPerSlot: 5 },
  });
  const first = await open(at);
  assert.equal(first.priceLine, '$25 each');
  const [slot] = first.call!.pick!.slots;
  assert.equal((await open(at, { slot: slot.start })).call?.places?.max, 5);
  assert.equal(
    (await press(at, { slot: slot.start, quantity: '3' })).status,
    303
  );
  assert.equal((await checkouts())[0].asked.quantity, 3);
  // Two left: three is too many, and more than the session is never asked.
  const many = await viewOf(press(at, { slot: slot.start, quantity: '3' }));
  assert.equal(many.status, 409);
  assert.equal(many.invalid?.places, true);
  assert.equal(many.call?.places?.max, 2);
  const wrong = await viewOf(press(at, { slot: slot.start, quantity: '6' }));
  assert.equal(wrong.status, 422);
  assert.equal(wrong.invalid?.places, true);
  assert.equal((await started()).length, 1);
});

test('a free call books with no payment and lands on its order page', async () => {
  const { at, checkouts } = await callSite('callfree', { amount: 0 });
  const first = await open(at);
  assert.ok(first.claim);
  assert.equal(first.priceLine, 'Free');
  const [slot] = first.call!.pick!.slots;
  const response = await press(
    at,
    { slot: slot.start },
    { tz: 'Asia/Kolkata' }
  );
  assert.equal(response.status, 303);
  const to = new URL(response.headers.get('Location')!);
  assert.equal(to.pathname, '/order');
  assert.equal(to.searchParams.get('tz'), 'Asia/Kolkata');
  const [sent] = await checkouts();
  assert.equal(to.searchParams.get('order'), sent.orderId);
  assert.ok(to.searchParams.get('token'));
  assert.equal('amount' in sent.asked, false);
  assert.equal(sent.asked.slotStart, slot.start);

  const late = await viewOf(press(at, { slot: slot.start }));
  assert.equal(late.call?.pick?.taken, true);
});

test('from the EU, the UK, India, Brazil and Mexico a paid call isn’t sold and a free one is (#1454)', async () => {
  const paid = await callSite('callpaidfar');
  const free = await callSite('callfreefar', { amount: 0 });
  const from = (at: string, country: string) =>
    viewOf(serve(visit(at, {}, undefined, country), env, renderer));
  for (const country of ['DE', 'GB', 'IN', 'BR', 'MX']) {
    assert.equal((await from(paid.at, country)).state, 'not-sold-here');
    assert.equal((await from(free.at, country)).state, 'open');
  }
  assert.equal((await from(free.at, 'CU')).state, 'not-sold-here');
});

test('with nothing free the page says so; far-off times open on their date', async () => {
  const none = await callSite('callnone', {
    booking: { maxDaysAhead: 1, minNoticeMinutes: 43200 },
  });
  assert.equal((await open(none.at)).state, 'no-times');

  // Nothing for the first 40 days: the page opens where the times start.
  const far = await callSite('callfar', {
    booking: {
      minNoticeMinutes: 0,
      exceptions: Array.from({ length: 40 }, (_, day) => ({
        date: new Date(Date.now() + day * DAY).toISOString().slice(0, 10),
        windows: [],
      })),
    },
  });
  const { call } = await open(far.at);
  assert.ok(call?.pick?.slots.length);
  assert.ok(Date.parse(call.pick.slots[0].start) > Date.now() + 38 * DAY);
});

test('a changed length or price, or an answer that fails, never sells', async () => {
  const { at, change, checkouts } = await callSite('callchange');
  const [slot] = (await open(at)).call!.pick!.slots;
  broken = /\/slots$/;
  const down = await open(at);
  assert.equal(down.status, 503);
  assert.equal(down.state, 'busy');
  const failed = await viewOf(press(at, { slot: slot.start }));
  assert.equal(failed.status, 503);
  assert.equal(failed.state, 'busy');
  broken = null;

  await change({ booking: { ...HOURS, slotMinutes: 45 } });
  assert.equal((await open(at)).state, 'not-on-sale');
  const late = await viewOf(press(at, { slot: slot.start }));
  assert.equal(late.state, 'not-on-sale');
  assert.equal((await checkouts()).length, 0);
});

test('times are kept a short while, and a press always reads them again', async () => {
  const { at, take } = await callSite('callkept');
  const kept: SitesEnv = { ...env, BUY_ITEM_CACHE_SECONDS: '600' };
  const look = () => viewOf(serve(visit(at), kept, renderer));
  const [slot] = (await look()).call!.pick!.slots;
  await look();
  const reads = () => asked.filter((one) => one.endsWith('/slots')).length;
  assert.equal(reads(), 1);
  await take(slot.start);
  const late = await viewOf(press(at, { slot: slot.start }, {}, kept));
  assert.equal(late.status, 409);
  assert.equal(late.call?.pick?.taken, true);
  assert.ok(!late.call?.pick?.slots.some((one) => one.start === slot.start));
});

// Moving and cancelling on the order page (#371).

interface Drawn {
  order: OrderView | null;
  zone?: string;
  change?: OrderChange;
  callNote?: CallNote;
}

/** A call paid for, on its page: its order address and what to do there. */
async function booked(
  handle: string,
  given: Parameters<typeof callSite>[1] & { quantity?: number } = {}
) {
  const site = await callSite(handle, given);
  // Later on the page, so the rules' windows are still open.
  const { slots } = (await open(site.at)).call!.pick!;
  const slot = slots.at(-1)!;
  await press(site.at, {
    slot: slot.start,
    quantity: String(given.quantity ?? 1),
  });
  const { orderId } = (await site.checkouts()).at(-1)!;
  const link =
    given.amount === 0
      ? ((await selling.route('GET', '/e2e/receipts', {
          query: new URLSearchParams({ workspaceId: `ws-${handle}` }),
        }))!.body.at(-1).link as string)
      : selling.finishCheckout(orderId, true)!;
  const url = new URL(link);
  const { origin } = url;
  const query = (more: Record<string, string>, tz?: string) => {
    const all = new URLSearchParams({
      order: orderId,
      token: url.searchParams.get('token')!,
      ...(tz ? { tz } : {}),
      ...more,
    });
    return all.toString();
  };
  const read = async (path: string, more = {}, tz?: string) => {
    const response = await serve(
      visit(`${origin}${path}?${query(more, tz)}`),
      env,
      renderer
    );
    const text = await response.text();
    assert.match(text, /^order /, `${response.status} ${text}`);
    return {
      response,
      status: response.status,
      ...(JSON.parse(text.slice(6)) as Drawn),
    };
  };
  const send = (
    path: string,
    fields: Record<string, string> = {},
    init: { origin?: string; token?: string; env?: SitesEnv } = {}
  ) =>
    serve(
      visit(
        `${origin}${path}?${query(init.token ? { token: init.token } : {}, 'Asia/Kolkata')}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Origin: init.origin ?? origin,
            'CF-Connecting-IP': '203.0.113.9',
          },
          body: new URLSearchParams(fields).toString(),
        }
      ),
      init.env ?? env,
      renderer
    );
  const soon = (minutes: number) =>
    selling.route('POST', '/e2e/booking-soon', {
      body: async () => ({ orderId, minutes }),
    });
  return { ...site, slot, slots, orderId, link, read, send, soon };
}

const drawnBy = async (response: Response) => {
  const text = await response.text();
  assert.match(text, /^order /, `${response.status} ${text}`);
  return JSON.parse(text.slice(6)) as Drawn;
};

test('the order page shows the booking, in the link’s zone or the creator’s', async () => {
  const { read, slot } = await booked('ordershow');
  const plain = await read('/order');
  assert.equal(plain.order?.call?.start, slot.start);
  assert.equal(plain.order?.call?.status, 'confirmed');
  assert.equal(plain.order?.call?.canCancel, true);
  assert.equal(plain.order?.call?.canMove, true);
  assert.equal(plain.zone, 'Europe/London');
  assert.equal(plain.response.headers.get('Cache-Control'), 'no-store');
  assert.equal(plain.response.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal((await read('/order', {}, 'Asia/Kolkata')).zone, 'Asia/Kolkata');
  assert.equal((await read('/order', {}, 'Mars/Base')).zone, 'Europe/London');

  // The booking can't be read: its time still shows, with nothing to press.
  broken = /\/booking$/;
  const less = await read('/order');
  assert.equal(less.order?.call?.start, slot.start);
  assert.equal(less.order?.call?.canCancel, false);
});

test('a buyer moves a booking to a free time, and only to one', async () => {
  const { at, read, send, slot, slots, take } = await booked('ordermove');
  const page = await read('/order/move', {}, 'Asia/Kolkata');
  assert.equal(page.status, 200);
  assert.equal(page.response.headers.get('Referrer-Policy'), 'same-origin');
  assert.equal(page.response.headers.get('Cache-Control'), 'no-store');
  assert.equal(page.change?.kind, 'move');
  const move = (drawn: Drawn) =>
    drawn.change?.kind === 'move' ? drawn.change : assert.fail('a move page');
  const offered = move(page).times?.pick;
  assert.ok(offered?.slots.length);
  // Never a time past the point where the buyer could still cancel.
  assert.ok(Date.parse(offered.slots[0].start) >= Date.now() + DAY - 60_000);

  const to = slots.at(-3)!.start;
  const confirm = move(await read('/order/move', { slot: to })).times;
  assert.equal(confirm?.booking?.start, to);
  assert.match(confirm!.booking!.changeHref, /^\/order\/move\?order=/);

  // Taken before the press: the times again. No time: the times too.
  const other = slots.at(-2)!.start;
  await take(other);
  const late = await send('/order/move', { slot: other });
  assert.equal(late.status, 409);
  assert.equal(move(await drawnBy(late)).times?.pick?.taken, true);
  assert.equal((await send('/order/move')).status, 422);

  const done = await send('/order/move', { slot: to });
  assert.equal(done.status, 303);
  const back = new URL(done.headers.get('Location')!);
  assert.equal(back.pathname, '/order');
  assert.equal(back.searchParams.get('tz'), 'Asia/Kolkata');
  const after = (await read('/order')).order?.call;
  assert.equal(after?.start, to);
  assert.equal(after?.moved, true);
  // Its old time is anyone's again.
  assert.equal(
    (await open(at, { slot: slot.start })).call?.booking?.start,
    slot.start
  );
});

test('a cancel in time gives the money back; after that it is refused', async () => {
  const { read, send, soon } = await booked('ordercancel');
  const asks = await read('/order/cancel');
  assert.deepEqual(asks.change, { kind: 'cancel' });
  assert.equal(asks.order?.call?.refund, 'full');

  // A day's notice is this creator's rule: five hours before is too late.
  await soon(300);
  const closed = await read('/order/cancel');
  assert.equal(closed.change, undefined);
  assert.equal(closed.callNote, 'cancel-closed');
  const late = await send('/order/cancel');
  assert.equal(late.status, 409);
  assert.equal((await drawnBy(late)).callNote, 'cancel-closed');
  assert.equal((await read('/order')).order?.standing, 'paid');
  // Within two hours it can't be moved either; begun, neither says a rule.
  await soon(60);
  assert.equal((await read('/order/move')).callNote, 'move-closed');
  await soon(-10);
  assert.equal((await read('/order/cancel')).callNote, 'started');

  await soon(3000);
  const done = await send('/order/cancel', { amount: '1', refund: 'none' });
  assert.equal(done.status, 303);
  const after = (await read('/order')).order;
  assert.equal(after?.call?.status, 'cancelled');
  assert.equal(after?.standing, 'refunded');
  assert.equal(after?.refunded.amount, 2500);
  assert.equal((await read('/order/move')).callNote, 'not-active');
});

test('a booking moves only as often as the creator allows', async () => {
  const { read, send, slots } = await booked('orderlimit', {
    booking: { buyerReschedule: { minutesBefore: 120, maxTimes: 1 } },
  });
  assert.equal(
    (await send('/order/move', { slot: slots.at(-2)!.start })).status,
    303
  );
  assert.equal((await read('/order/move')).callNote, 'move-closed');
});

test('a free booking cancels with nothing to give back', async () => {
  const { read, send } = await booked('orderfree', { amount: 0 });
  assert.equal((await send('/order/cancel')).status, 303);
  const { order } = await read('/order');
  assert.equal(order?.call?.status, 'cancelled');
  assert.equal(order?.standing, 'paid');
});

test('a change needs this page, the token and room under the limit', async () => {
  const { read, send, slots } = await booked('orderguard');
  const slot = slots.at(-2)!.start;
  for (const path of ['/order/move', '/order/cancel']) {
    const foreign = await send(
      path,
      { slot },
      { origin: 'https://evil.example' }
    );
    assert.equal(foreign.status, 403);
    assert.equal(foreign.headers.get('Cache-Control'), 'no-store');
    const wrong = await send(path, { slot }, { token: 'not-the-token' });
    assert.equal(wrong.status, 404);
    const limited = await send(
      path,
      { slot },
      {
        env: {
          ...env,
          BUY_LIMITER: { limit: async () => ({ success: false }) },
        },
      }
    );
    assert.equal(limited.status, 429);
  }
  broken = /\/booking\/(cancel|reschedule)$/;
  assert.equal((await send('/order/cancel')).status, 503);
  assert.equal((await send('/order/move', { slot })).status, 503);
  broken = null;
  const { order } = await read('/order');
  assert.equal(order?.call?.status, 'confirmed');
  assert.equal(order?.call?.moved, false);
});

test('a download’s order has no booking to move or cancel', async () => {
  const { at } = await callSite('ordernone');
  const ask = async (path: string, body: unknown) =>
    (await selling.route('POST', path, {
      headers: { authorization: `Bearer ${API_TOKEN}` },
      body: async () => body,
    }))!.body;
  const { id } = await ask('/e2e/item', { workspaceId: 'ws-ordernone' });
  const { order } = await ask(
    `/api/v1/server/commerce/guest/items/${id}/checkout`,
    {
      successUrl: `${new URL(at).origin}/order`,
      cancelUrl: at,
      name: 'Ana',
      email: 'ana@example.com',
      buyerIp: '203.0.113.9',
    }
  );
  const link = new URL(selling.finishCheckout(order._id, true)!);
  const drawn = await drawnBy(await serve(visit(link.href), env, renderer));
  assert.equal(drawn.order?.standing, 'paid');
  assert.equal(drawn.order?.call, null);
  assert.ok(!asked.some((one) => one.endsWith('/booking')));
  for (const path of ['/order/move', '/order/cancel']) {
    link.pathname = path;
    const response = await serve(visit(link.href), env, renderer);
    assert.equal(response.status, 404);
    assert.equal((await drawnBy(response)).order, null);
  }
});
