// The daily job's look at orders of custom work (#395), against a local D1
// with the app's real migrations and a stand-in for Buildbase. Every name,
// address, order and answer here is made up. Run with `npm test`.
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
import { starterBlocks } from '../../src/lib/starter.ts';
import { migratedD1 } from '../../src/test/d1.ts';
import { groupedD1 } from '../../src/test/selling-groups.ts';
import { runServiceNight } from './service-night.ts';
import type { ServiceEnv } from './service-order.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-night-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let env: ServiceEnv;
let siteId = '';
const real = globalThis.fetch;

const NOW = new Date('2026-12-10T03:00:00.000Z');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

/** What Buildbase says of each order, by the order's id. */
let orders: Map<string, Record<string, unknown>>;
let emails: { to: string; subject: string; key: string }[];
let mailStatus = 200;
/** Whether an order's link shows only part of its email. */
let masked = false;
/** What the org key's read of an order answers. */
let wholeStatus = 200;
let made = 0;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  env = {
    DB: groupedD1(proxy.env.DB),
    BUILDBASE_API_TOKEN: 'org1:secret',
    BUILDBASE_SERVER_URL: 'https://bb.test',
    CHECKOUT_HOSTS: 'checkout.stripe.com',
    APP_URL: 'https://app.example',
  };
  const site = await siteStore(env.DB, { workspaceId: 'ws-night' }).create(
    'service-night',
    starterBlocks('service-night')
  );
  assert.ok(site);
  siteId = site.id;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    const json = (status: number, value: unknown) =>
      new Response(JSON.stringify(value), { status });
    if (pathname === '/api/workspaces/ws-night')
      return json(200, {
        createdBy: { _id: 'u1', email: 'owner@example.com' },
        users: [],
      });
    if (pathname === '/api/v1/server/emails/send') {
      const body = JSON.parse(String(init?.body));
      if (mailStatus === 200)
        emails.push({
          to: body.to.email,
          subject: body.subject,
          key: new Headers(init?.headers).get('idempotency-key') ?? '',
        });
      return json(mailStatus, {});
    }
    const order = orders.get(pathname.split('/').pop() ?? '');
    if (!order) return json(404, {});
    // Read by the org key, an order has its whole email; by its link, a
    // while after paying, only part of it.
    if (pathname.startsWith('/api/v1/server/commerce/orders/'))
      return wholeStatus === 200 ? json(200, order) : json(wholeStatus, {});
    return json(200, {
      order: masked
        ? { ...order, buyer: { email: 'a•••@example.com', name: null } }
        : order,
      holdings: [],
      subscription: null,
    });
  }) as typeof fetch;
});
after(async () => {
  globalThis.fetch = real;
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  orders = new Map();
  emails = [];
  mailStatus = 200;
  masked = false;
  wholeStatus = 200;
  await env.DB.batch([
    env.DB.prepare('DELETE FROM service_mails'),
    env.DB.prepare('DELETE FROM order_answers'),
    env.DB.prepare('DELETE FROM service_orders'),
  ]);
});

const store = () => serviceOrderStore(env.DB);

/** An order kept here, and as Buildbase has it. */
async function make(
  title: string,
  { set = '', status = 'paid' }: { set?: string; status?: string } = {}
) {
  const id = (made += 1).toString(16).padStart(24, '0');
  await store().start({
    siteId,
    sellerId: null,
    orderId: id,
    blockId: 'b1',
    title,
    package: null,
    deliveryDays: 7,
    orderToken: 'made-up-order-token',
    answers: [{ key: 'brief', question: 'What?', answer: 'A cat' }],
  });
  if (set)
    await env.DB.prepare(`UPDATE service_orders SET ${set} WHERE order_id = ?1`)
      .bind(id)
      .run();
  if (status !== 'gone')
    orders.set(id, {
      _id: id,
      checkout: status === 'unpaid' ? 'expired' : 'complete',
      paymentStatus: status,
      paidAt: status === 'unpaid' ? null : ago(2 * HOUR),
      currency: 'usd',
      total: 4000,
      seller: { displayName: 'Sam' },
      buyer: { email: 'asha@example.com' },
      lines: [{ itemTitle: title, typeKey: 'service' }],
    });
  return id;
}
const answersLeft = async (id: string) =>
  (await store().answers(siteId, id)).length;
