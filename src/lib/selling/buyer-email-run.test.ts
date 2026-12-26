// Queuing, sending and stopping emails to buyers (#279) against a local D1
// with the real migrations and a made-up Buildbase: nothing here reaches a
// real address. Run with `npm test`.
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
import { outcomeOf, runBuyerEmails } from './buyer-email-run.ts';
import {
  buyerEmailStore,
  stopEmails,
  stopLinkSite,
} from './buyer-email-store.ts';
import { oneClickStop, RUN_MAX, UNDO_MS } from './buyer-emails.ts';
import { recordBuyerConsent } from './records.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-buyer-emails-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const WORKSPACE = 'a'.repeat(24);
const id = (n: number) => n.toString(16).padStart(24, '0');
const DAY = 86_400_000;
const NOON = new Date('2026-12-10T12:00:00.000Z');
const later = (ms: number) => new Date(NOON.getTime() + ms);
const SENDS = later(UNDO_MS);
const YES = '2026-12-01T00:00:00.000Z';
let siteId = '';
let othersId = '';

const LEGAL = JSON.stringify({
  contact: { email: 'seller@example.com', address: '1 Test Street' },
});

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = groupedD1(proxy.env.DB);
  const mine = await siteStore(db, { workspaceId: WORKSPACE }).create('writes');
  const others = await siteStore(db, {
    workspaceId: 'b'.repeat(24),
  }).create('others');
  assert.ok(mine && others);
  siteId = mine.id;
  othersId = others.id;
});

