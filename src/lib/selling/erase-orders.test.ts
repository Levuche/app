// Forgetting a buyer Buildbase erased (app#1572): what goes and what stays,
// through the signed webhook, against a local D1 with the real migrations.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { handleBuildbaseWebhook } from '../billing-events.ts';
import { siteStore } from '../db.ts';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { buyerEmailStore } from './buyer-email-store.ts';
import { sellingDb } from './db.ts';
import { eraseOrders, readErasure } from './erase-orders.ts';
import { recordBuyerConsent } from './records.ts';
import { serviceOrderStore } from './service-orders.ts';
import { tipMessageStore } from './tips.ts';

type Databases = { DB: D1Database; LEARNING_DB: D1Database };
const dir = mkdtempSync(join(tmpdir(), 'levuche-erase-orders-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<Databases>>>;
let env: Databases;
let selling: D1Database;
let siteId: string;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<Databases>({
    persist: { path: join(dir, 'v3') },
  });
  env = { DB: groupedD1(proxy.env.DB), LEARNING_DB: proxy.env.LEARNING_DB };
  selling = sellingDb(env);
  const site = await siteStore(env.DB, { workspaceId: 'ws-erase' }).create(
    'erase'
  );
  assert.ok(site);
  siteId = site.id;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

// A made-up secret and made-up words, to look for in every table after.
const SECRET = 'test-signing-secret';
const MARK = 'violet-otter-91';

let made = 0;
const newOrder = () => (made += 1).toString(16).padStart(24, '0');

/** The files bucket: what it was asked to delete, or a refusal. */
function bucket(refuse = false) {
  const deleted: string[] = [];
  return {
    deleted,
    delete: async (keys: string | string[]) => {
      if (refuse) throw new Error('R2 is down');
      deleted.push(...[keys].flat());
    },
  };
}

/** Everything one buyer can leave behind with an order. */
async function buyerWith(orderId: string, { paid = true } = {}) {
  await recordBuyerConsent(env, {
    orderId,
    siteId,
    sellerId: null,
    blockId: 'b1',
    itemId: newOrder(),
    kind: 'seller-news',
    wordingVersion: '1',
    text: 'Yes, please.',
  });
  await tipMessageStore(selling).save(siteId, orderId, `Hi ${MARK}`, null);
  const orders = serviceOrderStore(selling);
  await orders.start({
    siteId,
    sellerId: null,
    orderId,
    blockId: 'b1',
    title: 'A made-up portrait',
    package: null,
    deliveryDays: 7,
    orderToken: `token-${MARK}`,
    answers: [{ key: 'brief', question: 'Who?', answer: `My ${MARK}` }],
  });
  const queued = await buyerEmailStore(selling, siteId).queue({
    sentBy: 'u1',
    sellerId: null,
    seller: 'Test seller',
    email: { subject: 'News', body: 'Hello' },
    itemId: null,
    audience: 'everyone',
    people: [{ orderId, yesAt: '2026-12-01', itemIds: [] }],
  });
  assert.ok('id' in queued, JSON.stringify(queued));
  // Its next email isn't refused for coming too soon.
  await selling
    .prepare("UPDATE buyer_emails SET created_at = '2026-01-01T00:00:00.000Z'")
    .run();
  await selling
    .prepare(
      `INSERT INTO checkout_reminders (order_id, id, site_id, email_key, asked_at)
       VALUES (?1, ?2, ?3, ?4, '2026-12-01T00:00:00.000Z')`
    )
    .bind(orderId, orderId.padStart(32, '0'), siteId, 'a'.repeat(64))
    .run();
  if (!paid) return;
  const order = await orders.read(siteId, orderId);
  assert.ok(order);
  await orders.paid(order, new Date('2026-12-02'));
  await orders.started(orderId, `Starting for ${MARK}`);
  await orders.delivered(orderId, {
    note: `Here you are, ${MARK}`,
    link: `https://example.com/${MARK}`,
    file: {
      id: `file-${orderId}`,
      name: `${MARK}.png`,
      type: 'image/png',
      bytes: 12,
    },
  });
}

const rows = async (table: string, orderId: string) =>
  (
    await selling
      .prepare(`SELECT * FROM ${table} WHERE order_id = ?1`)
      .bind(orderId)
      .all<Record<string, unknown>>()
  ).results;

const erasure = (id: string) =>
  selling
    .prepare('SELECT * FROM buyer_erasures WHERE id = ?1')
    .bind(id)
    .first<Record<string, unknown>>();

let events = 0;
/** `buyer.erased` as Buildbase sends it, signed. */
function send(
  data: unknown,
  files: ReturnType<typeof bucket> | null,
  secret = SECRET
) {
  const id = `evt_erased${Date.now()}${(events += 1)}`;
  const at = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    id,
    event: 'buyer.erased',
    timestamp: at,
    data,
  });
  return handleBuildbaseWebhook({
    body,
    headers: new Headers({
      'x-buildbase-signature': `sha256=${createHmac('sha256', secret)
        .update(`${at}.${body}`)
        .digest('hex')}`,
      'x-buildbase-timestamp': String(at),
      'x-buildbase-event-id': id,
    }),
    secret: SECRET,
    env,
    catalog: async () => [],
    ...(files ? { files: async () => files } : {}),
  });
}

/** Runs `fn` with the console kept, and answers what it wrote there. */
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

const part = (runId: string, orderIds: string[], number = 1) => ({
  runId,
  part: number,
  parts: 1,
  orderIds,
  sellerIds: ['seller-1'],
});