/** Working, and due that long from now. */
const due = (ms: number) =>
  `paid_at = '${ago(5 * DAY)}', due_at = '${ago(-ms)}'`;
const told =
  (...kinds: string[]) =>
  async (id: string) => {
    for (const kind of kinds) await store().noteMail(id, kind as 'new', NOW);
    return id;
  };

test('due soon and late are told once each, and only while it’s still owed', async () => {
  await make('Tomorrow', { set: due(30 * HOUR) }).then(told('new'));
  await make('In four days', { set: due(4 * DAY) }).then(told('new'));
  await make('Yesterday', { set: due(-DAY) }).then(told('new', 'due'));
  await make('Weeks ago', { set: due(-20 * DAY) }).then(told('new'));
  await make('Done', {
    set: `${due(-DAY)}, delivered_at = '${ago(2 * DAY)}'`,
  }).then(told('new', 'ready'));
  // Refunded at Buildbase, which nothing here had noticed.
  const back = await make('Refunded', {
    set: due(DAY),
    status: 'refunded',
  }).then(told('new'));

  const night = await runServiceNight(env, NOW);
  assert.equal(night.failed, undefined);
  assert.equal(night.sent, 2);
  assert.deepEqual(emails.map((one) => one.subject).sort(), [
    'Due 11 December 2026: Tomorrow',
    'Late: Yesterday',
  ]);
  assert.ok((await store().read(siteId, back))?.refundedAt);

  // The same night again, or the next hour, tells nobody twice.
  emails = [];
  assert.equal((await runServiceNight(env, NOW)).sent, 0);
  assert.deepEqual(emails, []);
});

test('the day it’s due doesn’t move with a clock change or a time zone', async () => {
  // Paid just before the clocks go back in Europe and forward in the US.
  const id = await make('Across a change', {
    set: `created_at = '2026-10-24T22:30:00.000Z'`,
  });
  const order = (await store().read(siteId, id))!;
  await store().paid(order, new Date('2026-10-24T22:30:00.000Z'));
  assert.equal(
    (await store().read(siteId, id))?.dueAt,
    '2026-10-31T22:30:00.000Z'
  );
  await told('new')(id);
  const at = async (iso: string) =>
    (await store().night('due', new Date(iso), 5)).length;
  assert.equal(await at('2026-10-28T03:00:00.000Z'), 0);
  assert.equal(await at('2026-10-29T03:00:00.000Z'), 1);
  assert.equal(await at('2026-10-31T22:30:00.000Z'), 0);
});

test('a payment nothing noticed starts the time and tells the creator', async () => {
  const id = await make('Unseen', { set: `created_at = '${ago(3 * HOUR)}'` });
  const night = await runServiceNight(env, NOW);
  assert.equal(night.found, 1);
  assert.equal((await store().read(siteId, id))?.paidAt, ago(2 * HOUR));
  assert.deepEqual(
    emails.map((one) => [one.to, one.subject]),
    [['owner@example.com', 'New request: Unseen']]
  );
});

test('a deposit’s buyer gets their page’s address, and a refund’s email is tried again', async () => {
  const id = await make('Half paid', {
    set: `created_at = '${ago(3 * HOUR)}'`,
    status: 'partially_paid',
  });
  Object.assign(orders.get(id)!, {
    paidAt: null,
    parts: [
      { index: 0, amount: 2000, status: 'paid', paidAt: ago(2 * HOUR) },
      { index: 1, amount: 2000, status: 'due' },
    ],
  });
  await make('Turned down', {
    set: `${due(DAY)}, declined_at = '${ago(HOUR)}', refunded_at = '${ago(HOUR)}'`,
    status: 'refunded',
  }).then(told('new'));
  assert.equal((await runServiceNight(env, NOW)).failed, undefined);
  assert.deepEqual(emails.map((one) => `${one.to} ${one.subject}`).sort(), [
    'asha@example.com Sam couldn’t take your request',
    'asha@example.com Sam has your request',
    'owner@example.com New request: Half paid',
  ]);
});