beforeEach(async () => {
  await db.batch([
    db.prepare('DELETE FROM buyer_email_recipients'),
    db.prepare('DELETE FROM buyer_emails'),
    db.prepare('DELETE FROM buyer_email_stops'),
  ]);
  await db.batch([
    db.prepare(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`),
    db
      .prepare(
        `UPDATE sites SET status = 'live', selling_allowed = 1, legal = ?1`
      )
      .bind(LEGAL),
  ]);
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const people = (count: number) =>
  Array.from({ length: count }, (_, n) => ({
    orderId: id(n + 1),
    yesAt: YES,
    itemIds: [],
  }));

const queue = (count = 2, now = NOON, site = siteId) =>
  buyerEmailStore(db, site).queue(
    {
      sentBy: 'u1',
      sellerId: null,
      seller: 'Test seller',
      email: { subject: 'News', body: 'Hello' },
      itemId: null,
      audience: 'everyone',
      people: people(count),
    },
    now
  );

type Sent = {
  to: string;
  key: string;
  text: string;
  fromName?: string;
  replyTo?: string;
  unsubscribeUrl?: string;
};

/** A Buildbase with order n bought by buyer<n>@example.com. */
function buildbase({
  order = {},
  send = () => new Response('{}', { status: 202 }),
  orders = 200,
}: {
  order?: Record<string, unknown>;
  send?: (to: string) => Response;
  orders?: number;
} = {}) {
  const sent: Sent[] = [];
  const fetchFn = (async (url: string, init?: RequestInit) => {
    const headers = init?.headers as Record<string, string>;
    assert.equal(headers.authorization, 'Bearer org:secret');
    const read = /\/api\/v1\/server\/commerce\/orders\/([a-f0-9]{24})$/.exec(
      url
    );
    if (read)
      return Response.json(
        {
          _id: read[1],
          checkout: 'complete',
          paymentStatus: 'paid',
          currency: 'usd',
          total: 500,
          refunded: 0,
          dispute: null,
          buyer: {
            type: 'guest',
            email: `buyer${Number.parseInt(read[1], 16)}@example.com`,
          },
          seller: { subject: { type: 'workspace', id: WORKSPACE } },
          lines: [],
          paidAt: YES,
          createdAt: YES,
          ...order,
        },
        { status: orders }
      );
    assert.match(url, /\/api\/v1\/server\/emails\/send$/);
    const body = JSON.parse(String(init?.body));
    const answer = send(body.to.email);
    if (answer.ok)
      sent.push({
        to: body.to.email,
        key: headers['idempotency-key'],
        text: body.text,
        fromName: body.fromName,
        replyTo: body.replyTo,
        unsubscribeUrl: body.unsubscribeUrl,
      });
    return answer;
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
}

const run = (
  fetchFn: typeof fetch,
  over: Partial<Parameters<typeof runBuyerEmails>[1]> = {}
) =>
  runBuyerEmails(
    { DB: db },
    {
      on: true,
      config: { serverUrl: 'https://api.example', token: 'org:secret' },
      appUrl: 'https://app.example',
      perDay: 1000,
      now: SENDS,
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

const listed = async (site = siteId) =>
  (await buyerEmailStore(db, site).list())[0];

test('an email waits for its few minutes, then goes once to each buyer', async () => {
  await queue(2);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn, { now: later(UNDO_MS - 1000) });
  assert.equal(sent.length, 0);
  assert.equal((await listed()).status, 'queued');

  assert.deepEqual(await run(fetchFn), { sent: 2, skipped: 0, failed: 0 });
  assert.deepEqual(sent.map((one) => one.to).sort(), [
    'buyer1@example.com',
    'buyer2@example.com',
  ]);
  assert.equal(new Set(sent.map((one) => one.key)).size, 2);
  // Each under the seller's name, with replies to the seller.
  for (const { fromName, replyTo } of sent) {
    assert.match(String(fromName), /\S via Levuche$/);
    assert.equal(replyTo, 'seller@example.com');
  }
  const row = await listed();
  assert.equal(row.status, 'sent');
  assert.deepEqual([row.people, row.sent, row.waiting], [2, 2, 0]);

  await run(fetchFn, { now: later(DAY) });
  assert.equal(sent.length, 2);
});

test('no table ever holds a buyer’s address', async () => {
  await queue(1);
  await run(buildbase().fetchFn);
  for (const table of [
    'buyer_emails',
    'buyer_email_recipients',
    'buyer_email_stops',
  ]) {
    const { results } = await db.prepare(`SELECT * FROM ${table}`).all();
    assert.doesNotMatch(JSON.stringify(results), /buyer\d@/);
  }
});

test('nothing goes while a switch is off or the page can’t send', async () => {
  await queue(1);
  const { sent, fetchFn } = buildbase();
  assert.equal((await run(fetchFn, { on: false })).ended, 'off');
  assert.equal((await run(fetchFn, { config: null })).ended, 'no-key');
  assert.equal((await run(fetchFn, { perDay: 0 })).ended, 'day-limit');
  await db.prepare('UPDATE ops_flags SET value = 0').run();
  assert.equal((await run(fetchFn)).ended, 'kill-switch');
  await db.prepare('UPDATE ops_flags SET value = 1').run();
  for (const off of [
    `status = 'offline'`,
    `status = 'paused'`,
    'selling_allowed = 0',
    `legal = '{}'`,
    `legal = '{"contact":{"email":"seller@example.com"}}'`,
  ]) {
    await db.prepare(`UPDATE sites SET ${off}`).run();
    await run(fetchFn);
    await db
      .prepare(
        `UPDATE sites SET status = 'live', selling_allowed = 1, legal = ?1`
      )
      .bind(LEGAL)
      .run();
  }
  assert.equal(sent.length, 0);
  await run(fetchFn);
  assert.equal(sent.length, 1);
});

test('pages that can’t send never stand before one that can', async () => {
  // As many older due emails as one run looks at, all of offline pages.
  for (let n = 0; n < 20; n += 1) {
    const page = await siteStore(db, {
      workspaceId: `offline-${n}`,
    }).create(`offline-${n}`);
    assert.ok(page);
    await queue(1, new Date(NOON.getTime() - 1000), page.id);
  }
  await db
    .prepare("UPDATE sites SET status = 'offline' WHERE id != ?1")
    .bind(siteId)
    .run();
  await queue(1);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  assert.deepEqual(
    sent.map((one) => one.to),
    ['buyer1@example.com']
  );
});

test('a refunded order, or one of another page, gets nothing', async () => {
  for (const order of [
    { paymentStatus: 'refunded', refunded: 500 },
    { seller: { subject: { type: 'workspace', id: 'c'.repeat(24) } } },
    { buyer: { type: 'guest', email: null } },
  ]) {
    await db.prepare('DELETE FROM buyer_emails').run();
    await queue(1);
    const { sent, fetchFn } = buildbase({ order });
    assert.equal((await run(fetchFn)).skipped, 1);
    assert.equal(sent.length, 0);
    assert.equal((await listed()).status, 'sent');
  }
});

test('the mailbox’s own unsubscribe button gets an address, once Buildbase takes one', async () => {
  await queue(1);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn, { oneClick: true });
  const at = sent[0].unsubscribeUrl ?? '';
  const code = /stop-emails\/([a-f0-9]{32})/.exec(sent[0].text)?.[1] ?? '';
  assert.match(at, new RegExp(`^https?://[^/]+/stop-emails/${code}/now$`));

  const press = (body: BodyInit | null, type?: string) =>
    oneClickStop(
      new Request('https://app.example/x', {
        method: 'POST',
        body,
        ...(type ? { headers: { 'content-type': type } } : {}),
      }),
      () => stopEmails(db, code, SENDS)
    );
  const FORM = 'application/x-www-form-urlencoded';
  // A post that isn't a mailbox's stops nothing.
  for (const [body, type] of [
    [null, undefined],
    ['a=b', FORM],
    ['{}', 'application/json'],
  ] as const)
    assert.equal((await press(body, type)).status, 400);
  assert.equal((await stopLinkSite(db, code))?.stopped, 0);
  // Either way a mailbox sends it (RFC 8058), and twice is fine.
  const parts = new FormData();
  parts.set('List-Unsubscribe', 'One-Click');
  assert.equal((await press('List-Unsubscribe=One-Click', FORM)).status, 200);
  assert.equal((await press(parts)).status, 200);
  assert.equal((await stopLinkSite(db, code))?.stopped, 1);
  const unknown = await oneClickStop(
    new Request('https://app.example/x', { method: 'POST', body: parts }),
    () => stopEmails(db, 'f'.repeat(32))
  );
  assert.equal(unknown.status, 404);

  await db.prepare('DELETE FROM buyer_email_stops').run();
  await db.prepare('DELETE FROM buyer_emails').run();
  await queue(1);
  await run(fetchFn);
  assert.equal(sent[1].unsubscribeUrl, undefined);
});

test('a buyer’s stop link ends that page’s emails to them, at once', async () => {
  await queue(1);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  const code = /stop-emails\/([a-f0-9]{32})/.exec(sent[0].text)?.[1] ?? '';
  assert.deepEqual(await stopLinkSite(db, code), {
    seller: 'Test seller',
    signupId: null,
    stopped: 0,
  });
  assert.equal(await stopEmails(db, code, SENDS), true);
  // Pressing it twice is fine.
  assert.equal(await stopEmails(db, code, SENDS), true);
  assert.equal((await stopLinkSite(db, code))?.stopped, 1);
  assert.equal((await buyerEmailStore(db, siteId).stops()).size, 1);
  assert.equal((await buyerEmailStore(db, othersId).stops()).size, 0);

  // The next email, to the same order's buyer, isn't sent.
  await queue(1, later(2 * DAY));
  const next = await run(fetchFn, { now: later(2 * DAY + UNDO_MS) });
  assert.deepEqual(next, { sent: 0, skipped: 1, failed: 0 });
  assert.equal(sent.length, 1);
});

test('a stop code nobody was sent does nothing', async () => {
  await queue(1);
  const unsent = await db
    .prepare('SELECT id FROM buyer_email_recipients')
    .first<{ id: string }>();
  for (const code of ['test', 'f'.repeat(32), unsent?.id ?? '']) {
    assert.equal(await stopLinkSite(db, code), null);
    assert.equal(await stopEmails(db, code), false);
  }
});

test('one email a day and four in 30 days, however fast the presses', async () => {
  const pressed = await Promise.all([queue(1), queue(1), queue(1)]);
  assert.equal(pressed.filter((one) => 'id' in one).length, 1);
  assert.deepEqual(
    pressed.find((one) => 'refused' in one),
    { refused: 'day' }
  );
  // Another page has its own limits.
  assert.ok('id' in (await queue(1, NOON, othersId)));
  for (const day of [2, 4, 6])
    assert.ok('id' in (await queue(1, later(day * DAY))));
  assert.deepEqual(await queue(1, later(8 * DAY)), { refused: 'month' });
  assert.ok('id' in (await queue(1, later(31 * DAY))));
  assert.deepEqual(await queue(0, later(90 * DAY)), { refused: 'nobody' });
});

test('an email cancelled in time goes to nobody and uses up no limit', async () => {
  const queued = await queue(2);
  assert.ok('id' in queued);
  assert.equal(await buyerEmailStore(db, othersId).stop(queued.id), false);
  assert.equal(await buyerEmailStore(db, siteId).stop(queued.id), true);
  assert.equal(await buyerEmailStore(db, siteId).stop(queued.id), false);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  assert.equal(sent.length, 0);
  assert.equal((await listed()).status, 'cancelled');
  assert.ok('id' in (await queue(1)));
});

test('a run sends RUN_MAX copies, the day’s limit holds, and a stop midway keeps the rest', async () => {
  const queued = await queue(RUN_MAX + 10);
  assert.ok('id' in queued);
  const { sent, fetchFn } = buildbase();
  assert.equal((await run(fetchFn)).sent, RUN_MAX);
  assert.equal((await listed()).status, 'sending');
  assert.equal((await run(fetchFn, { perDay: RUN_MAX + 3 })).sent, 3);
  assert.equal(
    (await run(fetchFn, { perDay: RUN_MAX + 3 })).ended,
    'day-limit'
  );
  assert.equal(await buyerEmailStore(db, siteId).stop(queued.id), true);
  await run(fetchFn);
  assert.equal(sent.length, RUN_MAX + 3);
  const row = await listed();
  assert.deepEqual(
    [row.status, row.sent, row.waiting],
    ['stopped', RUN_MAX + 3, 0]
  );
});

test('two runs at once send each copy once', async () => {
  await queue(10);
  const { sent, fetchFn } = buildbase();
  await Promise.all([run(fetchFn), run(fetchFn)]);
  assert.equal(new Set(sent.map((one) => one.to)).size, 10);
  assert.equal(sent.length, 10);
});

test('a refusal for everyone ends the run and uses up nobody’s tries', async () => {
  await queue(3);
  for (const status of [401, 403, 409, 429]) {
    const { sent, fetchFn } = buildbase({
      send: () => new Response('{}', { status }),
    });
    const { value, lines } = await quietly(() => run(fetchFn));
    assert.equal(value.ended, `send-${status}`);
    assert.equal(sent.length, 0);
    assert.doesNotMatch(lines.join(), /@/);
  }
  const noOrders = buildbase({ orders: 401 });
  const { value } = await quietly(() => run(noOrders.fetchFn));
  assert.equal(value.ended, 'orders-401');
  const { sent, fetchFn } = buildbase();
  await run(fetchFn);
  assert.equal(sent.length, 3);
});

test('an address Buildbase won’t send to is left out; a broken send is tried three times', async () => {
  await queue(2);
  const { sent, fetchFn } = buildbase({
    send: (to) =>
      to.startsWith('buyer1@')
        ? Response.json({ code: 'RECIPIENT_SUPPRESSED' }, { status: 422 })
        : new Response('down', { status: 502 }),
  });
  assert.deepEqual(await run(fetchFn), { sent: 0, skipped: 1, failed: 0 });
  await run(fetchFn);
  assert.equal((await listed()).waiting, 1);
  assert.equal((await run(fetchFn)).failed, 1);
  assert.equal(sent.length, 0);
  assert.equal((await listed()).status, 'sent');
});

test('a copy that may have gone a day ago isn’t sent again', async () => {
  await queue(1);
  await run(
    buildbase({ send: () => new Response('', { status: 500 }) }).fetchFn
  );
  const { sent, fetchFn } = buildbase();
  assert.equal((await run(fetchFn, { now: later(DAY + UNDO_MS) })).failed, 1);
  assert.equal(sent.length, 0);
});

test('an email held up for three days stops', async () => {
  await queue(1);
  const { sent, fetchFn } = buildbase();
  await run(fetchFn, { now: later(3 * DAY + 1000) });
  assert.equal(sent.length, 0);
  assert.equal((await listed()).status, 'stopped');
});

test('what each answer from Buildbase means', () => {
  const as = (status: number, code: string | null = null) =>
    outcomeOf({ status, code }).as;
  assert.equal(as(202), 'sent');
  assert.equal(as(200), 'sent');
  assert.equal(as(422, 'IDEMPOTENCY_KEY_REUSED'), 'sent');
  assert.equal(as(409, 'IDEMPOTENCY_IN_PROGRESS'), 'retry');
  assert.equal(as(422, 'RECIPIENT_SUPPRESSED'), 'skipped');
  assert.equal(as(409, 'NO_SENDER_CONFIGURED'), 'end');
  assert.equal(as(0), 'retry');
  assert.equal(as(400), 'failed');
});

test('the page’s yeses are its own seller-news ones', async () => {
  const given = {
    siteId,
    sellerId: null,
    blockId: 'b1',
    itemId: id(9),
    wordingVersion: '1',
    text: 'Yes, please.',
  };
  await recordBuyerConsent(
    { DB: db },
    {
      ...given,
      orderId: id(1),
      kind: 'seller-news',
    }
  );
  await recordBuyerConsent(
    { DB: db },
    {
      ...given,
      orderId: id(2),
      kind: 'digital-content-waiver',
    }
  );
  const yeses = await buyerEmailStore(db, siteId).yeses();
  assert.deepEqual(
    yeses.map((yes) => yes.orderId),
    [id(1)]
  );
  assert.deepEqual(await buyerEmailStore(db, othersId).yeses(), []);
});
