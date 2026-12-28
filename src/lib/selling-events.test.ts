// Buildbase's selling events (#351) against a local D1 with the real
// migrations, through the one signed webhook handler: the signature,
// replays, each event's effect on a page, Home's notices and the counts.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { handleBuildbaseWebhook } from './billing-events.ts';
import { siteStore } from './db.ts';
import {
  readSellingEvent,
  SELLING_EVENTS,
  sellingCounts,
  sellingNotices,
} from './selling-events.ts';
import { starterBlocks } from './starter.ts';
import { setSeller } from './selling/switches.ts';
import { migratedD1 } from '../test/d1.ts';
import { groupedD1 } from '../test/selling-groups.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-selling-events-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

// A made-up secret for these tests only.
const SECRET = 'test-signing-secret';
// Made-up buyer details, to show they are never kept.
const BUYER_EMAIL = 'made-up-buyer@example.com';
const BUYER_NAME = 'Made Up Buyer';

let counter = 0;
const newId = () => `evt_sell${Date.now()}${++counter}`;
const now = () => Math.floor(Date.now() / 1000);

function signed(body: string, { secret = SECRET, at = now(), id = '' } = {}) {
  const signature = `sha256=${createHmac('sha256', secret)
    .update(`${at}.${body}`)
    .digest('hex')}`;
  const headers = new Headers({
    'content-type': 'application/json',
    'x-buildbase-signature': signature,
    'x-buildbase-timestamp': String(at),
  });
  if (id) headers.set('x-buildbase-event-id', id);
  return headers;
}

function delivery(
  event: string,
  data: unknown,
  { id = newId(), timestamp = now() }: { id?: string; timestamp?: number } = {}
) {
  const body = JSON.stringify({ id, event, timestamp, data });
  return { id, body, headers: signed(body, { id }) };
}

const send = (d: { body: string; headers: Headers }, secret = SECRET) =>
  handleBuildbaseWebhook({
    body: d.body,
    headers: d.headers,
    secret,
    env: { DB: db },
    catalog: async () => [],
  });

async function newSite(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  return site;
}

/** An order as Buildbase sends it, with a guest buyer's details in it. */
function order(
  workspaceId: string,
  orderId: string,
  extra: Record<string, unknown> = {}
) {
  return {
    _id: orderId,
    checkout: 'complete',
    paymentStatus: 'paid',
    buyer: {
      type: 'guest',
      id: BUYER_EMAIL,
      email: BUYER_EMAIL,
      name: BUYER_NAME,
    },
    seller: {
      id: `seller-${workspaceId}`,
      subject: { type: 'workspace', id: workspaceId },
      displayName: 'Made up seller',
    },
    shape: 'storefront',
    currency: 'usd',
    subtotal: 100,
    total: 100,
    appFee: 1,
    sellerAmount: 99,
    lines: [{ lineKey: 'l1', itemId: `item-${orderId}`, quantity: 1 }],
    refunded: 0,
    refunds: [],
    dispute: null,
    ...extra,
  };
}

const dispute = (outcome: 'won' | 'lost' | null) => ({
  status: outcome ? outcome : 'needs_response',
  reason: 'fraudulent',
  amount: 100,
  outcome,
  createdAt: '2026-12-01T00:00:00.000Z',
  closedAt: outcome ? '2026-12-10T00:00:00.000Z' : null,
});

