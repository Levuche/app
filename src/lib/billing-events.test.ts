// Buildbase's billing events (#282) against a local D1 with the real
// migrations: the signature, replays, and what each event does to a page.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  billingEventLog,
  billingHold,
  type CatalogAddOn,
  featureOf,
  handleBuildbaseWebhook,
  holdWords,
  readEvent,
} from './billing-events.ts';
import { siteStore } from './db.ts';
import { pauseSite, unpauseSite } from './moderation.ts';
import { starterBlocks } from './starter.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-billing-events-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

before(async () => {
  execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'migrations',
      'apply',
      'DB',
      '--local',
      '--persist-to',
      dir,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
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
  } = {}
) =>
  handleBuildbaseWebhook({
    body: d.body,
    headers: d.headers,
    secret: 'secret' in options ? options.secret : SECRET,
    db,
    catalog: options.catalog ?? catalog,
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
