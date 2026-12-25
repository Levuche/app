// Custom work on the order page (#395), against a local D1 with the app's
// real migrations, a stand-in for Buildbase and a file store in memory.
// Every name, price, answer and file here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../../src/lib/db.ts';
import { serviceOrderStore } from '../../src/lib/selling/service-orders.ts';
import { serviceFileKey } from '../../src/lib/selling/service-progress.ts';
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { type Renderer, serve, type SitesEnv } from './serve.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-service-order-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: SitesEnv;

const WORKSPACE = 'ws-service-order';
const ORDER = '64b0000000000000000000f1';
const TOKEN = 'made-up-order-token';
const FILE_ID = '00000000-0000-4000-8000-00000000000f';
const HOST = 'https://service-order.levuche.page';
const LINK = `order=${ORDER}&token=${TOKEN}`;
const PAID_AT = '2026-12-01T10:00:00.000Z';

const files = new Map<string, Uint8Array>([
  [serviceFileKey(FILE_ID), new TextEncoder().encode('made-up work')],
]);

/** Buildbase's order, as each test sets it, and every call it got. */
let order: Record<string, unknown>;
let pay: { status: number; url: string };
let calls: { method: string; path: string; token: string | null }[];
const real = globalThis.fetch;
let siteId = '';

const part = (index: number, status: string) => ({
  index,
  amount: 2000,
  status,
  paidAt: status === 'paid' ? PAID_AT : null,
});

const renderer = {
  order: (input: Record<string, unknown>) =>
    JSON.stringify({
      service: input.service ?? null,
      order: input.order,
      fileNote: input.fileNote ?? null,
    }),
  missing: (input: { why: string }) => `missing:${input.why}`,
} as unknown as Renderer;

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
    FILES: {
      get: async (key: string) => {
        const bytes = files.get(key);
        return bytes
          ? { body: new Blob([bytes as BlobPart]).stream(), size: bytes.length }
          : null;
      },
    } as unknown as SitesEnv['FILES'],
  };
  const store = siteStore(env.DB, { workspaceId: WORKSPACE });
  const site = await store.create(
    'service-order',
    starterBlocks('service-order')
  );
  assert.ok(site);
  siteId = site.id;
  await store.publish(siteId, 'user-1', null, undefined, []);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const headers = new Headers(init?.headers);
    calls.push({
      method: init?.method ?? 'GET',
      path: url.pathname,
      token: headers.get('x-order-token'),
    });
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), { status });
    if (headers.get('x-order-token') !== TOKEN) return json(404, {});
    if (url.pathname.endsWith('/parts/1/pay'))
      return json(pay.status, { order, url: pay.url });
    return json(200, { order, holdings: [], subscription: null });
  }) as typeof fetch;
});

after(async () => {
  globalThis.fetch = real;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  calls = [];
  pay = { status: 200, url: 'https://checkout.stripe.com/c/pay/cs_test_2' };
  order = {
    _id: ORDER,
    checkout: 'complete',
    paymentStatus: 'paid',
    paidAt: PAID_AT,
    currency: 'usd',
    total: 4000,
    refunded: 0,
    seller: {
      displayName: 'Sam',
      subject: { type: 'workspace', id: WORKSPACE },
    },
    buyer: { email: 'asha@example.com' },
    lines: [{ itemTitle: 'A made-up portrait', typeKey: 'service' }],
  };
  await env.DB.prepare('DELETE FROM service_orders').run();
  await serviceOrderStore(env.DB).start({
    siteId,
    sellerId: null,
    orderId: ORDER,
    blockId: 'b1',
    title: 'A made-up portrait',
    package: 'Small',
    deliveryDays: 7,
    orderToken: TOKEN,
    answers: [{ key: 'brief', question: 'What?', answer: 'A cat' }],
  });
});

const set = (sql: string) =>
  env.DB.prepare(`UPDATE service_orders SET ${sql}`).run();
const deliver = () =>
  set(
    `delivered_at = '2026-12-02T10:00:00.000Z', file_id = '${FILE_ID}',
     file_name = 'Ã la carte "1".png', file_type = 'image/png',
     file_bytes = 12, delivery_note = 'Here it is'`
  );
const get = (path: string, init: RequestInit = {}) =>
  serve(new Request(`${HOST}${path}`, init), env, renderer);
interface Shown {
  service: {
    state: string;
    order: Record<string, unknown>;
    answers: { question: string; answer: string }[];
  } | null;
  order: { standing: string } | null;
  fileNote: string | null;
}
const page = async () =>
  JSON.parse(await (await get(`/order?${LINK}`)).text()) as Shown;

test('the first look at a paid order starts its delivery time, once', async () => {
  const first = await page();
  assert.equal(first.service?.order.paidAt, PAID_AT);
  assert.equal(first.service?.order.dueAt, '2026-12-08T10:00:00.000Z');
  assert.deepEqual(first.service?.answers, [
    { question: 'What?', answer: 'A cat' },
  ]);
  order.paidAt = '2026-12-05T10:00:00.000Z';
  assert.equal((await page()).service?.order.paidAt, PAID_AT);
});

