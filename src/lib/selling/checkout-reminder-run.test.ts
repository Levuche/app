// The one reminder of a checkout left unpaid (#279) against a local D1 with
// the real migrations and a made-up Buildbase: nothing here reaches a real
// address. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { siteStore } from '../db.ts';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { stopEmails, stopLinkSite } from './buyer-email-store.ts';
import { DAY_MS } from './buyer-emails.ts';
import {
  REMIND_AFTER_MS,
  runCheckoutReminders,
} from './checkout-reminder-run.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-reminders-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
const WORKSPACE = 'a'.repeat(24);
const id = (n: number) => n.toString(16).padStart(24, '0');
const ITEM = id(900);
const TICKED = new Date('2026-12-10T12:00:00.000Z');
const later = (ms: number) => new Date(TICKED.getTime() + ms);
const DUE = later(REMIND_AFTER_MS);
const LEGAL = JSON.stringify({
  contact: { email: 'seller@example.com', address: '1 Test Street' },
});
let siteId = '';
let orders = 0;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
  const site = await siteStore(db, { workspaceId: WORKSPACE }).create(
    'reminds'
  );
  assert.ok(site);
  siteId = site.id;
  // One version is live, with the product on sale in section b1.
  await db.batch([
    db
      .prepare(
        `INSERT INTO versions (site_id, number, snapshot, published_by)
         VALUES (?1, 1, '{}', 'u')`
      )
      .bind(siteId),
    db
      .prepare(
        `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
         variant_id, price_id, amount, currency, type_key, fee_rule_hash,
         terms_version, user_id)
         VALUES ('press', ?1, 'b1', ?2, 'v', 'p', 500, 'usd', 'download',
         ?3, '1', 'u')`
      )
      .bind(siteId, ITEM, 'a'.repeat(64)),
    db
      .prepare(`INSERT INTO version_sales VALUES (?1, 1, 'press')`)
      .bind(siteId),
  ]);
});

