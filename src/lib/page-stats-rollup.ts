/*
 * Daily totals of page stats in D1 (#460, migrations/0024): the nightly
 * job that writes them from Analytics Engine, and the reads that use them
 * (12 months on the Stats tab, the staff view). Runs in the sites Worker's
 * scheduled handler and in the app.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  dailySql,
  dayTotals,
  DIMENSION_NAMES,
  DIMENSIONS,
  dimensionSql,
  isSiteId,
  mergeFooterLinks,
  query,
  readRecent,
  shapeReport,
  UTC,
  utcDay,
  valueOf,
  type Count,
  type Dimension,
  type Range,
  type ReaderConfig,
  type StatsReport,
  type Unavailable,
} from './page-stats.ts';

/** Values kept per site, day, kind and dimension; the rest are summed. */
export const TOP_VALUES = 50;
export const OTHER = '(other)';
/** Values read back for each dimension over a range; the rest are summed. */
export const TOP_READ = 100;
/** How long daily totals are kept (D4). */
export const KEEP_MONTHS = 25;

export interface RollupRow {
  siteId: string;
  day: string;
  kind: string;
  dim: string;
  value: string;
  count: number;
}

/** The top `top` values by count; the rest folded into one '(other)'. */
export function topWithOther(values: Count[], top = TOP_VALUES): Count[] {
  const sorted = [...values]
    .filter((one) => one.count > 0)
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  const kept = sorted.slice(0, top);
  const rest = sorted.slice(top).reduce((n, one) => n + one.count, 0);
  const other = kept.find((one) => one.value === OTHER);
  if (rest && other) other.count += rest;
  else if (rest) kept.push({ value: OTHER, count: rest });
  return kept;
}

const num = (value: unknown) => Math.round(Number(value ?? 0)) || 0;

/**
 * One day's rows for every site, from Analytics Engine: totals per kind
 * (not the creator's own visits), and each dimension's top values.
 */
export async function rollupRows(
  config: ReaderConfig,
  day: string
): Promise<{ ok: true; rows: RollupRow[] } | Unavailable> {
  const next = utcDay(new Date(`${day}T00:00:00Z`), -1);
  const totalsSql = dailySql(config.dataset, 'all', day, next, {
    bySite: true,
  });
  const answers = await Promise.all([
    query(config, totalsSql),
    ...DIMENSION_NAMES.map((d) =>
      query(
        config,
        dimensionSql(config.dataset, d, 'all', day, next, { bySite: true })
      )
    ),
  ]);
  for (const one of answers) if (!one.ok) return one;
  const [totals, ...dims] = answers as {
    ok: true;
    rows: Record<string, unknown>[];
  }[];
  const rows: RollupRow[] = [];
  for (const row of totals.rows) {
    const siteId = String(row.site ?? '');
    if (!isSiteId(siteId)) continue;
    rows.push({
      siteId,
      day,
      kind: String(row.kind),
      dim: 'total',
      value: '',
      count: num(row.n),
    });
  }
  DIMENSION_NAMES.forEach((dim, i) => {
    const { kind, columns } = DIMENSIONS[dim];
    const bySite = new Map<string, Count[]>();
    for (const row of dims[i].rows) {
      const siteId = String(row.site ?? '');
      if (!isSiteId(siteId)) continue;
      const list = bySite.get(siteId) ?? [];
      list.push({
        value: valueOf(row as never, columns.length),
        count: num(row.n),
      });
      bySite.set(siteId, list);
    }
    for (const [siteId, values] of bySite)
      for (const { value, count } of topWithOther(
        dim === 'link' ? mergeFooterLinks(values) : values
      ))
        rows.push({ siteId, day, kind, dim, value, count });
  });
  return { ok: true, rows };
}

/** Rows in one INSERT: 16 rows of 6 values stays under D1's 100 bound values. */
export const ROWS_PER_STATEMENT = 16;
/**
 * Statements in one `db.batch()`. A batch counts as one query against D1's
 * 1,000 queries per Worker invocation, so 1,600 rows a batch writes over a
 * million rows a night (10,000 pages at 100 rows each) in about 625
 * batches, each a short transaction that lets page reads in between.
 */
export const STATEMENTS_PER_BATCH = 100;

/**
 * Writes rows, replacing what a day had: safe to run again for the same
 * day (INSERT … ON CONFLICT DO UPDATE). Rows for sites no longer in D1 are
 * left out. Returns how many were written.
 */
export async function writeRollup(
  db: D1Database,
  rows: RollupRow[]
): Promise<number> {
  // One row per key, the last kept as before: an INSERT can't update the
  // same row twice.
  const byKey = new Map<string, RollupRow>();
  for (const row of rows)
    byKey.set(
      JSON.stringify([row.siteId, row.day, row.kind, row.dim, row.value]),
      row
    );
  rows = [...byKey.values()];
  const statements = [];
  for (let at = 0; at < rows.length; at += ROWS_PER_STATEMENT) {
    const some = rows.slice(at, at + ROWS_PER_STATEMENT);
    const values = some
      .map((_, n) => {
        const p = n * 6;
        return `(?${p + 1}, ?${p + 2}, ?${p + 3}, ?${p + 4}, ?${p + 5}, ?${p + 6})`;
      })
      .join(', ');
    statements.push(
      db
        .prepare(
          `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count)
           SELECT column1, column2, column3, column4, column5, column6
           FROM (VALUES ${values})
           WHERE EXISTS (SELECT 1 FROM sites WHERE id = column1)
           ON CONFLICT (site_id, day, kind, dim, value) DO UPDATE SET count = excluded.count`
        )
        .bind(
          ...some.flatMap((row) => [
            row.siteId,
            row.day,
            row.kind,
            row.dim,
            row.value,
            row.count,
          ])
        )
    );
  }
  let written = 0;
  for (let i = 0; i < statements.length; i += STATEMENTS_PER_BATCH) {
    const results = await db.batch(
      statements.slice(i, i + STATEMENTS_PER_BATCH)
    );
    written += results.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
  }
  return written;
}