const payout = (workspaceId: string, payoutId: string) => ({
  payout: {
    id: payoutId,
    sellerId: `seller-${workspaceId}`,
    seller: {
      subject: { type: 'workspace', id: workspaceId },
      displayName: 'Made up seller',
    },
    amount: 100,
    currency: 'usd',
    status: 'failed',
    method: 'standard',
    arrivalDate: null,
    failureCode: 'account_closed',
    failureMessage: 'A made-up message from the bank',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
});

const row = (id: string) =>
  db
    .prepare('SELECT * FROM selling_events WHERE event_id = ?1')
    .bind(id)
    .first<Record<string, unknown>>();

const billingRow = (id: string) =>
  db
    .prepare('SELECT * FROM billing_events WHERE event_id = ?1')
    .bind(id)
    .first<Record<string, unknown>>();

/** Runs `fn` and answers what it wrote to console.log and console.error. */
async function capture<T>(fn: () => Promise<T>) {
  const lines: string[] = [];
  const { log, error } = console;
  console.log = (...args: unknown[]) => void lines.push(args.join(' '));
  console.error = (...args: unknown[]) => void lines.push(args.join(' '));
  try {
    return { value: await fn(), lines };
  } finally {
    console.log = log;
    console.error = error;
  }
}

test('the selling events are the ones Buildbase sends', async () => {
  const { WEBHOOK_EVENTS } = await import('@buildbase/sdk');
  for (const name of SELLING_EVENTS)
    assert.ok(
      (WEBHOOK_EVENTS as readonly string[]).includes(name),
      `${name} is a Buildbase event`
    );
});

test('a bad or missing signature is 401 and nothing is kept', async () => {
  const site = await newSite('ws-sell-sig', 'sell-sig');
  const d = delivery('order.disputed', {
    order: order('ws-sell-sig', 'o-sig', { dispute: dispute(null) }),
  });
  const wrongKey = { ...d, headers: signed(d.body, { secret: 'other' }) };
  const stale = { ...d, headers: signed(d.body, { at: now() - 3600 }) };
  const missing = { ...d, headers: new Headers() };
  const tampered = { ...d, body: d.body.replace('o-sig', 'o-other') };
  for (const one of [wrongKey, stale, missing, tampered])
    assert.equal((await send(one)).status, 401);
  assert.equal(await row(d.id), null);
  assert.deepEqual(
    (await sellingNotices({ DB: db }, 'ws-sell-sig', site.id)).disputes,
    []
  );
});

test('with no signing secret set nothing is read: 503', async () => {
  const d = delivery('order.paid', { order: order('ws-none', 'o-none') });
  assert.equal((await send(d, '')).status, 503);
  assert.equal(await row(d.id), null);
});

test('a body that is not JSON or not an event is 400 and nothing is kept', async () => {
  const notJson = '{"id": "evt_broken", "event": "order.paid"';
  assert.equal(
    (await send({ body: notJson, headers: signed(notJson) })).status,
    400
  );
  const noId = JSON.stringify({ event: 'order.paid', data: {} });
  assert.equal((await send({ body: noId, headers: signed(noId) })).status, 400);
  const d = delivery('order.paid', { order: order('ws-mis', 'o-mis') });
  const mismatch = { ...d, headers: signed(d.body, { id: 'evt_someoneelse' }) };
  assert.equal((await send(mismatch)).status, 400);
  assert.equal(await row(d.id), null);
});

test('order.paid is kept for its page and counted once per order', async () => {
  const site = await newSite('ws-sell-paid', 'sell-paid');
  const d = delivery('order.paid', { order: order('ws-sell-paid', 'o-paid') });
  const answer = await send(d);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'recorded');
  const kept = await row(d.id);
  assert.equal(kept?.event, 'order.paid');
  assert.equal(kept?.site_id, site.id);
  assert.equal(kept?.order_id, 'o-paid');
  assert.equal(kept?.seller_id, 'seller-ws-sell-paid');
  assert.equal(kept?.state, null);
  assert.equal(kept?.outcome, 'recorded');
  // Buildbase's time, not when it arrived.
  assert.match(String(kept?.event_at), /^\d{4}-\d\d-\d\dT/);
  // A second event for the same order (say, sent again with a new id)
  // counts the order once.
  await send(
    delivery('order.paid', { order: order('ws-sell-paid', 'o-paid') })
  );
  await send(
    delivery('order.paid', { order: order('ws-sell-paid', 'o-paid-2') })
  );
  assert.deepEqual(await sellingCounts({ DB: db }, 'ws-sell-paid', site.id), {
    paid: 2,
    refunded: 0,
  });
  // The event is in the selling log only, not the billing log.
  assert.equal(await billingRow(d.id), null);
});

test('order.paid notes the page’s first order, once', async () => {
  const site = await newSite('ws-sell-first', 'sell-first');
  const firstOf = async () =>
    (
      await db
        .prepare('SELECT first_order_at AS at FROM sites WHERE id = ?1')
        .bind(site.id)
        .first<{ at: string | null }>()
    )?.at;
  const d = delivery('order.paid', { order: order('ws-sell-first', 'o-1') });
  await send(d);
  const first = await firstOf();
  // The order's own time, as the log keeps it.
  assert.equal(
    new Date(String(first)).getTime(),
    new Date(String((await row(d.id))?.event_at)).getTime()
  );
  await send(d);
  await send(delivery('order.paid', { order: order('ws-sell-first', 'o-2') }));
  assert.equal(await firstOf(), first);
});

