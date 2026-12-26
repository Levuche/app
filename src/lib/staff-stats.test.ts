// The staff growth view (#464) against a local D1 with the real migrations
// and the stand-in SQL API: platform totals with today from Analytics
// Engine, activation, growing pages, and D10's folding of small values.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { standInFetch } from '../test/analytics-engine.mjs';
import { siteStore } from './db.ts';
import { utcDay, type ReaderConfig } from './page-stats.ts';
import { foldSmall, readStaffStats } from './staff-stats.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-staff-stats-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;
const NOW = new Date();
const ago = (n: number) => utcDay(NOW, n);
const ids: Record<string, string> = {};
const points: unknown[] = [];

const reader = (status?: number): ReaderConfig => ({
  token: 't',
  accountId: 'a'.repeat(32),
  dataset: 'levuche_page_stats',
  fetch: standInFetch(points as never, { status }) as unknown as typeof fetch,
});

async function row(
  site: string,
  day: string,
  kind: string,
  dim: string,
  value: string,
  count: number
) {
  await db
    .prepare(
      'INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count) VALUES (?1, ?2, ?3, ?4, ?5, ?6)'
    )
    .bind(site, day, kind, dim, value, count)
    .run();
}

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  for (const handle of ['grows', 'steady', 'gone']) {
    const store = siteStore(db, { workspaceId: `ws-${handle}` });
    const site = await store.create(handle);
    assert.ok(site);
    assert.equal(await store.publish(site.id, 'u1', null), 1);
    ids[handle] = site.id;
  }
  await db
    .prepare("UPDATE sites SET status = 'deleted' WHERE id = ?1")
    .bind(ids.gone)
    .run();
  // grows: 12 views and 2 clicks yesterday, 2 views the week before.
  await row(ids.grows, ago(1), 'view', 'total', '', 12);
  await row(ids.grows, ago(1), 'link', 'total', '', 2);
  await row(ids.grows, ago(1), 'view', 'channel', 'tiktok', 9);
  await row(ids.grows, ago(1), 'view', 'channel', 'search', 3);
  await row(ids.grows, ago(1), 'view', 'referrer', 'www.google.com', 3);
  await row(ids.grows, ago(10), 'view', 'total', '', 2);
  await row(
    ids.grows,
    ago(1),
    'link',
    'link',
    ['b1.0', 'link-list', 'shop.example', '/hat', 'Shop'].join('\t'),
    7
  );
  await row(
    ids.grows,
    ago(1),
    'link',
    'link',
    [
      'footer.made_with',
      'footer',
      'levuche.com',
      '/',
      'Made with Levuche',
    ].join('\t'),
    1
  );
  // steady: 4 views a day, one from a rare channel, one a rare referrer.
  await row(ids.steady, ago(2), 'view', 'total', '', 4);
  await row(ids.steady, ago(9), 'view', 'total', '', 4);
  await row(ids.steady, ago(2), 'view', 'channel', 'tiktok', 3);
  await row(ids.steady, ago(2), 'view', 'channel', 'pinterest', 1);
  await row(ids.steady, ago(2), 'view', 'referrer', 'tiny.example', 1);
  // gone: deleted, so none of this shows.
  await row(ids.gone, ago(1), 'view', 'total', '', 500);
  await row(ids.gone, ago(1), 'view', 'channel', 'reddit', 500);
  // Today, in Analytics Engine: 2 views on steady, 50 on the deleted page.
  const blobs = (kind: string) => {
    const all = Array.from({ length: 20 }, () => '');
    all[0] = kind;
    all[11] = 'direct';
    all[19] = '2';
    return all;
  };
  for (const [site, n] of [
    [ids.steady, 2],
    [ids.gone, 50],
  ] as const)
    for (let i = 0; i < n; i += 1)
      points.push({
        timestamp: `${ago(0)}T07:00:00.000Z`,
        index1: site,
        dataset: 'levuche_page_stats',
        blobs: blobs('view'),
      });
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

test('values seen fewer than 5 times fold into (other) (D10)', () => {
  assert.deepEqual(
    foldSmall([
      { value: 'tiktok', count: 12 },
      { value: 'pinterest', count: 1 },
      { value: 'reddit', count: 4 },
      { value: '(other)', count: 2 },
      { value: 'search', count: 5 },
    ]),
    [
      { value: 'tiktok', count: 12 },
      { value: 'search', count: 5 },
      { value: '(other)', count: 7 },
    ]
  );
  assert.deepEqual(foldSmall([]), []);
});