test('nothing starts, and no answer shows, before the order is paid', async () => {
  Object.assign(order, {
    checkout: 'open',
    paymentStatus: 'unpaid',
    paidAt: null,
  });
  const shown = await page();
  assert.equal(shown.order?.standing, 'confirming');
  assert.equal(shown.service, null);
  const row = await serviceOrderStore(env.DB).read(siteId, ORDER);
  assert.equal(row?.paidAt, null);
});

test('the page follows the work: requested, in progress, late, delivered, refunded', async () => {
  const soon = new Date(Date.now() - 60_000).toISOString();
  order.paidAt = soon;
  assert.equal((await page()).service?.state, 'requested');
  await set(`started_at = '${soon}', start_note = 'On it'`);
  assert.equal((await page()).service?.state, 'in-progress');
  await set(`due_at = '${soon}'`);
  assert.equal((await page()).service?.state, 'late');
  await deliver();
  assert.equal((await page()).service?.state, 'delivered');
  order.paymentStatus = 'refunded';
  assert.equal((await page()).service?.state, 'refunded');
  const row = await serviceOrderStore(env.DB).read(siteId, ORDER);
  assert.ok(row?.refundedAt);
});

test('the delivered file is saved, never cached, only with the order’s token', async () => {
  const at = `/order/work?${LINK}`;
  // Not delivered yet.
  assert.equal((await get(at)).status, 404);
  await deliver();
  const answer = await get(at);
  assert.equal(answer.status, 200);
  assert.equal(await answer.text(), 'made-up work');
  assert.equal(answer.headers.get('Content-Type'), 'application/octet-stream');
  assert.match(answer.headers.get('Cache-Control') ?? '', /no-store/);
  assert.equal(answer.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(answer.headers.get('X-Content-Type-Options'), 'nosniff');
  const said = answer.headers.get('Content-Disposition') ?? '';
  assert.match(said, /^attachment; filename="[\w. -]+"; filename\*=UTF-8''/);
  assert.match(said, /%221%22\.png$/);

  // A wrong token, another page's order, another site's link, a refund.
  const wrong = await get(`/order/work?order=${ORDER}&token=another-token`);
  assert.equal(wrong.status, 404);
  assert.doesNotMatch(await wrong.text(), /made-up work/);
  assert.equal(
    (await get(at, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status,
    403
  );
  const mine = order.seller;
  order.seller = { subject: { type: 'workspace', id: 'ws-other' } };
  assert.equal((await get(at)).status, 404);
  order.seller = mine;
  order.paymentStatus = 'refunded';
  const back = await get(at);
  assert.equal(back.status, 404);
  assert.equal((JSON.parse(await back.text()) as Shown).fileNote, 'gone');
});

const post = (fields: string, headers: Record<string, string> = {}) =>
  get('/order/pay', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      // The order page sends no referrer, so the browser says null.
      Origin: 'null',
      'Sec-Fetch-Site': 'same-origin',
      ...headers,
    },
    body: fields,
  });

test('a refused rest of a deposit is paid at a checkout the app knows', async () => {
  Object.assign(order, {
    paymentStatus: 'partially_paid',
    paidAt: null,
    parts: [part(0, 'paid'), part(1, 'failed')],
  });
  const answer = await get(`/order?${LINK}`);
  const shown = JSON.parse(await answer.text()) as Shown;
  assert.equal(shown.order?.standing, 'part-paid');
  // A deposit starts the delivery time as a whole payment does.
  assert.equal(shown.service?.order.paidAt, PAID_AT);
  assert.match(
    answer.headers.get('Content-Security-Policy') ?? '',
    /form-action 'self' https:\/\/checkout\.stripe\.com;/
  );

  const sent = await post(LINK);
  assert.equal(sent.status, 303);
  assert.equal(sent.headers.get('Location'), pay.url);
  assert.equal(sent.headers.get('Referrer-Policy'), 'no-referrer');
  assert.equal(calls.at(-1)?.token, TOKEN);

  // Never to an address the app doesn't know, nor for another site.
  pay.url = 'https://elsewhere.example/pay';
  assert.equal((await post(LINK)).status, 409);
  assert.equal(
    (await post(LINK, { 'Sec-Fetch-Site': 'cross-site' })).status,
    403
  );
  assert.equal((await post(`order=${ORDER}&token=no`)).status, 404);
  // A press only: an address alone pays nothing.
  assert.equal((await get(`/order/pay?${LINK}`)).status, 405);
  pay.status = 503;
  assert.equal((await post(LINK)).status, 503);
});

test('a rest that isn’t the buyer’s to pay asks Buildbase for nothing', async () => {
  for (const status of ['due', 'charging', 'paid']) {
    order.parts = [part(0, 'paid'), part(1, status)];
    order.paymentStatus = status === 'paid' ? 'paid' : 'partially_paid';
    const answer = await post(LINK);
    assert.equal(answer.status, 409, status);
    assert.equal(
      (JSON.parse(await answer.text()) as Shown).fileNote,
      'no-payment'
    );
  }
  assert.equal(
    calls.some((one) => one.path.includes('/parts/')),
    false
  );
});