test('an erased buyer’s words, file, link and token go; the proof stays', async () => {
  const theirs = newOrder();
  const other = newOrder();
  await buyerWith(theirs);
  await buyerWith(other);
  const files = bucket();
  const { value, lines } = await capture(() =>
    send(part('run1', [theirs]), files)
  );
  assert.deepEqual(value, { status: 200, body: { received: true } });
  assert.deepEqual(files.deleted, [`service-files/file-${theirs}`]);

  for (const table of [
    'tip_messages',
    'order_answers',
    'buyer_email_recipients',
  ])
    assert.equal((await rows(table, theirs)).length, 0, table);
  const [order] = await rows('service_orders', theirs);
  for (const column of [
    'start_note',
    'delivery_note',
    'decline_note',
    'delivery_link',
    'file_id',
    'file_name',
    'file_type',
    'file_bytes',
    'order_token',
  ])
    assert.equal(order[column], null, column);
  // The sale itself still reads right.
  assert.equal(order.title, 'A made-up portrait');
  assert.ok(order.paid_at && order.delivered_at);
  assert.equal((await rows('buyer_consents', theirs)).length, 1);
  // The row stays, so it isn't made again from the yes above.
  const [reminder] = await rows('checkout_reminders', theirs);
  assert.equal(reminder.status, 'skipped');
  assert.equal(reminder.email_key, null);

  // The mark is in no column of any row about this order.
  for (const table of [
    'buyer_consents',
    'service_orders',
    'checkout_reminders',
    'service_mails',
  ])
    assert.doesNotMatch(JSON.stringify(await rows(table, theirs)), /otter/);

  // Another buyer's order is untouched.
  for (const table of [
    'tip_messages',
    'order_answers',
    'buyer_email_recipients',
  ])
    assert.equal((await rows(table, other)).length, 1, table);
  const [kept] = await rows('service_orders', other);
  assert.equal(kept.file_id, `file-${other}`);
  assert.equal(kept.order_token, `token-${MARK}`);
  assert.equal((await rows('checkout_reminders', other))[0].status, 'waiting');

  const done = await erasure('run1-1');
  assert.equal(done?.orders, 1);
  assert.equal(done?.heard_by, 'event');
  // The log says how many, never which.
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], new RegExp(theirs));
});

test('the same part again changes nothing; the next part is its own', async () => {
  const first = newOrder();
  const second = newOrder();
  await buyerWith(first);
  await buyerWith(second);
  const files = bucket();
  await capture(() => send(part('run2', [first], 1), files));
  const again = await capture(() => send(part('run2', [first], 1), files));
  assert.deepEqual(again.value, {
    status: 200,
    body: { received: true, duplicate: true },
  });
  assert.equal(files.deleted.length, 1);
  assert.equal((await rows('tip_messages', second)).length, 1);
  await capture(() => send(part('run2', [second], 2), files));
  assert.equal((await rows('tip_messages', second)).length, 0);
  assert.ok(await erasure('run2-2'));
});

test('when the file can’t be deleted nothing says it was, and the next try finishes', async () => {
  const order = newOrder();
  await buyerWith(order);
  const down = await capture(() => send(part('run3', [order]), bucket(true)));
  assert.equal(down.value.status, 500);
  assert.equal(await erasure('run3-1'), null);
  // The row still says where the file is.
  assert.equal(
    (await rows('service_orders', order))[0].file_id,
    `file-${order}`
  );
  const files = bucket();
  assert.equal(
    (await capture(() => send(part('run3', [order]), files))).value.status,
    200
  );
  assert.deepEqual(files.deleted, [`service-files/file-${order}`]);
  assert.ok(await erasure('run3-1'));
});

test('a part heard of twice at once leaves one row', async () => {
  const order = newOrder();
  await buyerWith(order);
  const data = readErasure(part('run4', [order]));
  assert.ok(data);
  await Promise.all([
    eraseOrders(env, bucket(), data, 'event'),
    eraseOrders(env, bucket(), data, 'list'),
  ]);
  const { results } = await selling
    .prepare("SELECT id FROM buyer_erasures WHERE id = 'run4-1'")
    .all();
  assert.equal(results.length, 1);
});

test('a checkout nobody paid keeps its token, for the nightly job to end it', async () => {
  const order = newOrder();
  await buyerWith(order, { paid: false });
  await capture(() => send(part('run5', [order]), bucket()));
  assert.equal((await rows('order_answers', order)).length, 0);
  assert.equal(
    (await rows('service_orders', order))[0].order_token,
    `token-${MARK}`
  );
});

test('orders Levuche keeps nothing about are done too, with no file to delete', async () => {
  const files = bucket();
  const { value } = await capture(() =>
    send(part('run6', [newOrder(), newOrder()]), files)
  );
  assert.equal(value.status, 200);
  assert.deepEqual(files.deleted, []);
  assert.equal((await erasure('run6-1'))?.orders, 2);
});

test('a wrong signature or a part that can’t be read erases nothing', async () => {
  const order = newOrder();
  await buyerWith(order);
  const files = bucket();
  assert.equal(
    (await send(part('run7', [order]), files, 'another-secret')).status,
    401
  );
  for (const bad of [
    null,
    {},
    { ...part('run7', [order]), runId: '' },
    { ...part('run7', [order]), part: '1' },
    { ...part('run7', [order]), orderIds: order },
    // One id that can't be read: not half the part.
    part('run7', [order, `${MARK}@example.com`]),
    part(
      'run7',
      Array.from({ length: 501 }, () => order)
    ),
  ])
    assert.equal((await send(bad, files)).status, 400, JSON.stringify(bad));
  // No bucket to delete from: Buildbase sends it again.
  assert.equal(
    (await capture(() => send(part('run7', [order]), null))).value.status,
    500
  );
  assert.equal(await erasure('run7-1'), null);
  assert.equal((await rows('tip_messages', order)).length, 1);
  assert.deepEqual(files.deleted, []);
});
