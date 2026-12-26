// Daily page stats in D1 (#460): the nightly job, the 25-month clean-up,
// and reading 12 months back, against a local D1 with the real migrations
// and a stand-in SQL API. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { standInFetch } from '../test/analytics-engine.mjs';
import { siteStore } from './db.ts';
import {
  OTHER,
  purgeOldRollups,
  readRollups,
  readStats,
  rollupRows,
  runRollup,
  TOP_READ,
  topWithOther,
  writeRollup,
} from './page-stats-rollup.ts';
import { starterBlocks } from './starter.ts';
import { migratedD1 } from '../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-stats-'));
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

async function newSite(handle: string) {
  const site = await siteStore(db, { workspaceId: `ws-${handle}` }).create(
    handle,
    starterBlocks(handle)
  );
  assert.ok(site);
  return site.id;
}

const view = (
  site: string,
  day: string,
  channel: string,
  si = 1,
  extra: string[] = []
) => ({
  timestamp: `${day}T08:30:00Z`,
  index1: site,
  sampleInterval: si,
  dataset: 'levuche_page_stats',
  blobs: [
    'view',
    '/',
    'GB',
    'phone',
    '',
    extra[0] ?? '',
    '',
    '',
    '',
    '',
    '',
    channel,
    '',
    '',
    '',
    '',
    '',
    '',
    'get',
    '2',
  ],
});

const rows = async (site: string) =>
  (
    await db
      .prepare(
        'SELECT day, kind, dim, value, count FROM page_stats_daily WHERE site_id = ?1 ORDER BY kind, dim, value'
      )
      .bind(site)
      .all()
  ).results;

test('the top values are kept, and the rest summed as (other)', () => {
  const values = Array.from({ length: 55 }, (_, i) => ({
    value: `v${i}`,
    count: 100 - i,
  }));
  const kept = topWithOther(values);
  assert.equal(kept.length, 51);
  assert.deepEqual(kept.at(-1), {
    value: OTHER,
    count: 50 + 49 + 48 + 47 + 46,
  });
  // An (other) already among the top gets the rest added.
  assert.deepEqual(
    topWithOther(
      [
        { value: OTHER, count: 9 },
        { value: 'a', count: 5 },
        { value: 'b', count: 1 },
      ],
      2
    ),
    [
      { value: OTHER, count: 10 },
      { value: 'a', count: 5 },
    ]
  );
  assert.deepEqual(topWithOther([{ value: 'a', count: 0 }]), []);
});

test('the nightly job writes yesterday’s totals per site, and running it again changes nothing', async () => {
  const a = await newSite('rollup-a');
  const b = await newSite('rollup-b');
  const points = [
    view(a, '2026-12-05', 'instagram', 1, ['ig']),
    view(a, '2026-12-05', 'instagram', 3),
    view(a, '2026-12-05', 'direct'),
    view(a, '2026-12-05', 'self'),
    view(b, '2026-12-05', 'tiktok'),
    // Today and the day before: not yesterday's.
    view(a, '2026-12-06', 'direct'),
    view(a, '2026-12-04', 'direct'),
    // A site that's not in D1 (purged): left out.
    view('00000000-0000-4000-8000-000000000000', '2026-12-05', 'direct'),
  ];
  const config = {
    token: 't',
    accountId: 'c'.repeat(32),
    dataset: 'levuche_page_stats',
    fetch: standInFetch(points, {
      account: 'c'.repeat(32),
    }) as unknown as typeof fetch,
  };
  const now = new Date('2026-12-06T03:00:00Z');
  const first = await runRollup(config, db, { now });
  assert.equal(first.ok, true);
  assert.equal(first.day, '2026-12-05');
  const once = await rows(a);
  const total = once.find((r) => r.dim === 'total');
  // 1 + 3 + 1, the creator's own visit left out.
  assert.deepEqual(total, {
    day: '2026-12-05',
    kind: 'view',
    dim: 'total',
    value: '',
    count: 5,
  });
  assert.deepEqual(
    once.filter((r) => r.dim === 'channel').map((r) => [r.value, r.count]),
    [
      ['direct', 1],
      ['instagram', 4],
      ['self', 1],
    ]
  );
  assert.deepEqual(
    once.filter((r) => r.dim === 'utm_source').map((r) => [r.value, r.count]),
    [
      ['', 4],
      ['ig', 1],
    ]
  );
  assert.equal((await rows(b)).find((r) => r.dim === 'total')?.count, 1);

  // Again, as a re-run for the same day: the same rows.
  await runRollup(config, db, { now });
  assert.deepEqual(await rows(a), once);

  // A missed day, by hand, while Analytics Engine still has it.
  const missed = await runRollup(config, db, { day: '2026-12-04', now });
  assert.equal(missed.ok, true);
  assert.ok(
    (await rows(a)).some((r) => r.day === '2026-12-04' && r.dim === 'total')
  );
});

