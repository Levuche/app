// The running cost reader (#549) against a stand-in for Cloudflare's
// GraphQL and SQL APIs, and the app's own numbers against a local D1 with
// the real migrations. Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { readAppUsage, readCloudflareUsage } from './cloudflare-usage.ts';
import { siteStore } from './db.ts';
import type { ReaderConfig } from './page-stats.ts';
import { migratedD1 } from '../test/d1.ts';

const ACCOUNT = 'a'.repeat(32);

const ANSWERS: Record<string, unknown[]> = {
  workersInvocationsAdaptive: [
    {
      sum: { requests: 1000 },
      quantiles: { cpuTimeP50: 2000 },
      dimensions: { scriptName: 'levuche-sites' },
    },
    {
      sum: { requests: 500 },
      quantiles: { cpuTimeP50: 10000 },
      dimensions: { scriptName: 'levuche-app' },
    },
  ],
  d1AnalyticsAdaptiveGroups: [
    { sum: { rowsRead: 700, rowsWritten: 30 } },
    { sum: { rowsRead: 300, rowsWritten: 20 } },
  ],
  d1StorageAdaptiveGroups: [
    { max: { databaseSizeBytes: 100 }, dimensions: { databaseId: 'prod' } },
    { max: { databaseSizeBytes: 150 }, dimensions: { databaseId: 'prod' } },
    { max: { databaseSizeBytes: 40 }, dimensions: { databaseId: 'dev' } },
  ],
  r2StorageAdaptiveGroups: [
    {
      max: { payloadSize: 900, metadataSize: 100 },
      dimensions: { bucketName: 'levuche-files' },
    },
  ],
  r2OperationsAdaptiveGroups: [
    { sum: { requests: 7 }, dimensions: { actionType: 'PutObject' } },
    { sum: { requests: 90 }, dimensions: { actionType: 'GetObject' } },
    { sum: { requests: 3 }, dimensions: { actionType: 'DeleteObject' } },
  ],
};

type Seen = { url: string; body: string };

function standIn(seen: Seen[], { broken = '' } = {}) {
  return (async (input: string, init?: RequestInit) => {
    const url = String(input);
    const body = String(init?.body ?? '');
    seen.push({ url, body });
    if (url.endsWith('/analytics_engine/sql'))
      return Response.json({ data: [{ n: '1234' }] });
    const { query } = JSON.parse(body) as { query: string };
    const dataset = Object.keys(ANSWERS).find((name) => query.includes(name))!;
    if (dataset === broken)
      return Response.json({ data: null, errors: [{ message: 'unknown' }] });
    return Response.json({
      data: { viewer: { accounts: [{ [dataset]: ANSWERS[dataset] }] } },
    });
  }) as unknown as typeof fetch;
}

const reader = (fetch: typeof globalThis.fetch): ReaderConfig => ({
  token: 't',
  accountId: ACCOUNT,
  dataset: 'levuche_page_stats',
  apiBase: 'https://cf.test',
  fetch,
});

test('a month’s use, read part by part', async () => {
  const seen: Seen[] = [];
  const usage = await readCloudflareUsage(
    reader(standIn(seen)),
    '2026-12',
    new Date('2026-12-21T04:30:00Z')
  );
  assert.deepEqual(usage.workers, [
    { name: 'levuche-sites', requests: 1000, cpuMs: 2000 },
    { name: 'levuche-app', requests: 500, cpuMs: 5000 },
  ]);
  // Rows summed; each database's largest size, then summed.
  assert.deepEqual(usage.d1, { rowsRead: 1000, rowsWritten: 50, bytes: 190 });
  // Deletes are free, so they're in neither class.
  assert.deepEqual(usage.r2, { bytes: 1000, classA: 7, classB: 90 });
  assert.equal(usage.analyticsPoints, 1234);

  const graphql = seen.filter(
    (one) => one.url === 'https://cf.test/client/v4/graphql'
  );
  assert.equal(graphql.length, 5);
  const workers = graphql.find((one) =>
    one.body.includes('workersInvocations')
  )!;
  // The month so far: from the 1st to now, never past now.
  assert.match(workers.body, /datetime_geq: \\"2026-12-01T00:00:00Z\\"/);
  assert.match(workers.body, /datetime_lt: \\"2026-12-21T04:30:00Z\\"/);
  assert.match(workers.body, new RegExp(`accountTag: \\\\"${ACCOUNT}\\\\"`));
  const d1 = graphql.find((one) => one.body.includes('d1AnalyticsAdaptive'))!;
  assert.match(d1.body, /date_leq: \\"2026-12-21\\"/);
});

test('a last month is read to its end', async () => {
  const seen: Seen[] = [];
  await readCloudflareUsage(
    reader(standIn(seen)),
    '2026-11',
    new Date('2026-12-21T04:30:00Z')
  );
  const d1 = seen.find((one) => one.body.includes('d1AnalyticsAdaptive'))!;
  assert.match(d1.body, /date_leq: \\"2026-11-30\\"/);
  const sql = seen.find((one) => one.url.endsWith('/sql'))!;
  assert.match(sql.body, /timestamp < toDateTime\('2026-12-01 00:00:00'\)/);
});

test('a part Cloudflare can’t answer is left out, and the rest still reads', async () => {
  const usage = await readCloudflareUsage(
    reader(standIn([], { broken: 'd1StorageAdaptiveGroups' })),
    '2026-12',
    new Date('2026-12-21T04:30:00Z')
  );
  assert.equal(usage.d1, undefined);
  assert.ok(usage.workers);
  assert.ok(usage.r2);
});

test('with no token nothing is asked', async () => {
  const seen: Seen[] = [];
  const usage = await readCloudflareUsage(
    { ...reader(standIn(seen)), token: undefined },
    '2026-12'
  );
  assert.deepEqual(usage, {});
  assert.equal(seen.length, 0);
});

const dir = mkdtempSync(join(tmpdir(), 'levuche-running-cost-'));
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

test('visits are the month’s page views; own domains are those Cloudflare holds', async () => {
  const store = siteStore(db, { workspaceId: 'ws-cost' });
  const site = await store.create('costs');
  const other = await siteStore(db, { workspaceId: 'ws-cost-2' }).create(
    'costs-two'
  );
  assert.ok(site && other);
  const insert = (day: string, kind: string, dim: string, count: number) =>
    db
      .prepare(
        "INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count) VALUES (?1, ?2, ?3, ?4, '', ?5)"
      )
      .bind(site.id, day, kind, dim, count)
      .run();
  await insert('2026-12-01', 'view', 'total', 40);
  await insert('2026-12-20', 'view', 'total', 2);
  await insert('2026-12-20', 'link', 'total', 9);
  await insert('2026-11-30', 'view', 'total', 500);
  await db
    .prepare(
      "INSERT INTO site_domains (site_id, hostname, verify_code, cloudflare_id) VALUES (?1, 'shop.example', 'code-code-code-code', 'cf-1'), (?2, 'two.example', 'code-code-code-code', NULL)"
    )
    .bind(site.id, other.id)
    .run();
  assert.deepEqual(await readAppUsage(db, '2026-12'), {
    visits: 42,
    ownDomains: 1,
  });
  assert.deepEqual(await readAppUsage(db, '2026-11'), {
    visits: 500,
    ownDomains: 1,
  });
});
