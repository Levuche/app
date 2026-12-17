// Freeing what idle guests leave behind (#1113), against a local D1 with
// the real migrations and an R2 bucket in memory: the webhook's account
// events, which pages go, and which never do. Run with `npm test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { handleBuildbaseWebhook, OUTCOME_WORDS } from './billing-events.ts';
import { siteStore } from './db.ts';
import { purgeDeletedSites } from './delete-site.ts';
import type { FileBucket } from './files.ts';
import {
  freeableGuestPages,
  keepGuestPages,
  markGuestPage,
} from './guest-cleanup.ts';
import { makeMoveTicket, moveGuestSite } from './move-ticket.ts';
import { starterBlocks } from './starter.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-guest-cleanup-'));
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
let counter = 0;

/** A signed delivery of one account event, as Buildbase sends it. */
function delivery(event: string, data: Record<string, unknown>) {
  const id = `evt_guest${Date.now()}${++counter}`;
  const body = JSON.stringify({
    id,
    event,
    timestamp: Math.floor(Date.now() / 1000),
    data,
  });
  const at = Math.floor(Date.now() / 1000);
  const headers = new Headers({
    'content-type': 'application/json',
    'x-buildbase-signature': `sha256=${createHmac('sha256', SECRET)
      .update(`${at}.${body}`)
      .digest('hex')}`,
    'x-buildbase-timestamp': String(at),
    'x-buildbase-event-id': id,
  });
  return { id, body, headers };
}

function send(d: ReturnType<typeof delivery>, onFreed?: () => Promise<void>) {
  return handleBuildbaseWebhook({
    body: d.body,
    headers: d.headers,
    secret: SECRET,
    db,
    catalog: async () => [],
    onFreed,
  });
}

const guestExpired = (userId: string) =>
  delivery('user.deleted', {
    actorId: userId,
    userId,
    by: 'guest_expired',
  });

/** A page a guest made, unpublished, in its own workspace. */
async function guestPage(handle: string, guestId = `guest-${handle}`) {
  const workspaceId = `ws-${handle}`;
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks('Christmas'));
  assert.ok(site);
  await markGuestPage(db, site.id, guestId);
  return { workspaceId, siteId: site.id, guestId, store };
}

