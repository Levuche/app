// get_page_stats (#463) against a local D1 with the real migrations and the
// stand-in Analytics Engine SQL API: the same report as the Stats tab, only
// for the person's own pages, and a clear answer when stats can't be read.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { IWorkspace, ScopedActions } from '@buildbase/sdk';
import { McpToolError } from '@buildbase/sdk/mcp';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { standInFetch } from '../../test/analytics-engine.mjs';
import { siteStore } from '../db.ts';
import type { ReaderConfig } from '../page-stats.ts';
import { getPageStats } from './stats-tools.ts';
import { migratedD1 } from '../../test/d1.ts';

const dir = mkdtempSync(join(tmpdir(), 'levuche-stats-tools-'));
let proxy: Awaited<ReturnType<typeof getPlatformProxy<{ DB: D1Database }>>>;
let db: D1Database;

const MINE = 'a'.repeat(24);
const OTHERS = 'b'.repeat(24);
const VIEWING = 'd'.repeat(24);
const DATASET = 'levuche_page_stats';
let siteId = '';
let othersId = '';

const today = () => new Date().toISOString().slice(0, 10);
function point(site: string, blobs: Partial<Record<number, string>>) {
  const all = Array.from({ length: 20 }, (_, i) => blobs[i + 1] ?? '');
  all[19] = '2';
  return {
    timestamp: `${today()}T09:00:00.000Z`,
    index1: site,
    blobs: all,
    dataset: DATASET,
  };
}
let points: ReturnType<typeof point>[] = [];

before(async () => {
  migratedD1(dir);
  proxy = await getPlatformProxy<{ DB: D1Database }>({
    persist: { path: join(dir, 'v3') },
  });
  db = proxy.env.DB;
  const site = await siteStore(db, { workspaceId: MINE }).create('maya');
  assert.ok(site);
  siteId = site.id;
  const others = await siteStore(db, { workspaceId: OTHERS }).create('notmaya');
  assert.ok(others);
  othersId = others.id;
  assert.ok(await siteStore(db, { workspaceId: VIEWING }).create('mayaviews'));
  const view = { 1: 'view', 2: '/', 3: 'GB', 4: 'phone' };
  points = [
    point(siteId, { ...view, 5: 'l.instagram.com', 12: 'instagram' }),
    point(siteId, { ...view, 5: 'l.instagram.com', 12: 'instagram' }),
    point(siteId, { ...view, 6: 'news', 7: 'email', 8: 'spring', 12: 'email' }),
    point(siteId, { ...view, 12: 'self' }),
    point(siteId, {
      1: 'link',
      2: '/',
      14: 'b1.0',
      15: 'link-list',
      16: 'mailto',
      18: 'Write to me',
    }),
    point(siteId, {
      1: 'click',
      2: 'go/spring',
      12: 'instagram',
      14: 'spring',
    }),
    // Someone else's page: never in Maya's answer.
    point(othersId, { ...view, 12: 'tiktok' }),
  ];
});

after(async () => {
  await proxy?.dispose();
  rmSync(dir, { recursive: true, force: true });
});

const workspace = {
  get: async (id: string) => {
    if (id === OTHERS)
      throw Object.assign(new Error('forbidden'), { status: 403 });
    return { _id: id, name: id } as IWorkspace;
  },
  permissions: async (id: string) => ({
    role: id === OTHERS ? null : id === VIEWING ? 'viewer' : 'editor',
    isOwner: false,
    permissions: id === MINE ? ['app:site:edit'] : [],
  }),
} as unknown as ScopedActions['workspace'];

const reader = (status?: number): ReaderConfig => ({
  token: 'test-token',
  accountId: 'a'.repeat(32),
  dataset: DATASET,
  fetch: standInFetch(points, { status }) as unknown as typeof fetch,
});

const ctx = (stats: ReaderConfig) =>
  ({
    bb: { workspace } as unknown as ScopedActions,
    auth: {
      sessionId: 's1',
      userId: 'u1',
      scopes: ['sites:read'],
      claims: { client_id: 'c1' },
    },
    custom: { db, stats },
  }) as never;

