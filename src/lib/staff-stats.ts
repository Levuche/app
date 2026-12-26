/*
 * The Levuche team's growth view (#464, docs/ANALYTICS.md section 9,
 * docs/FUNNEL.md "Activation"): totals across every page, from D1's daily
 * totals (page_stats_daily, up to yesterday) plus today's totals from
 * Analytics Engine. Deleted pages never show. Anything compared across
 * pages folds a value seen fewer than 5 times in the range into "(other)"
 * (D10), so no tag can single out one visitor. Staff only (requireStaff);
 * no creator sees it.
 */
import type { D1Database, D1Result } from '@cloudflare/workers-types';
import {
  dailySql,
  mergeBlankChannels,
  missedClicksSql,
  query,
  SEP,
  utcDay,
  type Count,
  type ReaderConfig,
} from './page-stats.ts';
import { OTHER } from './page-stats-rollup.ts';

/** D10: a value seen fewer times than this across pages is "(other)". */
export const FOLD_BELOW = 5;
/** FUNNEL.md: activated is 10 views and 1 link click within 7 days of the first publish. */
export const ACTIVATION = { views: 10, clicks: 1, days: 7 } as const;
export const STAFF_RANGES = [7, 30, 90] as const;
export type StaffRange = (typeof STAFF_RANGES)[number];
export const isStaffRange = (value: unknown): value is StaffRange =>
  STAFF_RANGES.includes(Number(value) as StaffRange);

/** Values under FOLD_BELOW go into one "(other)", most first. */
export function foldSmall(values: Count[], below = FOLD_BELOW): Count[] {
  const kept: Count[] = [];
  let other = 0;
  for (const one of values)
    if (one.value === OTHER || one.count < below) other += one.count;
    else kept.push({ ...one });
  kept.sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  if (other) kept.push({ value: OTHER, count: other });
  return kept;
}

export interface PlatformDay {
  day: string;
  views: number;
  /** Link presses plus short-link clicks. */
  clicks: number;
  /** Pages with at least one view that day. */
  activePages: number;
}

export interface GrowingPage {
  siteId: string;
  handle: string;
  views: number;
  viewsBefore: number;
  /** "+50%", "new", or "" */
  growth: string;
  topChannel: string;
}

export interface StaffStats {
  range: StaffRange;
  from: string;
  /** The last day in the table: today when Analytics Engine answered. */
  through: string;
  todayRead: boolean;
  days: PlatformDay[];
  livePages: number;
  published: number;
  activated: number;
  growing: GrowingPage[];
  channels: Count[];
  referrers: Count[];
  destinations: Count[];
  blockTypes: Count[];
  levucheLinks: Count[];
  /**
   * Short link clicks that couldn't be saved in the range (#1506); null
   * when Analytics Engine can't be read.
   */
  missedClicks: number | null;
}

const num = (value: unknown) => Math.round(Number(value ?? 0)) || 0;

/** Where the not-deleted sites' rows are, in SQL. */
const LIVE_SITES = `site_id IN (SELECT id FROM sites WHERE status != 'deleted')`;

function growthOf(now: number, before: number) {
  if (!before) return now ? 'new' : '';
  const pct = Math.round(((now - before) / before) * 100);
  return pct > 0 ? `+${pct}%` : pct < 0 ? `−${Math.abs(pct)}%` : 'same';
}

/** Asks one dimension's values summed over the range, across every page. */
const dimension = (db: D1Database, dim: string, from: string, to: string) =>
  db
    .prepare(
      `SELECT value, SUM(count) AS n FROM page_stats_daily
       WHERE dim = ?1 AND day >= ?2 AND day < ?3 AND ${LIVE_SITES}
       GROUP BY value`
    )
    .bind(dim, from, to);

/** What `dimension` was answered, as counts. */
const countsOf = ({ results }: D1Result<unknown>): Count[] =>
  (results as { value: string; n: number }[]).map((r) => ({
    value: r.value,
    count: num(r.n),
  }));

