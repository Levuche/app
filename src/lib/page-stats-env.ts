/*
 * The app's page stats reader (#460, #461): its settings from the Worker's
 * environment (CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID, PAGE_STATS_DATASET; the
 * e2e build also points CF_API_BASE at the stand-in) and its 5-minute
 * cache, when there is one (the Cache API in a Worker; none in `next
 * start`). Server only.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { readStats, type StatsAnswer } from './page-stats-rollup.ts';
import {
  statsZone,
  type Dimension,
  type Range,
  type ReaderConfig,
} from './page-stats.ts';
import { database } from './sites.ts';

type StatsEnv = {
  CF_ANALYTICS_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  PAGE_STATS_DATASET?: string;
  CF_API_BASE?: string;
};

/** Someone is waiting for the screen: past this, it says stats can't be read. */
const STATS_TIMEOUT_MS = 8_000;

export async function statsReader(): Promise<ReaderConfig> {
  let env: StatsEnv = {};
  try {
    env = (await getCloudflareContext({ async: true })).env as StatsEnv;
  } catch {
    // Not in a Worker: process.env alone.
  }
  const read = (name: keyof StatsEnv) =>
    (env[name] || process.env[name] || '').trim() || undefined;
  const cache = (globalThis as { caches?: { default?: Cache } }).caches
    ?.default;
  return {
    token: read('CF_ANALYTICS_TOKEN'),
    accountId: read('CF_ACCOUNT_ID'),
    dataset: read('PAGE_STATS_DATASET') ?? 'levuche_page_stats',
    apiBase: read('CF_API_BASE'),
    cache,
    timeoutMs: STATS_TIMEOUT_MS,
  };
}

/**
 * The time zone this request's stats are in (#689): the one chosen in the
 * address, else where the person is as Cloudflare sees it, as the buy page
 * does. Nothing is stored; UTC outside a Worker.
 */
export async function requestZone(asked?: unknown): Promise<string> {
  let located: unknown;
  try {
    located = (await getCloudflareContext({ async: true })).cf?.timezone;
  } catch {
    // Not in a Worker: nobody says where the person is.
  }
  return statsZone(asked, located);
}

/**
 * One site's stats for a range, as the Stats tab and Home read them; with
 * `only`, the totals and those lists alone (readRecent). Days are in
 * `zone`, where the person is unless given.
 */
export async function siteStats(
  siteId: string,
  range: Range,
  { only, zone }: { only?: readonly Dimension[]; zone?: string } = {}
): Promise<StatsAnswer> {
  return readStats(
    await statsReader(),
    await database(),
    siteId,
    range,
    undefined,
    only,
    zone ?? (await requestZone())
  );
}