test('a day Analytics Engine can’t be read writes nothing and says why', async () => {
  const error = console.error;
  console.error = () => undefined;
  try {
    const result = await runRollup(
      {
        token: 't',
        accountId: 'c'.repeat(32),
        dataset: 'levuche_page_stats',
        fetch: standInFetch([], { status: 503 }) as unknown as typeof fetch,
      },
      db,
      { day: '2026-12-01' }
    );
    assert.deepEqual(result, {
      day: '2026-12-01',
      ok: false,
      reason: 'failed',
    });
    assert.deepEqual(
      await rollupRows({ dataset: 'levuche_page_stats' }, '2026-12-01'),
      { ok: false, reason: 'no-token' }
    );
  } finally {
    console.error = error;
  }
});

test('totals older than 25 months are deleted', async () => {
  const site = await newSite('rollup-old');
  await writeRollup(db, [
    {
      siteId: site,
      day: '2024-11-05',
      kind: 'view',
      dim: 'total',
      value: '',
      count: 1,
    },
    {
      siteId: site,
      day: '2024-11-06',
      kind: 'view',
      dim: 'total',
      value: '',
      count: 2,
    },
  ]);
  const purged = await purgeOldRollups(db, new Date('2026-12-06T03:00:00Z'));
  assert.equal(purged.before, '2024-11-06');
  assert.deepEqual(
    (await rows(site)).map((r) => r.day),
    ['2024-11-06']
  );
});

test('12 months are read from D1, with the year before for the change', async () => {
  const site = await newSite('rollup-year');
  await writeRollup(db, [
    {
      siteId: site,
      day: '2026-12-05',
      kind: 'view',
      dim: 'total',
      value: '',
      count: 10,
    },
    {
      siteId: site,
      day: '2026-06-01',
      kind: 'link',
      dim: 'total',
      value: '',
      count: 3,
    },
    {
      siteId: site,
      day: '2026-06-01',
      kind: 'view',
      dim: 'channel',
      value: 'tiktok',
      count: 6,
    },
    {
      siteId: site,
      day: '2026-12-05',
      kind: 'view',
      dim: 'channel',
      value: 'tiktok',
      count: 4,
    },
    {
      siteId: site,
      day: '2026-12-05',
      kind: 'view',
      dim: 'channel',
      value: 'self',
      count: 2,
    },
    {
      siteId: site,
      day: '2026-12-05',
      kind: 'link',
      dim: 'link',
      value: 'b.0\tlink\tshop.example\t/hat\tHat',
      count: 3,
    },
    {
      siteId: site,
      day: '2025-07-01',
      kind: 'view',
      dim: 'total',
      value: '',
      count: 7,
    },
  ]);
  const answer = await readStats(
    { dataset: 'levuche_page_stats' },
    db,
    site,
    365,
    new Date('2026-12-06T10:00:00Z')
  );
  assert.ok(answer.ok);
  const r = answer.report;
  assert.equal(r.range, 365);
  assert.equal(r.days.length, 365);
  assert.equal(r.days.at(-1)?.day, '2026-12-05');
  assert.deepEqual(r.totals, { views: 10, links: 3, clicks: 0 });
  assert.deepEqual(r.previous, { views: 7, links: 0, clicks: 0 });
  assert.deepEqual(r.channels, [{ value: 'tiktok', count: 10 }]);
  assert.equal(r.self, 2);
  assert.deepEqual(r.links, [
    {
      key: 'b.0',
      blockType: 'link',
      targetHost: 'shop.example',
      targetPath: '/hat',
      label: 'Hat',
      // Kept before pages were (#1502).
      page: '',
      count: 3,
    },
  ]);
});

test('a full year of a busy site is added up in the database (#1503)', async () => {
  const site = await newSite('rollup-busy');
  // 51 values a day in each of the nine lists and three totals, for two
  // years: over 300,000 rows, made by the database itself.
  await db.batch(
    [0, 1].map((year) =>
      db
        .prepare(
          `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count)
           WITH RECURSIVE d(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM d WHERE n < 365),
             v(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM v WHERE n < 50),
             dims(dim, kind) AS (VALUES ('channel', 'view'), ('referrer', 'view'),
               ('utm_source', 'view'), ('campaign', 'view'), ('country', 'view'),
               ('device', 'view'), ('path', 'view'), ('link', 'link'), ('short_link', 'click'))
           SELECT ?1, date('2026-12-06', '-' || (d.n + ?2) || ' days'), dims.kind, dims.dim,
             CASE WHEN v.n = 50 THEN '(other)'
               -- 60 names, so a year has more than one day keeps.
               ELSE dims.dim || ((v.n + d.n) % 60) END, 1
           FROM d, v, dims
           UNION ALL
           SELECT ?1, date('2026-12-06', '-' || (d.n + ?2) || ' days'), k.column1, 'total', '', 51
           FROM d, (VALUES ('view'), ('link'), ('click')) k`
        )
        .bind(site, year * 365)
    )
  );
  let answered = 0;
  const counting = new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key === 'batch')
        return async (statements: Parameters<D1Database['batch']>[0]) => {
          const results = await target.batch(statements);
          for (const one of results) answered += one.results.length;
          return results;
        };
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const answer = await readStats(
    { dataset: 'levuche_page_stats' },
    counting,
    site,
    365,
    new Date('2026-12-06T10:00:00Z')
  );
  assert.ok(answer.ok);
  const r = answer.report;
  const whole = { views: 365 * 51, links: 365 * 51, clicks: 365 * 51 };
  assert.deepEqual(r.totals, whole);
  assert.deepEqual(r.previous, whole);
  assert.equal(r.referrers.length, 61);
  // No count is lost: each list still adds up to the whole.
  for (const list of [r.referrers, r.countries, r.pages, r.links])
    assert.equal(
      list.reduce((sum, one) => sum + one.count, 0),
      365 * 51
    );
  assert.equal(r.referrers.find((one) => one.value === OTHER)?.count, 365);
  assert.ok(answered < 2000, `${answered} rows answered`);
});