test('a former seller’s events still find the site', async () => {
  const site = await newSite('ws-sell-former', 'sell-former');
  await setSeller(db, site.id, 'seller-former');
  await setSeller(db, site.id, 'seller-now');
  const d = delivery('seller.status_changed', {
    sellerId: 'seller-former',
    status: 'active',
  });
  assert.equal((await send(d)).body.outcome, 'recorded');
  assert.equal((await row(d.id))?.site_id, site.id);
});

test('order.refunded keeps full or partial, and a full refund counts', async () => {
  const site = await newSite('ws-sell-refund', 'sell-refund');
  await send(
    delivery('order.paid', { order: order('ws-sell-refund', 'o-r1') })
  );
  await send(
    delivery('order.paid', { order: order('ws-sell-refund', 'o-r2') })
  );
  const partial = delivery('order.refunded', {
    order: order('ws-sell-refund', 'o-r2', {
      paymentStatus: 'partially_refunded',
      refunded: 50,
    }),
    refund: { id: 'r-1', amount: 50, status: 'succeeded' },
  });
  const full = delivery('order.refunded', {
    order: order('ws-sell-refund', 'o-r1', {
      paymentStatus: 'refunded',
      refunded: 100,
    }),
    refund: { id: 'r-2', amount: 100, status: 'succeeded' },
  });
  assert.equal((await send(partial)).status, 200);
  assert.equal((await send(full)).status, 200);
  assert.equal((await row(partial.id))?.state, 'partial');
  assert.equal((await row(full.id))?.state, 'full');
  assert.deepEqual(await sellingCounts({ DB: db }, 'ws-sell-refund', site.id), {
    paid: 2,
    refunded: 1,
  });
});

test('order.disputed at open puts a notice on Home; its close clears it', async () => {
  const site = await newSite('ws-sell-dispute', 'sell-dispute');
  const open = delivery('order.disputed', {
    order: order('ws-sell-dispute', 'o-d1', { dispute: dispute(null) }),
  });
  assert.equal((await send(open)).body.outcome, 'recorded');
  assert.equal((await row(open.id))?.state, 'open');
  let notices = await sellingNotices({ DB: db }, 'ws-sell-dispute', site.id);
  assert.deepEqual(
    notices.disputes.map((one) => one.orderId),
    ['o-d1']
  );
  // A second order disputed: two open.
  await send(
    delivery('order.disputed', {
      order: order('ws-sell-dispute', 'o-d2', { dispute: dispute(null) }),
    })
  );
  assert.equal(
    (await sellingNotices({ DB: db }, 'ws-sell-dispute', site.id)).disputes
      .length,
    2
  );
  // The first closes, won; the second, lost: both notices go.
  const won = delivery('order.disputed', {
    order: order('ws-sell-dispute', 'o-d1', { dispute: dispute('won') }),
  });
  const lost = delivery('order.disputed', {
    order: order('ws-sell-dispute', 'o-d2', {
      dispute: dispute('lost'),
      paymentStatus: 'refunded',
    }),
  });
  await send(won);
  await send(lost);
  assert.equal((await row(won.id))?.state, 'won');
  assert.equal((await row(lost.id))?.state, 'lost');
  notices = await sellingNotices({ DB: db }, 'ws-sell-dispute', site.id);
  assert.deepEqual(notices.disputes, []);
  // Another workspace never sees this page's notices.
  await send(
    delivery('order.disputed', {
      order: order('ws-sell-dispute', 'o-d3', { dispute: dispute(null) }),
    })
  );
  assert.equal(
    (await sellingNotices({ DB: db }, 'ws-sell-dispute', site.id)).disputes
      .length,
    1
  );
  assert.deepEqual(
    (await sellingNotices({ DB: db }, 'ws-someone-else', site.id)).disputes,
    []
  );
});

