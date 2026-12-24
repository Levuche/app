// Live sections kept up to date on live pages (#253), against a local D1
// with the real migrations, an in-memory bucket and a stand-in blog: which
// are noted and due, that the version and the draft never change, that a
// page shows the newer read, what a read that gets nothing leaves, and
// which pictures are cleared. Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import type { FileBucket } from './files.ts';
import { migratedD1 } from '../test/d1.ts';
import { blogFeed, jpeg, madeUpWeb } from '../test/live-sources.ts';

// After load-ui, so @levuche/ui loads through its hooks.
const { siteStore } = await import('./db.ts');
const { sweepFiles } = await import('./files.ts');
const { dueReads, noteLiveSections, runLiveRefresh, waitHours, withLiveReads } =
  await import('./live-refresh.ts');
type SiteSnapshot = import('./db.ts').SiteSnapshot;
type LiveData = import('./live-sections.ts').LiveData;

const dir = mkdtempSync(join(tmpdir(), 'levuche-live-refresh-'));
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

const APP = 'https://app.test-levuche.org';
const FEED = 'https://blog.example.com/feed';
const PICTURE = (n: number) => `https://blog.example.com/${n}.jpg`;
const HOUR = 3_600_000;

function memoryBucket() {
  const objects = new Map<string, Uint8Array>();
  const bucket: FileBucket = {
    async put(key, value) {
      objects.set(key, value as Uint8Array);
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

const web = () =>
  madeUpWeb({
    [FEED]: blogFeed([
      { title: 'One', day: '2026-11-01', picture: PICTURE(1) },
    ]),
    [PICTURE(1)]: { picture: jpeg(40, 30) },
    [PICTURE(2)]: { picture: jpeg(60, 30) },
  });

/** A live page with a blog's posts, read and published as given. */
async function blogOn(handle: string, props: Record<string, unknown> = {}) {
  const store = siteStore(db, { workspaceId: `ws-${handle}` });
  const site = await store.create(handle, [
    { type: 'creator-header', props: { name: 'Blog' } },
  ]);
  assert.ok(site);
  const [home] = await store.pages(site.id);
  const block = await store.addBlock(home.id, 'latest-posts', {
    feed: FEED,
    ...props,
  });
  assert.ok(block);
  const number = await store.publish(site.id, 'creator-1', null);
  assert.ok(number);
  return { store, site, block };
}

const rowOf = (blockId: string) =>
  db
    .prepare(
      `SELECT source, data, read_at AS readAt, changed_at AS changedAt,
         next_at AS nextAt, misses FROM live_reads WHERE block_id = ?1`
    )
    .bind(blockId)
    .first<{
      source: string;
      data: string | null;
      readAt: string | null;
      changedAt: string | null;
      nextAt: string;
      misses: number;
    }>();

async function liveSnapshot(siteId: string) {
  const row = await db
    .prepare(
      `SELECT v.snapshot, (SELECT max(changed_at) FROM live_reads
         WHERE site_id = s.id) AS changedAt
       FROM sites s JOIN versions v ON v.site_id = s.id
         AND v.number = s.live_version WHERE s.id = ?1`
    )
    .bind(siteId)
    .first<{ snapshot: string; changedAt: string | null }>();
  assert.ok(row);
  return {
    published: JSON.parse(row.snapshot) as SiteSnapshot,
    changedAt: row.changedAt,
  };
}

/** The titles the live page shows for its blog section. */
async function titlesShown(siteId: string) {
  const { published, changedAt } = await liveSnapshot(siteId);
  const shown = await withLiveReads(db, siteId, published, changedAt);
  const props = shown.pages[0].blocks.find((one) => one.type === 'latest-posts')
    ?.props as { data?: LiveData };
  return (props.data?.shown as { title: string }[] | undefined)?.map(
    (one) => one.title
  );
}

/** Moves every row but this block's far off, so a run reads only it. */
const only = (blockId: string) =>
  db
    .prepare(
      `UPDATE live_reads SET next_at = '2999-01-01T00:00:00.000Z' WHERE block_id != ?1`
    )
    .bind(blockId)
    .run();

test('a live page shows what came out since, without a publish', async () => {
  const { store, site, block } = await blogOn('live-one');
  const { bucket, objects } = memoryBucket();
  const blog = web();
  const context = { db, bucket, appUrl: APP, fetch: blog.fetch };
  const start = Date.now();

  // Noted once, however often a run looks.
  assert.ok((await noteLiveSections(db, start)) >= 1);
  assert.equal(await noteLiveSections(db, start), 0);
  await only(block.id);
  assert.equal((await dueReads(db, { now: start })).length, 0);

  const first = await runLiveRefresh(context, { now: start + 2 * HOUR });
  assert.equal(first.updated, 1);
  assert.deepEqual(await titlesShown(site.id), ['One']);
  assert.equal(objects.size, 1);
  const row = await rowOf(block.id);
  assert.equal(row?.source, FEED);
  assert.equal(row?.misses, 0);

  // Nothing new: the page's cache key stays, and so does its picture.
  const same = await runLiveRefresh(context, { now: start + 6 * HOUR });
  assert.equal(same.same, 1);
  assert.equal((await rowOf(block.id))?.changedAt, row?.changedAt);
  assert.equal(objects.size, 1);

  // A new post, in the place of the old one, with its own picture.
  blog.answers[FEED] = blogFeed([
    { title: 'Two', day: '2026-11-02', picture: PICTURE(2) },
  ]);
  await db
    .prepare(
      `UPDATE files SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours')`
    )
    .run();
  const second = await runLiveRefresh(context, { now: start + 12 * HOUR });
  assert.equal(second.updated, 1);
  assert.deepEqual(await titlesShown(site.id), ['Two']);
  assert.notEqual((await rowOf(block.id))?.changedAt, row?.changedAt);
  // The old picture is on no page any more; the new one stays.
  assert.equal(objects.size, 1);
  await sweepFiles(db, bucket, site.id);
  assert.equal(objects.size, 1);

  // Neither the version nor the draft was touched.
  const { published } = await liveSnapshot(site.id);
  assert.equal(
    JSON.stringify(published).includes('Two'),
    false,
    'the published version never changes'
  );
  assert.deepEqual((await store.block(block.id))?.props, { feed: FEED });
  assert.deepEqual((await store.sinceLive(site.id))?.changes, []);
});

test('a blog that’s down leaves the page as it was, and is asked less often', async () => {
  const { site, block } = await blogOn('live-down');
  const { bucket } = memoryBucket();
  const blog = web();
  const context = { db, bucket, appUrl: APP, fetch: blog.fetch };
  const start = Date.now();
  await noteLiveSections(db, start);
  await only(block.id);
  await runLiveRefresh(context, { now: start + 2 * HOUR });
  const good = await rowOf(block.id);

  blog.answers[FEED] = { status: 503 };
  let now = start + 6 * HOUR;
  const waits: number[] = [];
  for (let n = 0; n < 6; n++) {
    const run = await runLiveRefresh(context, { now });
    assert.equal(run.missed, 1);
    const next = Date.parse((await rowOf(block.id))!.nextAt);
    waits.push((next - now) / HOUR);
    now = next;
  }
  assert.deepEqual(waits, [6, 12, 24, 48, 48, 48]);
  assert.equal(waitHours('latest-posts', 0), 3);
  assert.deepEqual(await titlesShown(site.id), ['One']);
  const after = await rowOf(block.id);
  assert.equal(after?.data, good?.data);
  assert.equal(after?.readAt, good?.readAt);
  assert.equal(after?.changedAt, good?.changedAt);

  // Back again: read on time once more.
  blog.answers[FEED] = blogFeed([{ title: 'Back', day: '2026-11-03' }]);
  assert.equal((await runLiveRefresh(context, { now })).updated, 1);
  assert.equal((await rowOf(block.id))?.misses, 0);
  assert.deepEqual(await titlesShown(site.id), ['Back']);
});

test('a page published later with a newer read, or another link, shows its own', async () => {
  const { store, site, block } = await blogOn('live-newer');
  const { bucket } = memoryBucket();
  const blog = web();
  const context = { db, bucket, appUrl: APP, fetch: blog.fetch };
  const start = Date.now();
  await noteLiveSections(db, start);
  await only(block.id);
  await runLiveRefresh(context, { now: start + 2 * HOUR });
  assert.deepEqual(await titlesShown(site.id), ['One']);

  const save = async (props: Record<string, unknown>) => {
    const current = await store.block(block.id);
    const done = await store.updateBlockIf(block.id, props, current!.updatedAt);
    assert.ok(done.ok);
    assert.ok(await store.publish(site.id, 'creator-1', null));
  };
  const data = (of: string, title: string): LiveData => ({
    of,
    shown: [{ title, href: 'https://blog.example.com/x' }],
  });
  // Read in the editor after the last read here, then published.
  await save({
    feed: FEED,
    data: data(FEED, 'Newer'),
    updatedAt: new Date(start + 3 * HOUR).toISOString(),
  });
  assert.deepEqual(await titlesShown(site.id), ['Newer']);

  // Another blog: what was read from the first one no longer counts.
  const other = 'https://other.example.com/feed';
  await save({
    feed: other,
    data: data(other, 'Other'),
    updatedAt: new Date(start).toISOString(),
  });
  assert.deepEqual(await titlesShown(site.id), ['Other']);
  // It can't be read now, so it stays as it was published.
  await db
    .prepare('UPDATE live_reads SET next_at = ?2 WHERE block_id = ?1')
    .bind(block.id, new Date(start).toISOString())
    .run();
  const run = await runLiveRefresh(context, { now: start + 5 * HOUR });
  assert.equal(run.missed, 1);
  assert.equal((await rowOf(block.id))?.source, other);
  assert.deepEqual(await titlesShown(site.id), ['Other']);
});

test('a section taken off the page is read no more, nor one on a page that isn’t live', async () => {
  const { store, site, block } = await blogOn('live-gone');
  const { bucket } = memoryBucket();
  const blog = web();
  const context = { db, bucket, appUrl: APP, fetch: blog.fetch };
  const start = Date.now();
  await noteLiveSections(db, start);
  await only(block.id);

  await db
    .prepare(`UPDATE sites SET status = 'offline' WHERE id = ?1`)
    .bind(site.id)
    .run();
  assert.equal((await dueReads(db, { now: start + 9 * HOUR })).length, 0);
  await db
    .prepare(`UPDATE sites SET status = 'live' WHERE id = ?1`)
    .bind(site.id)
    .run();

  assert.ok(await store.removeBlock(block.id));
  assert.ok(await store.publish(site.id, 'creator-1', null));
  const run = await runLiveRefresh(context, { now: start + 9 * HOUR });
  assert.equal(run.gone, 1);
  assert.equal(await rowOf(block.id), null);
  assert.equal(blog.asked.length, 0);
});
