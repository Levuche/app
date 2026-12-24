// Removing deleted sites for good (#26), against a local D1 with the real
// migrations and an R2 bucket in memory. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { RESTORE_DAYS, siteStore, takenHandles } from './db.ts';
import { PURGE_BATCH, purgeDeletedSites } from './delete-site.ts';
import { policyStore } from './policy-store.ts';
import { shortLinkStore } from './short-link-store.ts';
import { type FileBucket, fileKey, fontKey } from './files.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';
import { serviceOrderStore } from './selling/service-orders.ts';
import { serviceFileKey } from './selling/service-progress.ts';
import { buyerEmailStore } from './selling/buyer-email-store.ts';
import { tipMessageStore } from './selling/tips.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-delete-'));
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

/** The keys an R2 bucket in memory holds, and the bucket. */
function memoryBucket(keys: string[]) {
  const objects = new Set(keys);
  const bucket: FileBucket = {
    async put(key) {
      objects.add(key);
    },
    async get() {
      return null;
    },
    async delete(keys) {
      for (const key of [keys].flat()) objects.delete(key);
    },
  };
  return { bucket, objects };
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

/** A published site with a picture, deleted `days` ago. */
async function deletedSite(workspaceId: string, handle: string, days: number) {
  const store = siteStore(db, { workspaceId });
  const site = await store.create(handle, starterBlocks('Gone'));
  assert.ok(site);
  // A policy, published and pinned by the page version.
  const policy = await policyStore(db, { workspaceId }).create(
    site.id,
    'privacy',
    { title: 'Privacy policy', description: '', slug: 'privacy', body: '' }
  );
  assert.ok(policy && typeof policy === 'object');
  await policyStore(db, { workspaceId }).publish(site.id, policy.id, {
    note: null,
    by: 'u',
  });
  await store.publish(site.id, 'u', null);
  const pinned = await db
    .prepare('SELECT count(*) AS n FROM version_policies WHERE site_id = ?1')
    .bind(site.id)
    .first<{ n: number }>();
  assert.equal(pinned?.n, 1);
  // A short link (#30).
  assert.ok(
    await shortLinkStore(db, { workspaceId }).create(
      site.id,
      {
        name: 'spring',
        target: 'https://shop.example.com',
        source: '',
        medium: '',
        campaign: '',
      },
      'u'
    )
  );
  const fileId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO files (id, site_id, type, bytes, width, height, uploaded_by)
       VALUES (?1, ?2, 'image/png', 10, 1, 1, 'u')`
    )
    .bind(fileId, site.id)
    .run();
  await db
    .prepare(
      `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count)
       VALUES (?1, '2026-12-01', 'view', 'total', '', 4)`
    )
    .bind(site.id)
    .run();
  // An uploaded font (C11).
  const fontId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO site_fonts (id, site_id, format, bytes, uploaded_by)
       VALUES (?1, ?2, 'woff2', 10, 'u')`
    )
    .bind(fontId, site.id)
    .run();
  // A fan's message with a tip (#361): personal data, so it goes too.
  assert.ok(
    await tipMessageStore(db).save(
      site.id,
      createHash('sha256').update(workspaceId).digest('hex').slice(0, 24),
      'Thanks for the show'
    )
  );
  // An email to buyers (#279), its copies and who asked to stop.
  const queued = await buyerEmailStore(db, site.id).queue({
    sentBy: 'u1',
    seller: 'Test seller',
    email: { subject: 'News', body: 'Hello' },
    itemId: null,
    people: [{ orderId: 'a'.repeat(24), yesAt: '2026-12-01', itemIds: [] }],
  });
  assert.ok('id' in queued);
  await db
    .prepare('INSERT INTO buyer_email_stops VALUES (?1, ?2, ?3)')
    .bind(site.id, 'a'.repeat(64), '2026-12-02')
    .run();
  // A buyer's answers to a service's questions (#395): the same.
  await serviceOrderStore(db).start({
    siteId: site.id,
    orderId: createHash('sha256')
      .update(`service-${workspaceId}`)
      .digest('hex')
      .slice(0, 24),
    blockId: 'b1',
    title: 'A made-up portrait',
    package: null,
    deliveryDays: 7,
    orderToken: 'made-up',
    answers: [{ key: 'brief', question: 'Brief?', answer: 'A cat' }],
  });
  await db
    .prepare('UPDATE service_orders SET file_id = ?2 WHERE site_id = ?1')
    .bind(site.id, `work-${site.id}`)
    .run();
  // A discarded draft, kept so it could be put back (app#1061).
  const [home] = await store.pages(site.id);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.ok(await store.addBlock(home.id, 'text', { text: 'Try' }));
  assert.equal((await store.discardDraft(site.id, 'u')).ok, true);
  await store.deleteSite(site.id);
  await db
    .prepare('UPDATE sites SET deleted_at = ?2 WHERE id = ?1')
    .bind(site.id, daysAgo(days))
    .run();
  return { store, site, fileId, fontId };
}

