// Buildbase's billing events (#282) against a local D1 with the real
// migrations: the signature, replays, and what each event does to a page.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  creatorAddress,
  offlineEmailKey,
  offlineMessage,
  tellCreatorOffline,
} from './billing-email.ts';
import {
  billingEventLog,
  billingHold,
  type CatalogAddOn,
  featureOf,
  handleBuildbaseWebhook,
  holdWords,
  OUTCOME_WORDS,
  readEvent,
  type Takedown,
} from './billing-events.ts';
import { askCancel, cancellationsOf } from './cancel-store.ts';
import { siteStore } from './db.ts';
import { pauseSite, unpauseSite } from './moderation.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-billing-events-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

// A made-up secret for these tests only.
const SECRET = 'test-signing-secret';

/** Buildbase's catalog as the tests see it: the page and one pack. */
const CATALOG: CatalogAddOn[] = [
  {
    id: 'offer-page',
    slug: 'page-offer',
    items: [
      {
        itemSlug: 'site',
        itemKind: 'feature',
        quantityPerUnit: 1,
        mode: 'add',
      },
    ],
  },
  {
    id: 'offer-media',
    slug: 'media-offer',
    items: [
      {
        itemSlug: 'pack-media',
        itemKind: 'feature',
        quantityPerUnit: 1,
        mode: 'add',
      },
    ],
  },
  // Several pages (#6), named before the page on purpose.
  {
    id: 'offer-pages',
    slug: 'pages-offer',
    items: ['pages', 'site'].map((itemSlug) => ({
      itemSlug,
      itemKind: 'feature',
      quantityPerUnit: 1,
      mode: 'add',
    })),
  },
];
const catalog = async () => CATALOG;

let counter = 0;
const newId = () => `evt_test${Date.now()}${++counter}`;

function signed(
  body: string,
  { secret = SECRET, at = Math.floor(Date.now() / 1000), id = '' } = {}
) {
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

function delivery(event: string, data: Record<string, unknown>, id = newId()) {
  const body = JSON.stringify({
    id,
    event,
    timestamp: Math.floor(Date.now() / 1000),
    data,
  });
  return { id, body, headers: signed(body, { id }) };
}

const send = (
  d: { body: string; headers: Headers },
  options: {
    secret?: string;
    catalog?: () => Promise<CatalogAddOn[] | null>;
    onTakenOffline?: (takedown: Takedown) => Promise<unknown>;
    onFanWaiting?: (waiting: { programId: string }) => Promise<unknown>;
  } = {}
) =>
  handleBuildbaseWebhook({
    body: d.body,
    headers: d.headers,
    secret: 'secret' in options ? options.secret : SECRET,
    env: { DB: db },
    catalog: options.catalog ?? catalog,
    onTakenOffline: options.onTakenOffline,
    onFanWaiting: options.onFanWaiting,
  });

async function liveSite(workspaceId: string, handle: string) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks(handle));
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'creator-1', null), 1);
  return { store, site };
}

