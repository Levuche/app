/*
 * The app's page stats reader (#460, #461): its settings from the Worker's
 * environment (CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID, PAGE_STATS_DATASET; the
 * e2e build also points CF_API_BASE at the stand-in) and its 5-minute
 * cache, when there is one (the Cache API in a Worker; none in `next
 * start`). Server only.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { ReaderConfig } from './page-stats.ts';
import { readStats, type StatsAnswer } from './page-stats-rollup.ts';
import type { Range } from './page-stats.ts';
import { database } from './sites.ts';

type StatsEnv = {
  CF_ANALYTICS_TOKEN?: string;
  CF_ACCOUNT_ID?: string;
  PAGE_STATS_DATASET?: string;
  CF_API_BASE?: string;
};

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
  };
}

/** One site's stats for a range, as the Stats tab and Home read them. */
export async function siteStats(
  siteId: string,
  range: Range
): Promise<StatsAnswer> {
  return readStats(await statsReader(), await database(), siteId, range);
}