const row = (siteId: string) =>
  db
    .prepare(
      `SELECT status, purged_at AS purgedAt, guest_owner AS guestOwner,
       (SELECT handle FROM handles WHERE site_id = sites.id) AS handle,
       (SELECT count(*) FROM pages WHERE site_id = sites.id) AS pages
       FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{
      status: string;
      purgedAt: string | null;
      guestOwner: string | null;
      handle: string | null;
      pages: number;
    }>();

const logged = (id: string) =>
  db
    .prepare('SELECT * FROM billing_events WHERE event_id = ?1')
    .bind(id)
    .first<Record<string, unknown>>();

const emptyBucket: FileBucket = {
  async put() {},
  async get() {
    return null;
  },
  async delete() {},
};

test('an idle guest removed by Buildbase: their unpublished page goes for good', async () => {
  const page = await guestPage('idle-one');
  let purged = 0;
  const d = guestExpired(page.guestId);
  const answer = await send(d, async () => {
    purged = await purgeDeletedSites(db, emptyBucket);
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'freed');
  assert.ok(purged >= 1);
  const after = await row(page.siteId);
  assert.equal(after?.status, 'deleted');
  assert.ok(after?.purgedAt, 'removed, not only marked');
  assert.equal(after?.handle, null, 'its address is free again');
  assert.equal(after?.pages, 0);
  const log = await logged(d.id);
  assert.equal(log?.outcome, 'freed');
  assert.equal(log?.reason, 'guest_expired');
  assert.equal(log?.user_id, page.guestId);
  assert.equal(log?.site_id, page.siteId);
  // A second delivery of the same event changes nothing.
  assert.deepEqual((await send(d)).body, { received: true, duplicate: true });
});

test('the address can be taken again once the guest page is freed', async () => {
  const page = await guestPage('free-address');
  await send(guestExpired(page.guestId), async () => {
    await purgeDeletedSites(db, emptyBucket);
  });
  const again = await siteStore(db, { workspaceId: 'ws-new-owner' }).create(
    'free-address'
  );
  assert.ok(again, 'the address was freed');
});

test('a page that ever went live is never freed', async () => {
  const page = await guestPage('was-live');
  assert.equal(await page.store.publish(page.siteId, page.guestId, null), 1);
  const d = guestExpired(page.guestId);
  const answer = await send(d);
  assert.equal(answer.body.outcome, 'no-site');
  assert.equal((await row(page.siteId))?.status, 'live');
});

test('a guest who gave an email keeps their pages', async () => {
  const page = await guestPage('gave-email');
  await keepGuestPages(db, page.guestId);
  assert.equal((await row(page.siteId))?.guestOwner, null);
  const answer = await send(guestExpired(page.guestId));
  assert.equal(answer.body.outcome, 'no-site');
  assert.equal((await row(page.siteId))?.status, 'unpublished');
});

test('a page moved into an account is never freed, nor one moving now', async () => {
  const moved = await guestPage('moved-away');
  const ticket = {
    guestId: moved.guestId,
    siteId: moved.siteId,
    workspaceId: moved.workspaceId,
  };
  await makeMoveTicket(db, ticket);
  assert.equal(
    await moveGuestSite(db, ticket, 'ws-real-owner', 'user-real'),
    'moved'
  );
  assert.equal((await row(moved.siteId))?.guestOwner, null);
  assert.equal(
    (await send(guestExpired(moved.guestId))).body.outcome,
    'no-site'
  );

  const moving = await guestPage('moving-now');
  await makeMoveTicket(db, {
    guestId: moving.guestId,
    siteId: moving.siteId,
    workspaceId: moving.workspaceId,
  });
  assert.deepEqual(
    await freeableGuestPages(db, { guestId: moving.guestId }),
    []
  );
  // Once the ticket has run out, the page can go.
  const later = new Date(Date.now() + 31 * 60_000);
  assert.deepEqual(
    await freeableGuestPages(db, { guestId: moving.guestId }, later),
    [moving.siteId]
  );
});

test('an account deleted by its owner or an admin frees nothing', async () => {
  const page = await guestPage('self-deleted');
  for (const by of ['self', 'admin', undefined]) {
    const d = delivery('user.deleted', { userId: page.guestId, by });
    const answer = await send(d);
    assert.equal(answer.body.outcome, 'logged');
    assert.equal((await logged(d.id))?.reason, by ?? 'unknown');
  }
  assert.equal((await row(page.siteId))?.status, 'unpublished');
});

test('a deleted workspace frees its page only when an idle guest made it', async () => {
  const page = await guestPage('ws-gone');
  const answer = await send(
    delivery('workspace.deleted', { workspaceId: page.workspaceId })
  );
  assert.equal(answer.body.outcome, 'freed');
  assert.equal((await row(page.siteId))?.status, 'deleted');

  // A real account's page in the same state stays as it is.
  const store = siteStore(db, { workspaceId: 'ws-real-page' });
  const real = await store.create('real-page', starterBlocks('Christmas'));
  assert.ok(real);
  const kept = await send(
    delivery('workspace.deleted', { workspaceId: 'ws-real-page' })
  );
  assert.equal(kept.body.outcome, 'logged');
  assert.equal((await row(real.id))?.status, 'unpublished');

  const none = await send(
    delivery('workspace.deleted', { workspaceId: 'ws-no-page' })
  );
  assert.equal(none.body.outcome, 'no-site');
});

test('a guest page the guest deleted is freed too, keeping what it was', async () => {
  const page = await guestPage('guest-deleted');
  assert.ok(await page.store.deleteSite(page.siteId));
  const answer = await send(guestExpired(page.guestId));
  assert.equal(answer.body.outcome, 'freed');
  const before = await db
    .prepare('SELECT status_before_delete AS was FROM sites WHERE id = ?1')
    .bind(page.siteId)
    .first<{ was: string }>();
  assert.equal(before?.was, 'unpublished');
  // It can't be brought back any more.
  assert.equal(await page.store.restoreSite(page.siteId), false);
});

test('a guest with several pages: all of them go, and the purge hook may fail', async () => {
  const one = await guestPage('many-one', 'guest-many');
  const two = await guestPage('many-two', 'guest-many');
  const d = guestExpired('guest-many');
  const answer = await send(d, async () => {
    throw new Error('bucket down');
  });
  assert.equal(answer.status, 200);
  assert.equal(answer.body.outcome, 'freed');
  assert.equal((await row(one.siteId))?.status, 'deleted');
  assert.equal((await row(two.siteId))?.status, 'deleted');
  assert.equal((await logged(d.id))?.site_id, null);
  // The next purge while creators use the app removes them.
  await purgeDeletedSites(db, emptyBucket);
  assert.ok((await row(one.siteId))?.purgedAt);
});

test('the staff screen names the new outcome', () => {
  assert.match(OUTCOME_WORDS.freed, /guest/);
});