const siteRow = (siteId: string) =>
  db
    .prepare(
      `SELECT status, billing_hold AS hold, status_before_delete AS before
       FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{ status: string; hold: string | null; before: string | null }>();

const logged = (id: string) =>
  db
    .prepare('SELECT * FROM billing_events WHERE event_id = ?1')
    .bind(id)
    .first<Record<string, unknown>>();

const refunded = (workspaceId: string, extra: Record<string, unknown> = {}) =>
  delivery('addon.revoked', {
    workspaceId,
    subject: { type: 'workspace', id: workspaceId },
    grantIds: ['g1'],
    reason: 'refunded',
    offerSlug: 'page-offer',
    offerId: 'offer-page',
    purchaseId: 'p1',
    ...extra,
  });

test('with no signing secret set, nothing is read or written: 503', async () => {
  const { site } = await liveSite('ws-bill-nosecret', 'bill-nosecret');
  const d = refunded('ws-bill-nosecret');
  for (const secret of [undefined, '', '  ']) {
    const answer = await send(d, { secret });
    assert.equal(answer.status, 503);
  }
  assert.equal(await logged(d.id), null);
  assert.equal((await siteRow(site.id))?.status, 'live');
});

test('a bad, missing or stale signature is refused with 401', async () => {
  const { site } = await liveSite('ws-bill-badsig', 'bill-badsig');
  const d = refunded('ws-bill-badsig');
  const wrongKey = { ...d, headers: signed(d.body, { secret: 'other' }) };
  const stale = {
    ...d,
    headers: signed(d.body, { at: Math.floor(Date.now() / 1000) - 3600 }),
  };
  const unsigned = { ...d, headers: new Headers() };
  const tampered = {
    ...d,
    body: d.body.replace('refunded', 'max_per_subject'),
  };
  for (const one of [wrongKey, stale, unsigned, tampered])
    assert.equal((await send(one)).status, 401);
  assert.equal(await logged(d.id), null);
  assert.equal((await siteRow(site.id))?.status, 'live');
});

test('Standard Webhooks headers verify with the same secret', async () => {
  await liveSite('ws-bill-std', 'bill-std');
  const id = newId();
  const body = JSON.stringify({
    id,
    event: 'some.other_event',
    timestamp: Math.floor(Date.now() / 1000),
    data: {},
  });
  const at = String(Math.floor(Date.now() / 1000));
  const sig = createHmac('sha256', SECRET)
    .update(`${id}.${at}.${body}`)
    .digest('base64');
  const headers = new Headers({
    'webhook-id': id,
    'webhook-timestamp': at,
    'webhook-signature': `v1,${sig}`,
  });
  const answer = await send({ body, headers });
  assert.equal(answer.status, 200);
  assert.equal((await logged(id))?.outcome, 'ignored');
});

test('a body that is not an event, or whose id differs from the header, is 400', async () => {
  const notJson = 'not json';
  assert.equal(
    (await send({ body: notJson, headers: signed(notJson) })).status,
    400
  );
  const noId = JSON.stringify({ event: 'addon.revoked', data: {} });
  assert.equal((await send({ body: noId, headers: signed(noId) })).status, 400);
  const d = refunded('ws-bill-mismatch');
  const mismatch = { ...d, headers: signed(d.body, { id: 'evt_someoneelse' }) };
  assert.equal((await send(mismatch)).status, 400);
  assert.equal(await logged(d.id), null);
});

test('a refund of something its creator cancelled settles it, and says so', async () => {
  const { store, site } = await liveSite('ws-bill-cancel', 'bill-cancel');
  const ask = (grantId: string, feature: string) =>
    askCancel(
      db,
      {
        siteId: site.id,
        workspaceId: 'ws-bill-cancel',
        userId: 'creator-1',
      },
      { grantId, offerSlug: `${feature}-offer`, feature, paidAt: null }
    );
  await ask('g-page', 'site');
  await ask('g-pack', 'pack-media');
  // Another reason, or another purchase, settles nothing.
  const kept = { grantIds: ['g-pack'], reason: 'max_per_subject' };
  await send(refunded('ws-bill-cancel', kept));
  await send(refunded('ws-bill-cancel', { grantIds: ['g-other', 'g-page'] }));
  const rows = await cancellationsOf(db, 'ws-bill-cancel');
  assert.equal(rows.get('g-page')?.settledAs, 'refunded');
  assert.equal(rows.get('g-pack')?.settledAs, null);
  assert.equal((await siteRow(site.id))?.status, 'offline');

  const hold = await billingHold(db, 'ws-bill-cancel', site.id);
  assert.equal(hold?.cancelled, true);
  assert.match(holdWords('refunded', true), /was cancelled/);
  assert.doesNotMatch(holdWords('refunded', true), /disputed/);

  // Bought again and disputed another day: not a cancellation.
  await db
    .prepare(
      `UPDATE sites SET billing_hold_at = '2099-01-01T00:00:00.000Z'
       WHERE id = ?1`
    )
    .bind(site.id)
    .run();
  const later = await billingHold(db, 'ws-bill-cancel', site.id);
  assert.equal(later?.cancelled, false);
  assert.equal((await store.get(site.id))?.liveVersion, 1);
});

test('a refund of the page payment takes a live page offline, as Set offline does', async () => {
  const { store, site } = await liveSite('ws-bill-refund', 'bill-refund');
  const d = refunded('ws-bill-refund');
  const answer = await send(d);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'offline');
  const row = await siteRow(site.id);
  assert.equal(row?.status, 'offline');
  assert.equal(row?.hold, 'refunded');
  // The live version is kept, as with Set offline.
  assert.equal((await store.get(site.id))?.liveVersion, 1);
  const log = await logged(d.id);
  assert.equal(log?.outcome, 'offline');
  assert.equal(log?.feature, 'site');
  assert.equal(log?.site_id, site.id);
  assert.equal(log?.reason, 'refunded');

  // The creator sees why, and only for their own workspace.
  const hold = await billingHold(db, 'ws-bill-refund', site.id);
  assert.equal(hold?.reason, 'refunded');
  assert.equal(hold?.cancelled, false);
  assert.ok(hold?.at);
  assert.equal(await billingHold(db, 'ws-someone-else', site.id), null);
  assert.match(holdWords('refunded'), /refunded or disputed/);

  // The staff log lists it with the page's handle.
  const entry = (await billingEventLog(db)).find((e) => e.eventId === d.id);
  assert.equal(entry?.handle, 'bill-refund');
  assert.equal(entry?.outcome, 'offline');
});

test('a replayed event changes nothing, even after the page is back online', async () => {
  const { store, site } = await liveSite('ws-bill-replay', 'bill-replay');
  const d = refunded('ws-bill-replay');
  assert.equal((await send(d)).body.outcome, 'offline');
  // Bought again: the admin puts it back online, which clears the hold.
  assert.equal(await store.setOffline(site.id, false), true);
  assert.deepEqual(await siteRow(site.id), {
    status: 'live',
    hold: null,
    before: null,
  });
  // The same event again (a retry, or someone replaying it, re-signed).
  const again = { ...d, headers: signed(d.body, { id: d.id }) };
  const answer = await send(again);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.duplicate, true);
  assert.equal((await siteRow(site.id))?.status, 'live');
  const rows = await db
    .prepare('SELECT count(*) AS n FROM billing_events WHERE event_id = ?1')
    .bind(d.id)
    .first<{ n: number }>();
  assert.equal(rows?.n, 1);
});

test('the log is insert-only', async () => {
  const d = delivery('some.thing', {});
  await send(d);
  await assert.rejects(
    db
      .prepare("UPDATE billing_events SET outcome = 'kept' WHERE event_id = ?1")
      .bind(d.id)
      .run(),
    /insert-only/
  );
  await assert.rejects(
    db
      .prepare('DELETE FROM billing_events WHERE event_id = ?1')
      .bind(d.id)
      .run(),
    /insert-only/
  );
});

test('addon.expired for the page holds an offline page down', async () => {
  const { store, site } = await liveSite('ws-bill-expired', 'bill-expired');
  assert.equal(await store.setOffline(site.id, true), true);
  const d = delivery('addon.expired', {
    workspaceId: 'ws-bill-expired',
    grantId: 'g1',
    itemSlug: 'site',
    offerSlug: 'some-time-boxed-offer',
    expiredAt: new Date().toISOString(),
  });
  // addon.expired names its item, so the catalog isn't read.
  const answer = await send(d, { catalog: async () => null });
  assert.equal(answer.body.outcome, 'held');
  const row = await siteRow(site.id);
  assert.equal(row?.status, 'offline');
  assert.equal(row?.hold, 'expired');
  assert.equal(
    (await billingHold(db, 'ws-bill-expired', site.id))?.reason,
    'expired'
  );
});

test('a refund of a site with several pages takes it offline, more pages alone does not (#6)', async () => {
  const whole = await liveSite('ws-bill-pages', 'bill-pages');
  const revoked = (workspaceId: string, more: Record<string, unknown>) =>
    delivery('addon.revoked', {
      workspaceId,
      grantId: `g-${workspaceId}`,
      reason: 'refunded',
      ...more,
    });
  let answer = await send(
    revoked('ws-bill-pages', { offerSlug: 'pages-offer' }),
    { catalog: async () => CATALOG }
  );
  assert.equal(answer.body.outcome, 'offline');
  assert.equal((await siteRow(whole.site.id))?.status, 'offline');

  const more = await liveSite('ws-bill-more', 'bill-more');
  answer = await send(revoked('ws-bill-more', { itemSlug: 'pages' }), {
    catalog: async () => CATALOG,
  });
  assert.equal(answer.body.outcome, 'logged');
  assert.equal((await siteRow(more.site.id))?.status, 'live');
});

test('the no-badge add-on ending shows the badge again, at once (#8)', async () => {
  const { store, site } = await liveSite('ws-bill-badge', 'bill-badge');
  assert.equal(await store.setShowBadge(site.id, false), true);
  const d = delivery('addon.expired', {
    workspaceId: 'ws-bill-badge',
    grantId: 'g-badge',
    itemSlug: 'no-badge',
    offerSlug: 'some-yearly-offer',
    expiredAt: new Date().toISOString(),
  });
  const answer = await send(d, { catalog: async () => null });
  assert.equal(answer.body.outcome, 'badge-back');
  const after = (await store.get(site.id))!;
  assert.equal(after.showBadge, true);
  // The page itself is untouched.
  assert.equal(after.status, 'live');
  assert.equal(OUTCOME_WORDS['badge-back'], 'The page shows the badge again');
});

test('a pack revoke leaves the page live and is logged as pack-locked', async () => {
  const { site } = await liveSite('ws-bill-pack', 'bill-pack');
  const d = delivery('addon.revoked', {
    workspaceId: 'ws-bill-pack',
    grantIds: ['g2'],
    reason: 'refunded',
    offerSlug: 'media-offer',
  });
  const answer = await send(d);
  assert.equal(answer.body.outcome, 'pack-locked');
  assert.deepEqual(await siteRow(site.id), {
    status: 'live',
    hold: null,
    before: null,
  });
  assert.equal((await logged(d.id))?.feature, 'pack-media');
});

test('payment.refunded is logged for the team and changes no page', async () => {
  const { site } = await liveSite('ws-bill-payment', 'bill-payment');
  const d = delivery('payment.refunded', {
    workspaceId: 'ws-bill-payment',
    chargeId: 'ch_1',
    amount: 900,
    amountRefunded: 900,
    currency: 'usd',
    fullyRefunded: true,
    refundedAt: new Date().toISOString(),
  });
  const answer = await send(d);
  assert.equal(answer.body.outcome, 'logged');
  assert.equal((await siteRow(site.id))?.status, 'live');
  const log = await logged(d.id);
  assert.equal(log?.reason, 'full');
  assert.equal(log?.site_id, site.id);
});

test('an unknown event answers 200 and is logged as ignored', async () => {
  const d = delivery('subscription.created', { workspaceId: 'ws-nobody' });
  const answer = await send(d);
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'ignored');
  assert.equal((await logged(d.id))?.event, 'subscription.created');
});

test('a revoke that leaves the feature held keeps the page up', async () => {
  const { site } = await liveSite('ws-bill-keep', 'bill-keep');
  for (const extra of [
    { reason: 'max_per_subject' },
    { reason: 'version_moved' },
    { reason: 'refunded', restoredGrantIds: ['g0'] },
  ]) {
    const answer = await send(refunded('ws-bill-keep', extra));
    assert.equal(answer.body.outcome, 'kept');
  }
  assert.equal((await siteRow(site.id))?.status, 'live');
});

test('an unknown revoke reason fails closed and takes the page down', async () => {
  const { site } = await liveSite('ws-bill-newreason', 'bill-newreason');
  const answer = await send(
    refunded('ws-bill-newreason', { reason: 'some_new_reason' })
  );
  assert.equal(answer.body.outcome, 'offline');
  assert.equal((await siteRow(site.id))?.hold, 'some_new_reason');
});

test('with the catalog unreadable the event is refused, and its retry works', async () => {
  const { site } = await liveSite('ws-bill-retry', 'bill-retry');
  const d = refunded('ws-bill-retry');
  const first = await send(d, { catalog: async () => null });
  assert.equal(first.status, 503);
  assert.equal(await logged(d.id), null);
  assert.equal((await siteRow(site.id))?.status, 'live');
  const retry = await send({ ...d, headers: signed(d.body, { id: d.id }) });
  assert.equal(retry.body.outcome, 'offline');
});

test('an add-on not in the catalog, or a workspace with no page, changes nothing', async () => {
  const { site } = await liveSite('ws-bill-unmatched', 'bill-unmatched');
  const unmatched = await send(
    refunded('ws-bill-unmatched', { offerSlug: 'gone', offerId: 'gone' })
  );
  assert.equal(unmatched.body.outcome, 'unmatched');
  assert.equal((await siteRow(site.id))?.status, 'live');
  const noSite = await send(refunded('ws-bill-no-such-page'));
  assert.equal(noSite.body.outcome, 'no-site');
});

test('a page paused by the team comes back offline, not live, after a refund', async () => {
  const { site } = await liveSite('ws-bill-paused', 'bill-paused');
  assert.equal(
    await pauseSite(db, {
      siteId: site.id,
      reason: 'spam',
      note: null,
      actor: 'staff-1',
    }),
    true
  );
  assert.equal((await send(refunded('ws-bill-paused'))).body.outcome, 'held');
  assert.equal((await siteRow(site.id))?.status, 'paused');
  assert.equal(
    await unpauseSite(db, { siteId: site.id, note: null, actor: 'staff-1' }),
    true
  );
  assert.equal((await siteRow(site.id))?.status, 'offline');
  assert.equal(
    (await billingHold(db, 'ws-bill-paused', site.id))?.reason,
    'refunded'
  );
});

test('a deleted page is brought back offline, not live, after a refund', async () => {
  const { store, site } = await liveSite('ws-bill-deleted', 'bill-deleted');
  assert.equal(await store.deleteSite(site.id), true);
  assert.equal((await send(refunded('ws-bill-deleted'))).body.outcome, 'held');
  assert.equal((await siteRow(site.id))?.before, 'offline');
  assert.equal(await store.restoreSite(site.id), true);
  assert.equal((await siteRow(site.id))?.status, 'offline');
});

test('an unpublished page gets no hold: it cannot publish unpaid anyway', async () => {
  const store = siteStore(db, { workspaceId: 'ws-bill-new' });
  const site = await store.create('bill-new', starterBlocks('bill-new'));
  assert.ok(site);
  assert.equal((await send(refunded('ws-bill-new'))).body.outcome, 'held');
  assert.deepEqual(await siteRow(site.id), {
    status: 'unpublished',
    hold: null,
    before: null,
  });
});

test('readEvent and featureOf read only what they trust', () => {
  assert.equal(readEvent(null), null);
  assert.equal(readEvent({ id: 'nope', event: 'addon.revoked' }), null);
  const event = readEvent({
    id: 'evt_1',
    event: 'addon.revoked',
    timestamp: 1767225600,
    data: { subject: { type: 'workspace', id: 'ws-1' }, reason: 'DROP TABLE' },
  });
  assert.equal(event?.workspaceId, 'ws-1');
  assert.equal(event?.reason, 'unknown');
  assert.equal(event?.at, '2026-01-01T00:00:00.000Z');
  assert.equal(featureOf(CATALOG[0]), 'site');
  assert.equal(featureOf(CATALOG[1]), 'pack-media');
  assert.equal(
    featureOf({
      items: [
        {
          itemSlug: 'other',
          itemKind: 'feature',
          quantityPerUnit: 1,
          mode: 'add',
        },
      ],
    }),
    null
  );
  assert.equal(featureOf(undefined), null);
});

// The creator's email (src/lib/billing-email.ts). Made-up key, server and
// addresses only.
const EMAIL_CONFIG = { serverUrl: 'https://api.example', token: 'org:secret' };
const APP = 'https://app.example';

/** A stand-in Buildbase: the workspace read and the email send. */
function fakeBuildbase(
  workspace: (id: string) => Response = () =>
    Response.json({
      createdBy: { _id: 'u-owner', email: 'owner@example.com' },
      users: [
        { _id: 'u-owner', email: 'owner@example.com', role: 'admin' },
        { _id: 'u-ed', email: 'editor@example.com', role: 'editor' },
      ],
    }),
  sendStatus = 202
) {
  const sends: { key: string; body: Record<string, unknown> }[] = [];
  const lookups: { url: string; auth: string }[] = [];
  const fetchFn = (async (url: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    if (url.endsWith('/api/v1/server/emails/send')) {
      sends.push({
        key: headers['idempotency-key'],
        body: JSON.parse(String(init.body)),
      });
      return new Response('{}', { status: sendStatus });
    }
    const match = url.match(/\/api\/workspaces\/([^/]+)$/);
    if (match) {
      lookups.push({ url, auth: headers.authorization });
      return workspace(decodeURIComponent(match[1]));
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { fetchFn, sends, lookups };
}

/** The webhook's hook, sending the email inline (the route defers it). */
const emailing =
  (fetchFn: typeof fetch, config: typeof EMAIL_CONFIG | null = EMAIL_CONFIG) =>
  (takedown: Takedown) =>
    tellCreatorOffline(db, takedown, { config, appUrl: APP, fetchFn });

/** Runs `fn` with console.error and console.log quiet. */
async function quietly<T>(fn: () => Promise<T>) {
  const [error, log] = [console.error, console.log];
  console.error = () => {};
  console.log = () => {};
  try {
    return await fn();
  } finally {
    [console.error, console.log] = [error, log];
  }
}

test('taking a live page offline emails its owner once, with the event’s key', async () => {
  await liveSite('ws-mail-once', 'mail-once');
  const bb = fakeBuildbase();
  const d = refunded('ws-mail-once');
  const answer = await quietly(() =>
    send(d, { onTakenOffline: emailing(bb.fetchFn) })
  );
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'offline');
  assert.deepEqual(bb.lookups, [
    {
      url: 'https://api.example/api/workspaces/ws-mail-once',
      auth: 'Bearer org:secret',
    },
  ]);
  assert.equal(bb.sends.length, 1);
  const [{ key, body }] = bb.sends;
  assert.equal(key, `billing-${d.id}-creator`);
  assert.equal(key, offlineEmailKey(d.id));
  assert.deepEqual(body.to, { email: 'owner@example.com' });
  assert.equal(body.subject, 'Your page mail-once.levuche.page is offline');
  assert.match(String(body.text), /refunded or disputed/);
  assert.match(String(body.text), /Put back online: https:\/\/app\.example$/);
  assert.doesNotMatch(String(body.text), /ws-mail-once|evt_/);

  // A retry of the same delivery sends nothing more.
  const again = await quietly(() =>
    send(d, { onTakenOffline: emailing(bb.fetchFn) })
  );
  assert.equal(again.body.duplicate, true);
  assert.equal(bb.sends.length, 1);
});

test('the takedown email goes to the owner and each admin, never an editor (#443)', async () => {
  await liveSite('ws-mail-team', 'mail-team');
  const bb = fakeBuildbase(() =>
    Response.json({
      createdBy: { _id: 'u-owner', email: 'owner@example.com' },
      users: [
        { _id: 'u-owner', email: 'owner@example.com', role: 'admin' },
        { _id: 'u-ad', email: 'admin@example.com', role: 'admin' },
        { _id: 'u-ed', email: 'editor@example.com', role: 'editor' },
        { _id: 'u-vi', email: 'viewer@example.com', role: 'viewer' },
      ],
    })
  );
  const d = refunded('ws-mail-team');
  await quietly(() => send(d, { onTakenOffline: emailing(bb.fetchFn) }));
  assert.deepEqual(
    bb.sends.map((one) => [one.key, (one.body.to as { email: string }).email]),
    [
      [offlineEmailKey(d.id), 'owner@example.com'],
      [`${offlineEmailKey(d.id)}-1`, 'admin@example.com'],
    ]
  );
});

test('no email for a page that wasn’t live, a kept or ignored event, or a pack', async () => {
  const bb = fakeBuildbase();
  const hook = emailing(bb.fetchFn);
  const { store, site } = await liveSite('ws-mail-none', 'mail-none');
  // Kept: the workspace still holds the feature.
  const kept = await send(refunded('ws-mail-none', { reason: 'upgraded' }), {
    onTakenOffline: hook,
  });
  assert.equal(kept.body.outcome, 'kept');
  // A pack, payment.refunded and an unknown event.
  const pack = await send(
    refunded('ws-mail-none', {
      offerSlug: 'media-offer',
      offerId: 'offer-media',
    }),
    { onTakenOffline: hook }
  );
  assert.equal(pack.body.outcome, 'pack-locked');
  const charge = await send(
    delivery('payment.refunded', {
      workspaceId: 'ws-mail-none',
      fullyRefunded: true,
    }),
    { onTakenOffline: hook }
  );
  assert.equal(charge.body.outcome, 'logged');
  const other = await send(
    delivery('user.registered', { workspaceId: 'ws-mail-none' }),
    { onTakenOffline: hook }
  );
  assert.equal(other.body.outcome, 'ignored');
  // Held: the page was already offline.
  assert.equal(await store.setOffline(site.id, true), true);
  const held = await send(refunded('ws-mail-none'), { onTakenOffline: hook });
  assert.equal(held.body.outcome, 'held');
  assert.equal(bb.sends.length, 0);
  assert.equal(bb.lookups.length, 0);
});

test('the webhook still answers 200 and keeps the page down when the email fails', async () => {
  const refusing = fakeBuildbase(undefined, 429);
  const { site } = await liveSite('ws-mail-fail', 'mail-fail');
  const answer = await quietly(() =>
    send(refunded('ws-mail-fail'), {
      onTakenOffline: emailing(refusing.fetchFn),
    })
  );
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'offline');
  assert.equal(refusing.sends.length, 1);
  assert.equal((await siteRow(site.id))?.status, 'offline');

  // Buildbase unreachable, or a hook that throws: still 200, still down.
  const unreachable = (async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  for (const [ws, hook] of [
    ['ws-mail-net', emailing(unreachable)],
    [
      'ws-mail-throw',
      async () => {
        throw new Error('boom');
      },
    ],
  ] as const) {
    const { site: one } = await liveSite(ws, ws.slice(3));
    const result = await quietly(() =>
      send(refunded(ws), { onTakenOffline: hook })
    );
    assert.equal(result.status, 200);
    assert.equal(result.body.outcome, 'offline');
    assert.equal((await siteRow(one.id))?.status, 'offline');
  }
});

test('with no API key the email is off and nothing is asked of Buildbase', async () => {
  const bb = fakeBuildbase();
  const { site } = await liveSite('ws-mail-off', 'mail-off');
  let result: unknown;
  const answer = await quietly(() =>
    send(refunded('ws-mail-off'), {
      onTakenOffline: async (takedown) => {
        result = await emailing(bb.fetchFn, null)(takedown);
      },
    })
  );
  assert.equal(answer.status, 200);
  assert.equal(result, 'off');
  assert.equal(bb.lookups.length + bb.sends.length, 0);
  assert.equal((await siteRow(site.id))?.status, 'offline');
});

test('a page put back online before the email goes gets none', async () => {
  const bb = fakeBuildbase();
  const { store, site } = await liveSite('ws-mail-back', 'mail-back');
  const result = await quietly(async () => {
    let takedown: Takedown | undefined;
    await send(refunded('ws-mail-back'), {
      onTakenOffline: async (one) => {
        takedown = one;
      },
    });
    assert.ok(takedown);
    assert.equal(await store.setOffline(site.id, false), true);
    return tellCreatorOffline(db, takedown, {
      config: EMAIL_CONFIG,
      appUrl: APP,
      fetchFn: bb.fetchFn,
    });
  });
  assert.equal(result, 'no-page');
  assert.equal(bb.sends.length, 0);
});

test('the address is the owner’s, else the first admin’s; none when unreadable', async () => {
  const read = (body: unknown, status = 200) =>
    creatorAddress(
      EMAIL_CONFIG,
      'ws-1',
      fakeBuildbase(() => Response.json(body, { status })).fetchFn
    );
  assert.equal(
    await read({
      createdBy: 'u-2',
      users: [
        { _id: 'u-1', email: 'admin@example.com', role: 'admin' },
        { _id: 'u-2', email: 'owner@example.com', role: 'admin' },
      ],
    }),
    'owner@example.com'
  );
  assert.equal(
    await read({
      createdBy: null,
      users: [
        { _id: 'u-1', email: 'editor@example.com', role: 'editor' },
        { _id: 'u-2', email: 'not an address', role: 'admin' },
        { _id: 'u-3', email: 'admin@example.com', role: 'admin' },
      ],
    }),
    'admin@example.com'
  );
  await quietly(async () => {
    assert.equal(await read({ users: [] }), null);
    assert.equal(await read({}, 401), null);
    assert.equal(await read('not json at all'), null);
  });
});

test('the email names the address and the reason, with no amounts or ids', () => {
  const words = (reason: string) =>
    offlineMessage({ handle: 'sam', reason, appUrl: APP }).text;
  assert.match(words('expired'), /time it was bought for has ended/);
  assert.match(words('payment_not_completed'), /didn’t go through/);
  assert.match(words('admin_revoked'), /purchase was taken back/);
  const { subject, text } = offlineMessage({
    handle: 'sam',
    reason: 'refunded',
    appUrl: APP,
  });
  assert.equal(subject, 'Your page sam.levuche.page is offline');
  assert.match(text, /sam\.levuche\.page offline/);
  assert.match(text, /Buy your page, then Put back online/);
  assert.doesNotMatch(text, /\$|\d{2,}/);
});

test('a fan who waits for a page’s owner is handed on, and nothing is logged (app#1022)', async () => {
  const told: string[] = [];
  const onFanWaiting = async ({ programId }: { programId: string }) => {
    told.push(programId);
  };
  const joined = (status: string) =>
    delivery('affiliate.joined', {
      affiliate: { programId: 'e'.repeat(24), status, user: { name: 'Ana' } },
    });
  const waits = joined('pending');
  assert.equal((await send(waits, { onFanWaiting })).status, 200);
  assert.equal((await send(joined('active'), { onFanWaiting })).status, 200);
  assert.deepEqual(told, ['e'.repeat(24)]);
  assert.equal(
    await db
      .prepare('SELECT 1 FROM billing_events WHERE event_id = ?1')
      .bind(waits.id)
      .first(),
    null
  );
  // A throw there never makes Buildbase send it again.
  const failing = async () => {
    throw new Error('no');
  };
  assert.equal(
    (await send(joined('pending'), { onFanWaiting: failing })).status,
    200
  );
});