test('a dispute whose close arrives before its open stays closed', async () => {
  const site = await newSite('ws-sell-order', 'sell-order');
  const t = now();
  await send(
    delivery(
      'order.disputed',
      { order: order('ws-sell-order', 'o-late', { dispute: dispute('won') }) },
      { timestamp: t }
    )
  );
  await send(
    delivery(
      'order.disputed',
      { order: order('ws-sell-order', 'o-late', { dispute: dispute(null) }) },
      { timestamp: t - 600 }
    )
  );
  assert.deepEqual(
    (await sellingNotices({ DB: db }, 'ws-sell-order', site.id)).disputes,
    []
  );
});

test('order.fulfilled is kept and changes no notice or count', async () => {
  const site = await newSite('ws-sell-sent', 'sell-sent');
  const d = delivery('order.fulfilled', {
    order: order('ws-sell-sent', 'o-sent'),
    lineKey: 'l1',
  });
  assert.equal((await send(d)).body.outcome, 'recorded');
  assert.equal((await row(d.id))?.event, 'order.fulfilled');
  assert.equal((await row(d.id))?.state, null);
  assert.deepEqual(await sellingNotices({ DB: db }, 'ws-sell-sent', site.id), {
    disputes: [],
    payoutFailed: null,
  });
  assert.deepEqual(await sellingCounts({ DB: db }, 'ws-sell-sent', site.id), {
    paid: 0,
    refunded: 0,
  });
});

test('payout.failed puts a notice on Home until a later payout is paid', async () => {
  const site = await newSite('ws-sell-payout', 'sell-payout');
  const t = now();
  const failed = delivery('payout.failed', payout('ws-sell-payout', 'po_1'), {
    timestamp: t - 60,
  });
  assert.equal((await send(failed)).body.outcome, 'recorded');
  const kept = await row(failed.id);
  assert.equal(kept?.payout_id, 'po_1');
  assert.equal(kept?.state, 'failed');
  // Stripe's failure message and the amount are not kept.
  assert.ok(
    !Object.values(kept ?? {}).some((value) =>
      String(value).includes('made-up message')
    )
  );
  const notices = await sellingNotices({ DB: db }, 'ws-sell-payout', site.id);
  assert.ok(notices.payoutFailed);
  assert.equal(notices.payoutFailed.at, kept?.event_at);
  // An older paid payout doesn't clear it.
  await send(
    delivery('payout.paid', payout('ws-sell-payout', 'po_0'), {
      timestamp: t - 3600,
    })
  );
  assert.ok(
    (await sellingNotices({ DB: db }, 'ws-sell-payout', site.id)).payoutFailed
  );
  // A later one does.
  const paid = delivery('payout.paid', payout('ws-sell-payout', 'po_2'), {
    timestamp: t,
  });
  await send(paid);
  assert.equal((await row(paid.id))?.state, 'paid');
  assert.equal(
    (await sellingNotices({ DB: db }, 'ws-sell-payout', site.id)).payoutFailed,
    null
  );
});

test('seller.status_changed is kept for the page whose seller is known', async () => {
  const site = await newSite('ws-sell-seller', 'sell-seller');
  // Nothing keeps the seller id yet: no page matches, nothing breaks.
  const unknown = delivery('seller.status_changed', {
    sellerId: 'seller-unknown',
    previousStatus: 'active',
    status: 'paused',
    reason: 'paused',
  });
  const first = await send(unknown);
  assert.equal(first.status, 200);
  assert.equal(first.body.outcome, 'no-site');
  assert.equal((await row(unknown.id))?.site_id, null);
  // Once the page keeps its seller (the team's pause does, pause-seller.ts).
  await db
    .prepare('UPDATE sites SET seller_ref = ?1 WHERE id = ?2')
    .bind('seller-known', site.id)
    .run();
  const known = delivery('seller.status_changed', {
    sellerId: 'seller-known',
    previousStatus: 'in_review',
    status: 'active',
    reason: 'stripe_account_updated',
  });
  assert.equal((await send(known)).body.outcome, 'recorded');
  const kept = await row(known.id);
  assert.equal(kept?.site_id, site.id);
  assert.equal(kept?.seller_id, 'seller-known');
  assert.equal(kept?.state, 'active');
  // A status that isn't one plain word is kept as none.
  const odd = delivery('seller.status_changed', {
    sellerId: 'seller-known',
    status: 'Active; DROP TABLE',
    reason: 'resumed',
  });
  assert.equal((await send(odd)).status, 200);
  assert.equal((await row(odd.id))?.state, null);
});