/** Deletes daily totals older than KEEP_MONTHS (D4). */
export async function purgeOldRollups(db: D1Database, now = new Date()) {
  const cut = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - KEEP_MONTHS,
      now.getUTCDate()
    )
  )
    .toISOString()
    .slice(0, 10);
  const result = await db
    .prepare('DELETE FROM page_stats_daily WHERE day < ?1')
    .bind(cut)
    .run();
  return { before: cut, deleted: result.meta?.changes ?? 0 };
}

/**
 * The nightly job: yesterday's totals (or `day`, to run a missed day again
 * while Analytics Engine still has it), then the 25-month clean-up.
 */
export async function runRollup(
  config: ReaderConfig,
  db: D1Database,
  { day, now = new Date() }: { day?: string; now?: Date } = {}
) {
  const target = day ?? utcDay(now, 1);
  const read = await rollupRows(config, target);
  if (!read.ok) return { day: target, ok: false as const, reason: read.reason };
  const written = await writeRollup(db, read.rows);
  const purged = await purgeOldRollups(db, now);
  return { day: target, ok: true as const, written, purged: purged.deleted };
}

/** One site's report for a range of whole days, from D1 alone. */
export async function readRollups(
  db: D1Database,
  siteId: string,
  from: string,
  to: string,
  previousFrom: string,
  range: Range = 365
): Promise<StatsReport> {
  if (!isSiteId(siteId)) throw new Error('A site id is not an id');
  // The database adds the days up (#1503): a busy site has over 100,000
  // rows a year, and the app needs the sums alone.
  const [days, before, lists] = await db.batch<{
    day: string;
    kind: string;
    dim: Dimension;
    value: string;
    n: number;
  }>([
    db
      .prepare(
        `SELECT day, kind, count AS n FROM page_stats_daily
         WHERE site_id = ?1 AND day >= ?2 AND day < ?3 AND dim = 'total'`
      )
      .bind(siteId, from, to),
    db
      .prepare(
        `SELECT kind, dim, SUM(count) AS n FROM page_stats_daily
         WHERE site_id = ?1 AND day >= ?2 AND day < ?3
         AND (dim = 'total' OR (dim = 'channel' AND value = 'internal'))
         GROUP BY kind, dim`
      )
      .bind(siteId, previousFrom, from),
    db
      .prepare(
        `WITH sums AS (
           SELECT dim, value, SUM(count) AS n FROM page_stats_daily
           WHERE site_id = ?1 AND day >= ?2 AND day < ?3 AND dim != 'total'
           GROUP BY dim, value
         ), ranked AS (
           SELECT dim, value, n, ROW_NUMBER() OVER (
             PARTITION BY dim ORDER BY value = ?4, n DESC, value
           ) AS place FROM sums
         )
         SELECT dim, IIF(place <= ?5, value, ?4) AS value, SUM(n) AS n
         FROM ranked GROUP BY 1, 2`
      )
      .bind(siteId, from, to, OTHER, TOP_READ),
  ]);
  const values: Partial<Record<Dimension, Count[]>> = {};
  for (const { dim, value, n } of lists.results)
    (values[dim] ??= []).push({ value, count: n });
  return shapeReport({
    range,
    from,
    to,
    days: dayTotals(days.results, from, to),
    // Only their sum is shown, so all of it stands on one day.
    previousDays: dayTotals(
      before.results
        .filter((row) => row.dim === ('total' as string))
        .map((row) => ({ ...row, day: previousFrom })),
      previousFrom,
      from
    ),
    self: values.channel?.find((one) => one.value === 'self')?.count ?? 0,
    innerBefore: before.results.find((row) => row.dim === 'channel')?.n ?? 0,
    values,
    sampled: false,
  });
}

export type StatsAnswer =
  | { ok: true; report: StatsReport; history?: false }
  /** The reader failed; D1's daily totals for the range are shown instead. */
  | {
      ok: true;
      report: StatsReport;
      history: true;
      reason: Unavailable['reason'];
    }
  | Unavailable;

/**
 * One site's report for a range: 7, 30 or 90 days from Analytics Engine
 * (today included); 12 months from D1's daily totals (up to yesterday).
 * When Analytics Engine can't be read, the same days from D1, marked.
 *
 * `zone` is the time zone of the days (#689). D1 keeps UTC days, so 12
 * months and the kept totals are in UTC whatever is asked; the report's
 * `zone` says which. If Cloudflare turns the zoned question down (a zone it
 * doesn't know), the days are read in UTC instead of not at all.
 */
export async function readStats(
  config: ReaderConfig,
  db: D1Database,
  siteId: string,
  range: Range,
  now = new Date(),
  only?: readonly Dimension[],
  zone = UTC
): Promise<StatsAnswer> {
  if (range === 365) {
    const to = utcDay(now);
    return {
      ok: true,
      report: await readRollups(
        db,
        siteId,
        utcDay(now, 365),
        to,
        utcDay(now, 730),
        365
      ),
    };
  }
  let recent = await readRecent(config, siteId, range, now, only, zone);
  if (!recent.ok && recent.refused && zone !== UTC)
    recent = await readRecent(config, siteId, range, now, only);
  if (recent.ok) return recent;
  const report = await readRollups(
    db,
    siteId,
    utcDay(now, range - 1),
    utcDay(now, -1),
    utcDay(now, 2 * range - 1),
    range
  );
  return { ok: true, report, history: true, reason: recent.reason };
}