beforeEach(async () => {
  await db.batch([
    db.prepare('DELETE FROM checkout_reminders'),
    db.prepare('DELETE FROM buyer_email_stops'),
  ]);
  await db.batch([
    db.prepare(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`),
    db
      .prepare(
        `UPDATE sites SET status = 'live', live_version = 1,
         selling_allowed = 1, legal = ?1`
      )
      .bind(LEGAL),
  ]);
  // Yeses can't be deleted, so what earlier tests ticked is ended.
  await db
    .prepare(
      `INSERT INTO checkout_reminders (order_id, id, site_id, asked_at, status)
       SELECT order_id, lower(hex(randomblob(16))), site_id, consented_at,
       'skipped' FROM buyer_consents`
    )
    .run();
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

/** A buyer ticks the box and goes on to pay; the order's id. */
async function ticks(at = TICKED, kind = 'checkout-reminder') {
  orders += 1;
  await db
    .prepare(
      `INSERT INTO buyer_consents (id, order_id, site_id, block_id, item_id,
       kind, wording_version, consented_at)
       VALUES (?1, ?2, ?3, 'b1', ?4, ?5, '1', ?6)`
    )
    .bind(crypto.randomUUID(), id(orders), siteId, ITEM, kind, at.toISOString())
    .run();
  return id(orders);
}

interface Sent {
  to: string;
  subject: string;
  text: string;
  key: string;
  fromName?: string;
  replyTo?: string;
  unsubscribeUrl?: string;
}

function buildbase({
  order = {},
  bought = [],
  status = { order: 200, bought: 200, send: 202 },
}: {
  order?: Record<string, unknown>;
  bought?: unknown[];
  status?: { order?: number; bought?: number; send?: number };
} = {}) {
  const sent: Sent[] = [];
  const fetchFn = (async (given: string, init?: RequestInit) => {
    const url = new URL(given);
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers.authorization, 'Bearer org:secret');
    if (url.pathname.endsWith('/commerce/buyers/orders')) {
      assert.equal(url.searchParams.get('sellerId'), WORKSPACE);
      return Response.json({ docs: bought }, { status: status.bought ?? 200 });
    }
    if (url.pathname.includes('/commerce/orders/'))
      return Response.json(
        {
          _id: url.pathname.split('/').at(-1),
          checkout: 'expired',
          paymentStatus: 'unpaid',
          buyer: { type: 'guest', email: 'buyer@example.com' },
          seller: {
            displayName: 'Test seller',
            subject: { type: 'workspace', id: WORKSPACE },
          },
          lines: [{ itemId: ITEM, itemTitle: 'Test wallpapers' }],
          ...order,
        },
        { status: status.order ?? 200 }
      );
    assert.ok(url.pathname.endsWith('/emails/send'));
    const body = JSON.parse(String(init?.body));
    const code = status.send ?? 202;
    if (code < 300)
      sent.push({
        ...body,
        to: body.to.email,
        key: headers['idempotency-key'],
      });
    return Response.json({}, { status: code });
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const run = (
  fetchFn: typeof fetch,
  over: Partial<Parameters<typeof runCheckoutReminders>[1]> = {}
) =>
  runCheckoutReminders(
    { DB: db },
    {
      on: true,
      config: { serverUrl: 'https://api.example', token: 'org:secret' },
      appUrl: 'https://app.example',
      perDay: 1000,
      pageBase: (handle) => `https://${handle}.levuche.page`,
      now: DUE,
      fetchFn,
      ...over,
    }
  );

const quietly = async <T>(work: () => Promise<T>) => {
  const kept = console.error;
  const lines: string[] = [];
  console.error = (...args: unknown[]) => lines.push(args.join(' '));
  try {
    return { value: await work(), lines };
  } finally {
    console.error = kept;
  }
};

test('a buyer who ticked and didn’t pay gets one reminder, a day later', async () => {
  await ticks();
  const { sent, fetchFn } = buildbase();
  await run(fetchFn, { now: later(REMIND_AFTER_MS - 1000) });
  assert.equal(sent.length, 0);

  assert.deepEqual(await run(fetchFn, { oneClick: true }), {
    sent: 1,
    skipped: 0,
    failed: 0,
  });
  const [mail] = sent;
  assert.equal(mail.to, 'buyer@example.com');
  assert.equal(mail.subject, 'You didn’t finish buying Test wallpapers');
  assert.equal(mail.fromName, 'Test seller via Levuche');
  assert.equal(mail.replyTo, 'seller@example.com');
  // Back to our own buy page, never a payment page.
  assert.ok(mail.text.includes('https://reminds.levuche.page/buy/b1'));
  assert.ok(mail.text.includes('you asked for one reminder'));
  assert.ok(mail.text.includes('1 Test Street'));
  assert.match(
    String(mail.unsubscribeUrl),
    /^https:\/\/app\.example\/stop-emails\/[a-f0-9]{32}\/now$/
  );

  await run(fetchFn, { now: later(2 * DAY_MS) });
  assert.equal(sent.length, 1);
  const { results } = await db
    .prepare('SELECT * FROM checkout_reminders')
    .all();
  assert.doesNotMatch(JSON.stringify(results), /buyer@/);
});

test('without the tick, nothing is ever sent', async () => {
  await ticks(TICKED, 'seller-news');
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  assert.equal(sent.length, 0);
});

test('nobody who paid, bought it since or left the seller’s page is reminded', async () => {
  for (const given of [
    { order: { paymentStatus: 'paid', checkout: 'complete' } },
    { order: { paymentStatus: 'refunded', checkout: 'complete' } },
    { order: { buyer: { type: 'guest', email: null } } },
    {
      order: { seller: { subject: { type: 'workspace', id: 'c'.repeat(24) } } },
    },
    // Paid for something else after the tick.
    { bought: [{ paidAt: later(1000).toISOString(), lines: [] }] },
    // Had this product already.
    { bought: [{ paidAt: '2026-01-01', lines: [{ itemId: ITEM }] }] },
  ]) {
    await ticks();
    const { sent, fetchFn } = buildbase(given);
    assert.equal((await run(fetchFn)).skipped, 1, JSON.stringify(given));
    assert.equal(sent.length, 0);
  }
  // Something else, bought before: still reminded of this one.
  await ticks();
  const { sent, fetchFn } = buildbase({
    bought: [{ paidAt: '2026-01-01', lines: [{ itemId: id(901) }] }],
  });
  await run(fetchFn);
  assert.equal(sent.length, 1);
});

test('one that’s still being paid waits, and one too old is never sent', async () => {
  await ticks();
  const open = buildbase({ order: { checkout: 'open' } });
  assert.deepEqual(await run(open.fetchFn), { sent: 0, skipped: 0, failed: 0 });
  const { sent, fetchFn } = buildbase();
  await run(fetchFn, { now: later(2 * DAY_MS) });
  assert.equal(sent.length, 1);

  await ticks();
  await run(fetchFn, { now: later(5 * DAY_MS) });
  assert.equal(sent.length, 1);
});

test('one address gets one reminder from a page in 30 days', async () => {
  await ticks();
  await ticks(later(60_000));
  const { sent, fetchFn } = buildbase();
  const result = await run(fetchFn, { now: later(REMIND_AFTER_MS + 60_000) });
  assert.deepEqual(result, { sent: 1, skipped: 1, failed: 0 });
  assert.equal(sent.length, 1);
});

test('its stop link ends the page’s emails, and a stop ends reminders', async () => {
  await ticks();
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  const code = /stop-emails\/([a-f0-9]{32})/.exec(sent[0].text)?.[1] ?? '';
  assert.deepEqual(await stopLinkSite(db, code), {
    seller: 'Test seller',
    signupId: null,
    stopped: 0,
  });
  assert.equal(await stopEmails(db, code, later(40 * DAY_MS)), true);
  assert.equal((await stopLinkSite(db, code))?.stopped, 1);

  // Ticked before the stop: nothing goes.
  await ticks(later(39 * DAY_MS));
  assert.equal(
    (await run(fetchFn, { now: later(40 * DAY_MS + 1000) })).skipped,
    1
  );
  // Ticked again after it: they asked for this one.
  await ticks(later(41 * DAY_MS));
  await run(fetchFn, { now: later(42 * DAY_MS) });
  assert.equal(sent.length, 2);
});

test('nothing goes while a switch is off, or the page can’t sell it', async () => {
  await ticks();
  const { sent, fetchFn } = buildbase();
  assert.equal((await run(fetchFn, { on: false })).ended, 'off');
  assert.equal((await run(fetchFn, { config: null })).ended, 'no-key');
  assert.equal((await run(fetchFn, { perDay: 0 })).ended, 'day-limit');
  await db.prepare('UPDATE ops_flags SET value = 0').run();
  assert.equal((await run(fetchFn)).ended, 'kill-switch');
  await db.prepare('UPDATE ops_flags SET value = 1').run();
  for (const off of [
    `status = 'offline'`,
    'selling_allowed = 0',
    `legal = '{"contact":{"email":"seller@example.com"}}'`,
    // A version that doesn't sell it any more.
    'live_version = NULL',
  ]) {
    await ticks();
    await db.prepare(`UPDATE sites SET ${off}`).run();
    assert.ok((await run(fetchFn)).skipped >= 1, off);
    await db
      .prepare(
        `UPDATE sites SET status = 'live', live_version = 1,
         selling_allowed = 1, legal = ?1`
      )
      .bind(LEGAL)
      .run();
  }
  assert.equal(sent.length, 0);
});

test('what can’t be read is tried again, never guessed', async () => {
  await ticks();
  // The key may not read a buyer's orders: ended, with no try used up.
  const refused = buildbase({ status: { bought: 403 } });
  const { value, lines } = await quietly(() => run(refused.fetchFn));
  assert.equal(value.ended, 'buyer-orders-403');
  assert.doesNotMatch(lines.join(), /buyer@/);
  const busy = buildbase({ status: { send: 503 } });
  await run(busy.fetchFn);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  assert.equal(sent.length, 1);

  await ticks(later(40 * DAY_MS));
  for (let n = 0; n < 3; n += 1)
    await run(busy.fetchFn, { now: later(41 * DAY_MS + n * 1000) });
  const failed = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM checkout_reminders WHERE status = 'failed'`
    )
    .first<{ n: number }>();
  assert.equal(failed?.n, 1);
});