test('an order is matched by its item when its seller is not a workspace', async () => {
  const site = await newSite('ws-sell-item', 'sell-item');
  await db
    .prepare(
      `INSERT INTO sale_confirmations
       (id, site_id, block_id, item_id, variant_id, price_id, amount, currency,
        type_key, fee_rule_hash, terms_version, user_id)
       VALUES ('conf-item', ?1, 'block-1', 'item-by-item', 'v1', 'p1', 100,
        'usd', 'download', ?2, 'v1', 'creator-1')`
    )
    .bind(site.id, 'a'.repeat(64))
    .run();
  const d = delivery('order.paid', {
    order: order('ws-sell-item', 'o-item', {
      seller: { id: 'seller-x', subject: { type: 'user', id: 'u-1' } },
      lines: [{ lineKey: 'l1', itemId: 'item-by-item' }],
    }),
  });
  assert.equal((await send(d)).body.outcome, 'recorded');
  assert.equal((await row(d.id))?.site_id, site.id);
});

test('an event for no Levuche page answers 200, is kept as no-site and logged', async () => {
  const d = delivery('order.disputed', {
    order: order('ws-no-such-page', 'o-nobody', { dispute: dispute(null) }),
  });
  const { value, lines } = await capture(() => send(d));
  assert.equal(value.status, 200);
  assert.equal(value.body.outcome, 'no-site');
  assert.equal((await row(d.id))?.outcome, 'no-site');
  assert.ok(
    lines.some(
      (line) =>
        line.includes('Buildbase selling event') && line.includes('no-site')
    )
  );
});

test('a known event with a broken body is kept as no-site, never a crash', async () => {
  for (const data of [
    'not an object',
    null,
    [],
    { order: 'not an object' },
    { order: { _id: 42, seller: [], lines: 'none', dispute: 'odd' } },
    { payout: { id: { nested: true } } },
  ]) {
    const name = 'payout' in Object(data) ? 'payout.failed' : 'order.disputed';
    const d = delivery(name, data);
    const answer = await send(d);
    assert.equal(answer.status, 200, JSON.stringify(data));
    assert.equal(answer.body.outcome, 'no-site');
    const kept = await row(d.id);
    assert.equal(kept?.order_id, null);
    assert.equal(kept?.payout_id, null);
  }
});

test('a replayed event changes nothing', async () => {
  const site = await newSite('ws-sell-replay', 'sell-replay');
  const d = delivery('order.disputed', {
    order: order('ws-sell-replay', 'o-replay', { dispute: dispute(null) }),
  });
  assert.equal((await send(d)).body.outcome, 'recorded');
  // The same delivery again, and again signed afresh (a retry).
  const again = await send(d);
  assert.deepEqual(again.body, { received: true, duplicate: true });
  const retry = await send({
    body: d.body,
    headers: signed(d.body, { id: d.id }),
  });
  assert.equal(retry.body.duplicate, true);
  const { n } = (await db
    .prepare('SELECT count(*) AS n FROM selling_events WHERE event_id = ?1')
    .bind(d.id)
    .first<{ n: number }>())!;
  assert.equal(n, 1);
  // Two at once: one is kept, the other answers duplicate.
  const twin = delivery('order.paid', {
    order: order('ws-sell-replay', 'o-twin'),
  });
  const both = await Promise.all([send(twin), send(twin)]);
  assert.ok(both.every((one) => one.status === 200));
  assert.equal(
    (
      await db
        .prepare('SELECT count(*) AS n FROM selling_events WHERE event_id = ?1')
        .bind(twin.id)
        .first<{ n: number }>()
    )?.n,
    1
  );
  assert.equal(
    (await sellingNotices({ DB: db }, 'ws-sell-replay', site.id)).disputes
      .length,
    1
  );
});