test('a checkout nobody paid is forgotten after two days, with its answers', async () => {
  const old = await make('Left', {
    set: `created_at = '${ago(3 * DAY)}'`,
    status: 'unpaid',
  });
  const today = await make('Today', {
    set: `created_at = '${ago(3 * HOUR)}'`,
    status: 'unpaid',
  });
  assert.equal((await runServiceNight(env, NOW)).forgotten, 1);
  assert.equal(await store().read(siteId, old), null);
  assert.equal(await answersLeft(old), 0);
  assert.equal(await answersLeft(today), 1);
  assert.deepEqual(emails, []);
});

test('an email that didn’t go is sent the next night, with the same key', async () => {
  const id = await make('Finished', {
    set: `${due(DAY)}, delivered_at = '${ago(HOUR)}'`,
  }).then(told('new'));
  mailStatus = 500;
  assert.equal((await runServiceNight(env, NOW)).sent, 0);
  mailStatus = 200;
  const next = new Date(NOW.getTime() + DAY);
  assert.equal((await runServiceNight(env, next)).sent, 1);
  assert.deepEqual(emails, [
    {
      to: 'asha@example.com',
      subject: 'Your order from Sam is ready',
      key: `service-${id}-ready`,
    },
  ]);
});

test('a buyer is told at their whole address, never at one shown in part', async () => {
  const id = await make('Portrait', {
    set: `paid_at = '${ago(5 * DAY)}', due_at = '${ago(DAY)}', delivered_at = '${ago(HOUR)}'`,
  });
  const other = () => emails.filter((one) => one.to !== 'owner@example.com');
  masked = true;
  // The key can't read it tonight: nothing goes, and it's tried again.
  wholeStatus = 503;
  await runServiceNight(env, NOW);
  assert.deepEqual(other(), []);
  assert.equal(await store().mailed(id, 'ready'), false);
  wholeStatus = 200;
  await runServiceNight(env, NOW);
  assert.deepEqual(
    other().map((one) => one.to),
    ['asha@example.com']
  );
});

test('answers go 180 days after it’s over, and the work stays', async () => {
  const over = await make('Old', {
    set: `delivered_at = '${ago(181 * DAY)}', delivery_link = 'https://example.com/a'`,
  });
  const recent = await make('Recent', {
    set: `delivered_at = '${ago(179 * DAY)}'`,
  });
  const refunded = await make('Refunded', {
    set: `refunded_at = '${ago(181 * DAY)}'`,
    status: 'refunded',
  });
  const waiting = await make('Never finished', { set: due(-200 * DAY) });
  const night = await runServiceNight(env, NOW);
  assert.equal(night.answers, 2);
  assert.deepEqual(
    await Promise.all([over, recent, refunded, waiting].map(answersLeft)),
    [0, 1, 0, 1]
  );
  assert.equal(
    (await store().read(siteId, over))?.deliveryLink,
    'https://example.com/a'
  );
  // The order's token goes 30 days after delivery, a week after a refund.
  assert.equal(await store().token(recent), null);
  assert.equal(await store().token(refunded), null);
  assert.ok(await store().token(waiting));
});

test('with no key, nothing is told and what should go still goes', async () => {
  const over = await make('Old', { set: `delivered_at = '${ago(181 * DAY)}'` });
  const night = await runServiceNight(
    { ...env, BUILDBASE_API_TOKEN: undefined },
    NOW
  );
  assert.equal(night.off, 'no-key');
  assert.equal(await answersLeft(over), 0);
  assert.deepEqual(emails, []);
});