/** Sums tab-separated values by one of their parts. */
function byPart(
  values: Count[],
  part: number,
  keep: (key: string) => boolean = () => true
) {
  const sums = new Map<string, number>();
  for (const one of values) {
    const key =
      one.value === OTHER ? OTHER : (one.value.split(SEP)[part] ?? '');
    if (!keep(key) || !key) continue;
    sums.set(key, (sums.get(key) ?? 0) + one.count);
  }
  return [...sums].map(([value, count]) => ({ value, count }));
}

/**
 * The growth view for the last `range` days. D1 gives every day up to
 * yesterday; Analytics Engine adds today's totals when it answers. Nothing
 * asked needs another's answer but the growing pages' channels, so the rest
 * goes to D1 in one trip, beside the question to Analytics Engine.
 */
export async function readStaffStats(
  config: ReaderConfig,
  db: D1Database,
  range: StaffRange,
  now = new Date()
): Promise<StaffStats> {
  const today = utcDay(now);
  const from = utcDay(now, range - 1);
  const tomorrow = utcDay(now, -1);

  const weekFrom = utcDay(now, 7);
  const beforeFrom = utcDay(now, 14);
  const [read, todayRows, missed] = await Promise.all([
    db.batch([
      db
        .prepare(
          `SELECT day, kind, SUM(count) AS n,
                  COUNT(DISTINCT CASE WHEN kind = 'view' AND count > 0 THEN site_id END) AS active
           FROM page_stats_daily
           WHERE dim = 'total' AND day >= ?1 AND day < ?2 AND ${LIVE_SITES}
           GROUP BY day, kind`
        )
        .bind(from, today),
      db.prepare(`SELECT id FROM sites WHERE status != 'deleted'`),
      // Pages live now, and FUNNEL.md's activation for pages first published
      // in the range (counted once their 7 days are in D1 or under way).
      db.prepare(`SELECT COUNT(*) AS n FROM sites WHERE status = 'live'`),
      db
        .prepare(
          `WITH first AS (
             SELECT v.site_id, substr(MIN(v.published_at), 1, 10) AS day
             FROM versions v JOIN sites s ON s.id = v.site_id
             WHERE s.status != 'deleted'
             GROUP BY v.site_id
             HAVING day >= ?1 AND day <= ?2
           ),
           used AS (
             SELECT f.site_id,
               SUM(CASE WHEN d.kind = 'view' THEN d.count ELSE 0 END) AS views,
               SUM(CASE WHEN d.kind != 'view' THEN d.count ELSE 0 END) AS clicks
             FROM first f JOIN page_stats_daily d
               ON d.site_id = f.site_id AND d.dim = 'total'
               AND d.day >= f.day AND d.day < date(f.day, '+${ACTIVATION.days} days')
             GROUP BY f.site_id
           )
           SELECT (SELECT COUNT(*) FROM first) AS published,
                  (SELECT COUNT(*) FROM used WHERE views >= ?3 AND clicks >= ?4) AS activated`
        )
        .bind(from, today, ACTIVATION.views, ACTIVATION.clicks),
      // Growing pages: the last 7 full days against the 7 before.
      db
        .prepare(
          `SELECT d.site_id AS siteId, h.handle AS handle,
             SUM(CASE WHEN d.day >= ?1 THEN d.count ELSE 0 END) AS views,
             SUM(CASE WHEN d.day < ?1 THEN d.count ELSE 0 END) AS before
           FROM page_stats_daily d
           JOIN sites s ON s.id = d.site_id AND s.status = 'live'
           JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
           WHERE d.dim = 'total' AND d.kind = 'view' AND d.day >= ?2 AND d.day < ?3
           GROUP BY d.site_id
           ORDER BY views DESC
           LIMIT 20`
        )
        .bind(weekFrom, beforeFrom, today),
      dimension(db, 'link', from, today),
      dimension(db, 'channel', from, today),
      dimension(db, 'referrer', from, today),
    ]),
    query(
      config,
      dailySql(config.dataset, 'all', today, tomorrow, { bySite: true })
    ),
    query(config, missedClicksSql(config.dataset, from, tomorrow)),
  ]);
  const dayRows = read[0].results as {
    day: string;
    kind: string;
    n: number;
    active: number;
  }[];
  const kept = new Set((read[1].results as { id: string }[]).map((r) => r.id));
  const live = (read[2].results as { n: number }[])[0];
  const activation = (
    read[3].results as { published: number; activated: number }[]
  )[0];
  const weekRows = read[4].results as {
    siteId: string;
    handle: string;
    views: number;
    before: number;
  }[];
  const links = countsOf(read[5]);
  const channels = countsOf(read[6]);
  const referrers = countsOf(read[7]);

  const days = new Map<string, PlatformDay>();
  for (let back = range - 1; back >= 0; back -= 1) {
    const day = utcDay(now, back);
    days.set(day, { day, views: 0, clicks: 0, activePages: 0 });
  }
  for (const r of dayRows) {
    const d = days.get(r.day);
    if (!d) continue;
    if (r.kind === 'view') {
      d.views += num(r.n);
      d.activePages = num(r.active);
    } else d.clicks += num(r.n);
  }

  // Today, from Analytics Engine, for pages that aren't deleted.
  if (todayRows.ok) {
    const d = days.get(today)!;
    const active = new Set<string>();
    for (const r of todayRows.rows) {
      const site = String(r.site ?? '');
      if (!kept.has(site)) continue;
      if (r.kind === 'view') {
        d.views += num(r.n);
        if (num(r.n) > 0) active.add(site);
      } else d.clicks += num(r.n);
    }
    d.activePages = active.size;
  }

  const { results: topChannels } = weekRows.length
    ? await db
        .prepare(
          `SELECT site_id AS siteId, value, SUM(count) AS n FROM page_stats_daily
           WHERE dim = 'channel' AND day >= ?1 AND day < ?2 AND value != 'self'
             AND site_id IN (${weekRows.map((_, i) => `?${i + 3}`).join(', ')})
           GROUP BY site_id, value`
        )
        .bind(weekFrom, today, ...weekRows.map((r) => r.siteId))
        .all<{ siteId: string; value: string; n: number }>()
    : { results: [] };
  const growing = weekRows.map((r) => {
    const top = topChannels
      .filter((c) => c.siteId === r.siteId && c.value !== OTHER)
      .sort((a, b) => num(b.n) - num(a.n))[0];
    return {
      siteId: r.siteId,
      handle: r.handle,
      views: num(r.views),
      viewsBefore: num(r.before),
      growth: growthOf(num(r.views), num(r.before)),
      topChannel: top?.value ?? '',
    };
  });

  const isFooter = (key: string) => key.startsWith('footer.');
  return {
    range,
    from,
    through: todayRows.ok ? today : utcDay(now, 1),
    todayRead: todayRows.ok,
    days: [...days.values()],
    livePages: num(live?.n),
    published: num(activation?.published),
    activated: num(activation?.activated),
    growing,
    channels: foldSmall(
      mergeBlankChannels(channels).filter((one) => one.value !== 'self')
    ),
    referrers: foldSmall(referrers.filter((one) => one.value)),
    destinations: foldSmall(
      byPart(
        links.filter((one) => !isFooter(one.value.split(SEP)[0] ?? '')),
        2
      )
    ),
    blockTypes: foldSmall(
      byPart(
        links.filter((one) => !isFooter(one.value.split(SEP)[0] ?? '')),
        1
      )
    ),
    // Levuche's own links in the footer, by slot (footer.made_with …).
    levucheLinks: foldSmall(
      byPart(links, 0, isFooter).map((one) => ({
        value: one.value.replace(/^footer\./, ''),
        count: one.count,
      })),
      1
    ),
    missedClicks: missed.ok ? num(missed.rows[0]?.n) : null,
  };
}