test('past the most values read back, the rest are summed as (other)', async () => {
  const site = await newSite('rollup-tail');
  await writeRollup(
    db,
    Array.from({ length: TOP_READ + 20 }, (_, at) => ({
      siteId: site,
      day: at % 2 ? '2026-12-04' : '2026-12-05',
      kind: 'view',
      dim: 'referrer',
      value: `site${at}.example`,
      count: TOP_READ + 20 - at,
    }))
  );
  const r = await readRollups(
    db,
    site,
    '2026-12-01',
    '2026-12-06',
    '2026-11-01'
  );
  assert.equal(r.referrers.length, TOP_READ + 1);
  // The smallest 20 count 1 to 20.
  assert.equal(r.referrers.find((one) => one.value === OTHER)?.count, 210);
});

test('when Analytics Engine can’t be read, the same days come from D1, marked', async () => {
  const site = await newSite('rollup-fallback');
  await writeRollup(db, [
    {
      siteId: site,
      day: '2026-12-03',
      kind: 'view',
      dim: 'total',
      value: '',
      count: 8,
    },
  ]);
  const answer = await readStats(
    { dataset: 'levuche_page_stats' },
    db,
    site,
    7,
    new Date('2026-12-06T10:00:00Z')
  );
  assert.ok(answer.ok && answer.history);
  assert.equal(answer.reason, 'no-token');
  assert.equal(answer.report.totals.views, 8);
  assert.equal(answer.report.days.length, 7);
  const direct = await readRollups(
    db,
    site,
    '2026-12-03',
    '2026-12-04',
    '2026-12-02'
  );
  assert.equal(direct.totals.views, 8);
});

test('a big night is written in few batches, unknown sites left out', async () => {
  const site = await newSite('rollup-many');
  const many = Array.from({ length: 1000 }, (_, n) => ({
    siteId: site,
    day: '2026-12-10',
    kind: 'view',
    dim: 'path',
    value: `/p${n}`,
    count: n + 1,
  }));
  // A page deleted since, and a key twice: the last count is kept.
  many.push({ ...many[0], siteId: 'site_gone' });
  many.push({ ...many[1], count: 99 });
  let batches = 0;
  const counting = new Proxy(db, {
    get(target, key) {
      const value = Reflect.get(target, key);
      if (key === 'batch')
        return (statements: Parameters<D1Database['batch']>[0]) => {
          batches += 1;
          return target.batch(statements);
        };
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const written = await writeRollup(counting, many);
  assert.equal(written, 1000);
  assert.equal(batches, 1);
  const { results } = await db
    .prepare(
      `SELECT COUNT(*) AS n, SUM(count) AS total FROM page_stats_daily
       WHERE site_id = ?1 AND day = '2026-12-10'`
    )
    .bind(site)
    .all<{ n: number; total: number }>();
  assert.deepEqual(results[0], { n: 1000, total: 500500 - 2 + 99 });
  // Run again for the same day: the same rows, counts replaced.
  assert.equal(await writeRollup(db, many), 1000);
});

test('a zone Cloudflare turns down is read in UTC; 12 months are UTC (#689)', async () => {
  const site = await newSite('rollup-zones');
  const now = new Date('2026-12-06T10:00:00Z');
  const asked: string[] = [];
  const stats = {
    token: 'zone-token',
    accountId: 'c'.repeat(32),
    dataset: 'levuche_page_stats',
    fetch: (async (_url: string, init: RequestInit) => {
      const sql = String(init.body);
      asked.push(sql);
      // As a time zone the SQL API doesn't know would be answered.
      return sql.includes("'Asia/Kolkata'")
        ? new Response('unknown time zone', { status: 422 })
        : Response.json({ data: [] });
    }) as unknown as typeof fetch,
  };
  const error = console.error;
  console.error = () => undefined;
  try {
    const week = await readStats(
      stats,
      db,
      site,
      7,
      now,
      undefined,
      'Asia/Kolkata'
    );
    assert.ok(week.ok && !week.history);
    assert.equal(week.report.zone, 'UTC');
    assert.ok(asked.some((sql) => sql.includes("'Asia/Kolkata'")));
  } finally {
    console.error = error;
  }
  const year = await readStats(
    stats,
    db,
    site,
    365,
    now,
    undefined,
    'Asia/Kolkata'
  );
  assert.ok(year.ok);
  assert.equal(year.report.zone, 'UTC');
});
