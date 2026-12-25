// Who sells on a site and the day of its first order (migration 0094),
// against a local D1 with the real migrations. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { migratedD1 } from '../../test/d1.ts';
import { groupedD1 } from '../../test/selling-groups.ts';
import { siteStore } from '../db.ts';
import { purgeDeletedSites } from '../delete-site.ts';
import { noteFirstOrder } from './first-order.ts';
import { keepSellerRef, setSeller } from './switches.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-first-order-'));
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

const DAY = new Date('2026-12-08T10:00:00.000Z');
const LATER = new Date('2026-12-09T10:00:00.000Z');

async function newSite(name: string) {
  const store = siteStore(db, { workspaceId: `ws-${name}` });
  const site = await store.create(name);
  assert.ok(site);
  return { store, id: site.id };
}

const facts = (id: string) =>
  db
    .prepare(
      `SELECT status, first_order_at AS first, close_reason AS reason,
       deleted_at AS deleted, status_before_delete AS was,
       seller_ref AS seller FROM sites WHERE id = ?1`
    )
    .bind(id)
    .first();

const sellersOf = async (id: string) =>
  (
    await db
      .prepare(
        `SELECT seller_id AS seller, from_at AS since, to_at AS until
         FROM site_sellers WHERE site_id = ?1 ORDER BY from_at`
      )
      .bind(id)
      .all()
  ).results;

test('the first order is noted once and never moves', async () => {
  const { id } = await newSite('first');
  assert.equal((await facts(id))?.first, null);
  assert.equal(await noteFirstOrder(db, id, DAY), true);
  assert.equal(await noteFirstOrder(db, id, LATER), false);
  assert.deepEqual(await facts(id), {
    status: 'unpublished',
    first: DAY.toISOString(),
    reason: null,
    deleted: null,
    was: null,
    seller: null,
  });
  assert.equal(await noteFirstOrder(db, 'no-such-site', DAY), false);
});

test('two orders at the same moment note one day', async () => {
  const { id } = await newSite('race');
  const noted = await Promise.all([
    noteFirstOrder(db, id, DAY),
    noteFirstOrder(db, id, LATER),
  ]);
  assert.deepEqual([...noted].sort(), [false, true]);
});

test('an order paid after the delete brings the site back as offline, and it is never emptied', async () => {
  const { store, id } = await newSite('late');
  assert.equal(await store.deleteSite(id), true);
  assert.equal(await noteFirstOrder(db, id, DAY), true);
  assert.deepEqual(await facts(id), {
    status: 'offline',
    first: DAY.toISOString(),
    reason: 'owner_deleted',
    deleted: null,
    was: null,
    seller: null,
  });
  // Deleted again, and 400 days on: still there, and so is its workspace.
  assert.equal(await store.deleteSite(id), true);
  const bucket = { delete: async () => {} } as never;
  const muchLater = new Date(Date.now() + 400 * 86_400_000);
  assert.equal(await purgeDeletedSites({ DB: db }, bucket, muchLater), 0);
  assert.equal(await store.purged(), false);
});

test('a site Levuche paused comes back as paused', async () => {
  const { store, id } = await newSite('taken-down');
  await db
    .prepare("UPDATE sites SET status = 'paused' WHERE id = ?1")
    .bind(id)
    .run();
  assert.equal(await store.deleteSite(id), true);
  await noteFirstOrder(db, id, DAY);
  assert.equal((await facts(id))?.status, 'paused');
});

test('a site keeps its seller once, in both places', async () => {
  const { id } = await newSite('seller');
  assert.equal(await keepSellerRef(db, id, 'seller-1', DAY), true);
  assert.equal(await keepSellerRef(db, id, 'seller-1', LATER), false);
  // One already kept is never replaced by a read.
  assert.equal(await keepSellerRef(db, id, 'seller-2', LATER), false);
  assert.equal((await facts(id))?.seller, 'seller-1');
  assert.deepEqual(await sellersOf(id), [
    { seller: 'seller-1', since: DAY.toISOString(), until: null },
  ]);
});

test('a new seller ends the row of the one before, which stays', async () => {
  const { id } = await newSite('handed');
  await setSeller(db, id, 'seller-old', DAY);
  assert.equal(await setSeller(db, id, 'seller-new', LATER), true);
  assert.equal(await setSeller(db, id, 'seller-new', LATER), true);
  assert.equal((await facts(id))?.seller, 'seller-new');
  assert.deepEqual(await sellersOf(id), [
    {
      seller: 'seller-old',
      since: DAY.toISOString(),
      until: LATER.toISOString(),
    },
    { seller: 'seller-new', since: LATER.toISOString(), until: null },
  ]);
  await assert.rejects(
    db.prepare('DELETE FROM site_sellers').run(),
    /site_sellers rows stay/
  );
});

test('a seller of another site never moves, and nothing changes', async (t) => {
  const mine = await newSite('mine');
  const other = await newSite('other');
  await setSeller(db, mine.id, 'seller-mine', DAY);
  await setSeller(db, other.id, 'seller-other', DAY);
  const log = t.mock.method(console, 'error', () => {});
  assert.equal(await setSeller(db, other.id, 'seller-mine', LATER), false);
  assert.equal(log.mock.callCount(), 1);
  assert.equal((await facts(other.id))?.seller, 'seller-other');
  assert.deepEqual(await sellersOf(other.id), [
    { seller: 'seller-other', since: DAY.toISOString(), until: null },
  ]);
  assert.equal((await sellersOf(mine.id)).length, 1);
});