const count = async (table: string, siteId: string) =>
  (
    await db
      .prepare(`SELECT count(*) AS n FROM ${table} WHERE site_id = ?1`)
      .bind(siteId)
      .first<{ n: number }>()
  )?.n;

test('a site past RESTORE_DAYS is removed for good and its address freed', async () => {
  const old = await deletedSite('ws-purge-old', 'purge-old', RESTORE_DAYS + 1);
  const recent = await deletedSite('ws-purge-new', 'purge-new', 2);
  const { bucket, objects } = memoryBucket([
    fileKey(old.fileId),
    fileKey(recent.fileId),
    fontKey(old.fontId),
    fontKey(recent.fontId),
    serviceFileKey(`work-${old.site.id}`),
    serviceFileKey(`work-${recent.site.id}`),
  ]);

  assert.equal(await purgeDeletedSites(db, bucket), 1);

  // The old one: content, picture and address gone; the row stays, emptied.
  assert.equal(objects.has(fileKey(old.fileId)), false);
  assert.equal(objects.has(fontKey(old.fontId)), false);
  assert.equal(objects.has(serviceFileKey(`work-${old.site.id}`)), false);
  for (const table of [
    'pages',
    'versions',
    'files',
    'site_fonts',
    'handles',
    'policies',
    'version_policies',
    'short_links',
    'page_addresses',
    'page_stats_daily',
    'discarded_drafts',
    'tip_messages',
    'buyer_emails',
    'buyer_email_recipients',
    'buyer_email_stops',
    'service_orders',
    'order_answers',
  ])
    assert.equal(await count(table, old.site.id), 0, table);
  assert.equal(await old.store.current(), undefined);
  assert.equal(await old.store.purged(), true);
  assert.equal(await old.store.restoreSite(old.site.id), false);
  assert.deepEqual([...(await takenHandles(db, ['purge-old']))], []);

  // The recent one is untouched and can still come back.
  assert.equal(objects.has(fileKey(recent.fileId)), true);
  assert.equal(objects.has(fontKey(recent.fontId)), true);
  assert.equal(objects.has(serviceFileKey(`work-${recent.site.id}`)), true);
  assert.equal(await count('pages', recent.site.id), 1);
  assert.equal(await count('policies', recent.site.id), 1);
  assert.equal(await count('short_links', recent.site.id), 1);
  assert.equal(await count('page_stats_daily', recent.site.id), 1);
  assert.equal(await count('discarded_drafts', recent.site.id), 1);
  assert.equal(await count('tip_messages', recent.site.id), 1);
  assert.equal(await count('buyer_emails', recent.site.id), 1);
  assert.equal(await count('buyer_email_stops', recent.site.id), 1);
  assert.equal(await count('service_orders', recent.site.id), 1);
  assert.equal(await count('order_answers', recent.site.id), 1);
  assert.equal(await recent.store.restoreSite(recent.site.id), true);

  // Nothing left to remove.
  assert.equal(await purgeDeletedSites(db, bucket), 0);
});

test('one call removes at most PURGE_BATCH sites', async () => {
  for (let i = 0; i <= PURGE_BATCH; i += 1)
    await deletedSite(`ws-batch-${i}`, `batch-${i}`, RESTORE_DAYS + 3);
  const { bucket } = memoryBucket([]);
  assert.equal(await purgeDeletedSites(db, bucket), PURGE_BATCH);
  assert.equal(await purgeDeletedSites(db, bucket), 1);
});