const call = async <T>(input: unknown, stats = reader()) =>
  (await getPageStats.execute(input as never, ctx(stats))) as T;

async function fails(input: unknown, code: string, stats = reader()) {
  await assert.rejects(
    async () => getPageStats.execute(input as never, ctx(stats)),
    (error: unknown) => error instanceof McpToolError && error.code === code
  );
}

type Answer = {
  range: number;
  totals: {
    views: number;
    visits: number;
    link_clicks: number;
    click_rate: string;
  };
  own_visits: number;
  by_day: { day: string; views: number }[];
  channels: { value: string; name: string; count: number }[];
  campaigns: { source: string; campaign: string; count: number }[];
  links: { label: string; section: string; goes_to: string; clicks: number }[];
  short_links: { name: string; clicks: number; from: { name: string }[] }[];
  note?: string;
};

test('get_page_stats gives the Stats tab’s numbers for the person’s page', async () => {
  const answer = await call<Answer>({ site_id: MINE, range: 7 });
  assert.equal(answer.range, 7);
  assert.deepEqual(answer.totals, {
    views: 3,
    visits: 3,
    link_clicks: 2,
    click_rate: '67%',
  });
  assert.equal(answer.own_visits, 1);
  assert.equal(answer.by_day.length, 7);
  assert.equal(answer.by_day.at(-1)?.day, today());
  assert.deepEqual(answer.channels[0], {
    value: 'instagram',
    name: 'Instagram',
    count: 2,
  });
  assert.equal(answer.campaigns[0].campaign, 'spring');
  // An email link says it's email, never the address.
  assert.deepEqual(answer.links[0], {
    label: 'Write to me',
    section: 'Link list',
    goes_to: 'Email',
    clicks: 1,
  });
  assert.equal(answer.short_links[0].name, 'spring');
  assert.equal(answer.short_links[0].from[0].name, 'Instagram');
  // Nothing from the other page.
  assert.ok(!JSON.stringify(answer).includes('tiktok'));
  // 30 days when no range is given.
  assert.equal((await call<Answer>({ site_id: MINE })).range, 30);
});

test('a viewer’s agent reads it; anyone else’s gets not found', async () => {
  const viewing = await call<Answer>({ site_id: VIEWING });
  assert.equal(viewing.totals.views, 0);
  await fails({ site_id: OTHERS }, 'not_found');
  await fails({ site_id: MINE, range: 14 }, 'invalid_arguments');
  await fails({ site_id: MINE, since: 'x' }, 'invalid_arguments');
  assert.deepEqual(getPageStats.requiredScopes, ['sites:read']);
  assert.equal(getPageStats.annotations?.readOnlyHint, true);
});

test('when stats can’t be read, the kept daily totals answer and say so', async () => {
  // No daily totals kept: still an answer, from D1, saying why.
  const fallback = await call<Answer>({ site_id: MINE, range: 7 }, reader(500));
  assert.match(fallback.note ?? '', /can’t be read right now/);
  assert.equal(fallback.totals.views, 0);
  // 12 months come from D1 alone, so the reader isn't asked.
  const year = await call<Answer & { by_day?: unknown }>(
    { site_id: MINE, range: 365 },
    reader(500)
  );
  assert.equal(year.range, 365);
  assert.equal(year.by_day, undefined);
});

test('days can be in the person’s own time zone (#689)', async () => {
  const utc = await call<{ time_zone: string }>({ site_id: MINE, range: 7 });
  assert.equal(utc.time_zone, 'UTC');
  const own = await call<{ time_zone: string }>({
    site_id: MINE,
    range: 7,
    time_zone: 'Asia/Kolkata',
  });
  assert.equal(own.time_zone, 'Asia/Kolkata');
  await fails({ site_id: MINE, time_zone: 'Mars/Base' }, 'invalid_arguments');
});