test('the staff view: totals with today, activation, growing pages, folded lists', async () => {
  const stats = await readStaffStats(reader(), db, 30, NOW);
  assert.equal(stats.days.length, 30);
  assert.equal(stats.todayRead, true);
  assert.equal(stats.through, ago(0));
  const day = (d: string) => stats.days.find((one) => one.day === d)!;
  assert.deepEqual(day(ago(1)), {
    day: ago(1),
    views: 12,
    clicks: 2,
    activePages: 1,
  });
  // Today: steady's 2 views; the deleted page's 50 never count.
  assert.deepEqual(day(ago(0)), {
    day: ago(0),
    views: 2,
    clicks: 0,
    activePages: 1,
  });
  assert.equal(stats.livePages, 2);
  // Both kept pages were first published today; grows' 7 days have none of
  // yesterday's views (before its publish), so neither is activated yet.
  assert.equal(stats.published, 2);
  assert.equal(stats.activated, 0);

  assert.deepEqual(
    stats.growing.map((g) => [
      g.handle,
      g.views,
      g.viewsBefore,
      g.growth,
      g.topChannel,
    ]),
    [
      ['grows', 12, 2, '+500%', 'tiktok'],
      ['steady', 4, 4, 'same', 'tiktok'],
    ]
  );
  // Pinterest (1) folds; reddit (deleted page) never shows.
  assert.deepEqual(stats.channels, [
    { value: 'tiktok', count: 12 },
    { value: '(other)', count: 4 },
  ]);
  assert.deepEqual(stats.referrers, [{ value: '(other)', count: 4 }]);
  assert.deepEqual(stats.destinations, [{ value: 'shop.example', count: 7 }]);
  assert.deepEqual(stats.blockTypes, [{ value: 'link-list', count: 7 }]);
  assert.deepEqual(stats.levucheLinks, [{ value: 'made_with', count: 1 }]);
  assert.equal(stats.missedClicks, 0);
});

test('short link clicks that couldn’t be saved are counted for the team, and in no page’s numbers (#1506)', async () => {
  const before = await readStaffStats(reader(), db, 7, NOW);
  const missed = (day: string) => ({
    timestamp: `${day}T07:00:00.000Z`,
    index1: 'missed-click',
    dataset: 'levuche_page_stats',
    blobs: ['missed-click'],
  });
  const added = [missed(ago(0)), missed(ago(3)), missed(ago(20))];
  points.push(...added);
  try {
    const after = await readStaffStats(reader(), db, 7, NOW);
    assert.deepEqual(after, { ...before, missedClicks: 2 });
  } finally {
    points.splice(points.length - added.length, added.length);
  }
  // Analytics Engine down: said, not shown as none.
  const error = console.error;
  console.error = () => undefined;
  try {
    const down = await readStaffStats(reader(500), db, 7, NOW);
    assert.equal(down.missedClicks, null);
  } finally {
    console.error = error;
  }
});

test('the staff view waits for the database twice, and Analytics Engine beside it', async () => {
  const batches: number[] = [];
  let prepared = 0;
  let answering = false;
  const counted = {
    prepare: (sql: string) => {
      prepared++;
      return db.prepare(sql);
    },
    batch: async (statements: Parameters<D1Database['batch']>[0]) => {
      batches.push(statements.length);
      answering = true;
      const answer = await db.batch(statements);
      answering = false;
      return answer;
    },
  } as D1Database;
  const real = reader();
  const besideD1: boolean[] = [];
  const config: ReaderConfig = {
    ...real,
    fetch: (...args: Parameters<typeof fetch>) => {
      besideD1.push(answering);
      return real.fetch!(...args);
    },
  };
  assert.deepEqual(
    await readStaffStats(config, counted, 30, NOW),
    await readStaffStats(reader(), db, 30, NOW)
  );
  // Eight in one trip, then the growing pages' channels.
  assert.deepEqual(batches, [8]);
  assert.equal(prepared, 9);
  assert.deepEqual(besideD1, [true, true]);
});

test('activation: 10 views and a click within 7 days of the first publish', async () => {
  const store = siteStore(db, { workspaceId: 'ws-active' });
  const site = await store.create('active');
  assert.ok(site);
  assert.equal(await store.publish(site.id, 'u1', null), 1);
  // Published 3 days ago, then used.
  await db
    .prepare('UPDATE versions SET published_at = ?2 WHERE site_id = ?1')
    .bind(site.id, `${ago(3)}T10:00:00.000Z`)
    .run();
  await row(site.id, ago(2), 'view', 'total', '', 10);
  await row(site.id, ago(2), 'click', 'total', '', 1);
  const stats = await readStaffStats(reader(), db, 7, NOW);
  assert.equal(stats.published, 3);
  assert.equal(stats.activated, 1);
});

test('when Analytics Engine can’t answer, the table ends yesterday', async () => {
  const stats = await readStaffStats(reader(500), db, 7, NOW);
  assert.equal(stats.todayRead, false);
  assert.equal(stats.through, ago(1));
  assert.equal(stats.days.at(-1)?.views, 0);
});