test('the buyer’s name and email are never kept or logged', async () => {
  await newSite('ws-sell-buyer', 'sell-buyer');
  const events = [
    delivery('order.paid', { order: order('ws-sell-buyer', 'o-buyer') }),
    delivery('order.refunded', {
      order: order('ws-sell-buyer', 'o-buyer', { paymentStatus: 'refunded' }),
      refund: { id: 'r-b', amount: 100 },
    }),
    delivery('order.disputed', {
      order: order('ws-sell-buyer', 'o-buyer', { dispute: dispute(null) }),
    }),
    delivery('order.fulfilled', {
      order: order('ws-sell-buyer', 'o-buyer'),
      lineKey: 'l1',
    }),
  ];
  const { lines } = await capture(async () => {
    for (const d of events) assert.equal((await send(d)).status, 200);
  });
  for (const d of events) {
    const kept = JSON.stringify(await row(d.id));
    assert.ok(!kept.includes(BUYER_EMAIL), kept);
    assert.ok(!kept.includes(BUYER_NAME), kept);
    assert.ok(!kept.includes('@'), kept);
  }
  for (const line of lines) {
    assert.ok(!line.includes(BUYER_EMAIL), line);
    assert.ok(!line.includes(BUYER_NAME), line);
  }
});

test('the selling log is insert-only', async () => {
  const d = delivery('order.paid', { order: order('ws-nobody', 'o-io') });
  await send(d);
  await assert.rejects(
    db
      .prepare("UPDATE selling_events SET state = 'x' WHERE event_id = ?1")
      .bind(d.id)
      .run(),
    /insert-only/
  );
  await assert.rejects(
    db
      .prepare('DELETE FROM selling_events WHERE event_id = ?1')
      .bind(d.id)
      .run(),
    /insert-only/
  );
});

test('an event the app does not take still goes to the billing log as ignored', async () => {
  const d = delivery('order.shipped', { order: order('ws-nobody', 'o-ship') });
  const answer = await send(d);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'ignored');
  assert.equal(await row(d.id), null);
  assert.equal((await billingRow(d.id))?.outcome, 'ignored');
});

test('readSellingEvent reads only ids and states it trusts', () => {
  assert.equal(readSellingEvent(null), null);
  assert.equal(readSellingEvent({ id: 'evt_x', event: 'addon.revoked' }), null);
  assert.equal(readSellingEvent({ id: 'nope', event: 'order.paid' }), null);
  const read = readSellingEvent({
    id: 'evt_read',
    event: 'order.disputed',
    timestamp: 1767225600,
    data: {
      order: {
        _id: 'o-1',
        buyer: { email: BUYER_EMAIL, name: BUYER_NAME },
        seller: { id: 's-1', subject: { type: 'workspace', id: 'ws-1' } },
        lines: [{ itemId: 'i-1' }, { itemId: 'bad id with spaces' }],
        dispute: { outcome: 'lost' },
      },
    },
  });
  assert.deepEqual(read, {
    id: 'evt_read',
    name: 'order.disputed',
    at: '2026-01-01T00:00:00.000Z',
    orderId: 'o-1',
    payoutId: null,
    sellerId: 's-1',
    workspaceId: 'ws-1',
    itemIds: ['i-1'],
    state: 'lost',
  });
});

test('a membership’s events and money given back go to the member’s part', async () => {
  const told: string[] = [];
  const take = (d: { body: string; headers: Headers }) =>
    handleBuildbaseWebhook({
      body: d.body,
      headers: d.headers,
      secret: SECRET,
      env: { DB: db },
      catalog: async () => [],
      onMemberEvent: async (parsed) => {
        told.push((parsed as { event: string }).event);
        throw new Error('only its own problem');
      },
    });
  const renewed = delivery('item_subscription.renewed', { subscription: {} });
  assert.equal((await take(renewed)).status, 200);
  for (const event of ['order.refunded', 'order.disputed', 'order.paid'])
    assert.equal(
      (await take(delivery(event, { order: order('ws-none', 'o-member') })))
        .status,
      200
    );
  // Nothing reaches it with a wrong signature.
  assert.equal(
    (await take({ ...renewed, headers: signed(renewed.body, { secret: 'x' }) }))
      .status,
    401
  );
  assert.deepEqual(told, [
    'item_subscription.renewed',
    'order.refunded',
    'order.disputed',
  ]);
  // A membership's event isn't logged as one of the page's sales.
  assert.equal(await row(renewed.id), null);
});
