// Removing deleted sites for good (#26), against a local D1 with the real
// migrations and an R2 bucket in memory. Run with `npm test`.
import assert from 'node:assert/strict';
import { queueSignup } from './email-tools.ts';
import { eventAddresses, queueEvent } from './event-sends.ts';
import { pageTools } from './page-tools.ts';
import { summaryChoices } from './team-summaries.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { RESTORE_DAYS, siteStore, takenHandles } from './db.ts';
import {
  PURGE_BATCH,
  purgeDeletedSites,
  removePurgedWorkspace,
} from './delete-site.ts';
import { policyStore } from './policy-store.ts';
import { shortLinkStore } from './short-link-store.ts';
import { type FileBucket, fileKey, fontKey } from './files.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';
import { storeFormAnswer } from './forms.ts';
import { groupedD1 } from '../test/selling-groups.ts';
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
  db = groupedD1(proxy.env.DB);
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
      'Thanks for the show',
      null
    )
  );
  // An email to buyers (#279), its copies and who asked to stop.
  const queued = await buyerEmailStore(db, site.id).queue({
    sentBy: 'u1',
    sellerId: null,
    seller: 'Test seller',
    email: { subject: 'News', body: 'Hello' },
    itemId: null,
    audience: 'everyone',
    people: [{ orderId: 'a'.repeat(24), yesAt: '2026-12-01', itemIds: [] }],
  });
  assert.ok('id' in queued);
  await db
    .prepare('INSERT INTO buyer_email_stops VALUES (?1, ?2, ?3)')
    .bind(site.id, 'a'.repeat(64), '2026-12-02')
    .run();
  // A reminder of an unpaid checkout, and a newsletter sign-up (#279).
  await db
    .prepare(
      `INSERT INTO checkout_reminders (order_id, id, site_id, asked_at)
       VALUES (?1, lower(hex(randomblob(16))), ?1, '2026-12-01')`
    )
    .bind(site.id)
    .run();
  // A request to the built-in AI, and the page it kept for Undo.
  const request = `${site.id}-`.padEnd(36, '0').slice(0, 36);
  await db.batch([
    db
      .prepare(
        `INSERT INTO ai_requests (id, site_id, page_id, user_id, turn_of,
         provider, made_at)
         SELECT ?2, site_id, id, 'user-1', 'luna', 'luna', '2026-12-01'
         FROM pages WHERE site_id = ?1 LIMIT 1`
      )
      .bind(site.id, request),
    db
      .prepare(
        `INSERT INTO ai_undo (page_id, site_id, request_id, page, made_at)
         SELECT id, site_id, ?2, '{}', '2026-12-01'
         FROM pages WHERE site_id = ?1 LIMIT 1`
      )
      .bind(site.id, request),
  ]);
  const answerId = await storeFormAnswer(db, {
    siteId: site.id,
    pagePath: '',
    blockId: 'n1',
    version: 1,
    answers: [],
  });
  await db
    .prepare(
      `INSERT INTO news_signups (id, site_id, answer_id, email_key,
       seller_name, wording_version, asked_at)
       VALUES (lower(hex(randomblob(16))), ?1, ?2, ?3, 'Test', '1', '2026-12-01')`
    )
    .bind(site.id, answerId, 'a'.repeat(64))
    .run();
  // A tool on it, and that it wanted one with no domain.
  const tools = pageTools(db, site.id);
  await tools.save('clarity', 'ab12cd34ef', 'u');
  await tools.wish('u');
  await tools.makeTest('u');
  // Where its events went, and one still to send.
  await eventAddresses(db, site.id).add(
    'https://hooks.example.com/a',
    ['form.answered'],
    'u1'
  );
  await queueEvent(db, site.id, 'form.answered', answerId);
  // An email tool, whose key goes the moment the page is deleted.
  const toolId = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO email_tools (id, site_id, tool, key_sealed, key_end, key_at,
         list_id, made_by, made_at, connected_at)
       VALUES (?1, ?2, 'kit', ?3, 'made', ?4, '101', 'u1', ?4, ?4)`
    )
    .bind(toolId, site.id, 'x'.repeat(40), '2026-12-30')
    .run();
  assert.equal((await queueSignup(db, site.id, answerId)).length, 1);
  // Someone who turned a summary email off, and one that went.
  await summaryChoices(db, site.id, 'u1').save([]);
  await db
    .prepare(
      "INSERT INTO summary_runs VALUES (?1, 'week', '2026-12-07', '2026-12-14')"
    )
    .bind(site.id)
    .run();
  // A buyer's answers to a service's questions (#395): the same.
  await serviceOrderStore(db).start({
    siteId: site.id,
    sellerId: null,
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

/** A press on Put on sale: from then on a buyer could have paid. */
const putOnSale = (siteId: string) =>
  db
    .prepare(
      `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
       VALUES (?1, ?2, 'block-1', 'item-1', 'default', 'p1', 1200, 'usd',
       'download', ?3, 't1', 'user-1')`
    )
    .bind(`sale-${siteId}`, siteId, 'a'.repeat(64))
    .run();

/** Every table that holds rows of a site, with how many. */
async function rowsOf(siteId: string) {
  const { results: tables } = await db
    .prepare(
      `SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) c
       WHERE m.type = 'table' AND c.name = 'site_id' ORDER BY m.name`
    )
    .all<{ name: string }>();
  const rows: Record<string, number> = {};
  for (const { name } of tables) rows[name] = (await count(name, siteId)) ?? 0;
  return rows;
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

  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 1);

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
    'checkout_reminders',
    'news_signups',
    'form_answers',
    'event_sends',
    'event_addresses',
    'page_tools',
    'page_tool_changes',
    'page_tool_wishes',
    'page_tool_tests',
    'email_tool_sends',
    'email_tools',
    'summary_stops',
    'summary_runs',
    'service_orders',
    'order_answers',
    'ai_requests',
    'ai_undo',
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
  assert.equal(await count('checkout_reminders', recent.site.id), 1);
  assert.equal(await count('news_signups', recent.site.id), 1);
  // But the keys to its email tools went at once.
  assert.equal(await count('email_tools', recent.site.id), 0);
  assert.equal(await count('email_tool_sends', recent.site.id), 0);
  assert.equal(await count('event_addresses', recent.site.id), 1);
  assert.equal(await count('event_sends', recent.site.id), 1);
  assert.equal(await count('page_tools', recent.site.id), 1);
  assert.equal(await count('page_tool_changes', recent.site.id), 1);
  assert.equal(await count('page_tool_wishes', recent.site.id), 1);
  assert.equal(await count('summary_stops', recent.site.id), 3);
  assert.equal(await count('summary_runs', recent.site.id), 1);
  assert.equal(await count('service_orders', recent.site.id), 1);
  assert.equal(await count('order_answers', recent.site.id), 1);
  assert.equal(await recent.store.restoreSite(recent.site.id), true);

  // Nothing left to remove.
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 0);
});

test('one call removes at most PURGE_BATCH sites', async () => {
  for (let i = 0; i <= PURGE_BATCH; i += 1)
    await deletedSite(`ws-batch-${i}`, `batch-${i}`, RESTORE_DAYS + 3);
  const { bucket } = memoryBucket([]);
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), PURGE_BATCH);
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 1);
});

test('a site that was put on sale is never emptied, and never fills the batch', async () => {
  // Deleted first, so they are the first the purge would look at.
  const sold = [];
  for (let i = 0; i < PURGE_BATCH; i += 1) {
    const one = await deletedSite(`ws-sold-${i}`, `sold-${i}`, 90);
    await putOnSale(one.site.id);
    sold.push(one);
  }
  const never = await deletedSite('ws-unsold', 'unsold', RESTORE_DAYS + 1);
  const [first] = sold;
  const before = await rowsOf(first.site.id);
  assert.ok(before.pages && before.service_orders && before.handles);
  const { bucket, objects } = memoryBucket([
    fileKey(first.fileId),
    fontKey(first.fontId),
    serviceFileKey(`work-${first.site.id}`),
    fileKey(never.fileId),
  ]);

  // The one without a press goes, though five older ones stand before it.
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 1);
  assert.equal(await never.store.purged(), true);
  assert.equal(objects.has(fileKey(never.fileId)), false);

  // The one with a press keeps every row, its files and its workspace.
  assert.deepEqual(await rowsOf(first.site.id), before);
  assert.equal(objects.has(fileKey(first.fileId)), true);
  assert.equal(objects.has(fontKey(first.fontId)), true);
  assert.equal(objects.has(serviceFileKey(`work-${first.site.id}`)), true);
  for (const one of sold) assert.equal(await one.store.purged(), false);
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 0);
});

test('a workspace goes only with a site that never sold', async () => {
  const gone = await deletedSite('ws-gone', 'gone', RESTORE_DAYS + 1);
  const { bucket } = memoryBucket([]);
  const asked: string[] = [];
  const remove = async (id: string) => {
    asked.push(id);
  };
  // Not emptied yet: Buildbase isn't asked.
  assert.equal(await removePurgedWorkspace(db, 'ws-gone', remove), false);
  assert.equal(await purgeDeletedSites({ DB: db }, bucket), 1);
  assert.equal(await removePurgedWorkspace(db, 'ws-gone', remove), true);
  assert.deepEqual(asked, ['ws-gone']);

  // Emptied, though a product of it was once put on sale: kept.
  await putOnSale(gone.site.id);
  assert.equal(await removePurgedWorkspace(db, 'ws-gone', remove), false);
  assert.deepEqual(asked, ['ws-gone']);
});

test('Buildbase refusing or not answering keeps everything, with one log line', async (t) => {
  const { store, site } = await deletedSite(
    'ws-busy',
    'busy',
    RESTORE_DAYS + 1
  );
  assert.equal(await purgeDeletedSites({ DB: db }, memoryBucket([]).bucket), 1);
  const before = await rowsOf(site.id);
  const log = t.mock.method(console, 'warn', () => {});
  // An error sends the team mail (docs/DEPLOY.md), and this can come daily.
  const mailed = t.mock.method(console, 'error', () => {});
  for (const reason of ['403 Forbidden', 'fetch failed']) {
    log.mock.resetCalls();
    const went = await removePurgedWorkspace(db, 'ws-busy', () =>
      Promise.reject(new Error(reason))
    );
    assert.equal(went, false);
    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(JSON.parse(String(log.mock.calls[0].arguments[0])), {
      message: 'Could not delete the workspace of a removed site',
      workspaceId: 'ws-busy',
      error: reason,
    });
  }
  assert.equal(mailed.mock.callCount(), 0);
  // The row is still there to find it by on the next visit.
  assert.equal(await store.purged(), true);
  assert.deepEqual(await rowsOf(site.id), before);
});
