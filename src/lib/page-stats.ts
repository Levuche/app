/*
 * Reading page stats (#460, docs/ANALYTICS.md section 7). The sites Worker
 * writes one Analytics Engine point per view, short-link click and link
 * press (sites/src/stats.ts, schema v2); this reads them back through
 * Cloudflare's SQL API, for the Stats tab (#461), agents (#463), the staff
 * view (#464) and the nightly totals (page-stats-rollup.ts).
 *
 * Rules: a site id is checked before it goes near SQL, never free text;
 * every count is SUM(_sample_interval); every query has a lower time bound;
 * days are UTC unless the reader asks for another time zone (#689, only the
 * last 7, 30 and 90 days: the nightly totals are UTC days); a failure is a
 * typed "unavailable", never thrown into a page. Runs in the app and in the
 * sites Worker (fetch and the Cache API).
 */
import { isZone, zoneNow } from './selling/calls.ts';
import { dateIn, plusDays, startOfDate } from './selling/times.ts';

/** The SQL API answers: rows as JSON objects, numbers sometimes as strings. */
type Row = Record<string, string | number | null>;

export interface ReaderConfig {
  /** Worker secret CF_ANALYTICS_TOKEN: Account Analytics Read. */
  token?: string;
  /** The Cloudflare account id. Found from the token when it isn't set. */
  accountId?: string;
  /** `levuche_page_stats`, or `levuche_page_stats_dev` on dev. */
  dataset: string;
  fetch?: typeof fetch;
  /**
   * Cloudflare's API, https://api.cloudflare.com by default. The e2e run
   * points it at the stand-in (e2e/mock-buildbase.mjs, CF_API_BASE).
   */
  apiBase?: string;
  /** Where answers are kept 5 minutes (the Cache API's default cache). */
  cache?: Cache;
  /**
   * How long one question to Cloudflare may take, in milliseconds, before
   * it counts as "can't be read". The app sets it, as someone waits for the
   * screen; the nightly job doesn't.
   */
  timeoutMs?: number;
}

/** What ends a question that takes longer than the reader's time for one. */
const inTime = ({ timeoutMs }: ReaderConfig) =>
  timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {};

export type Unavailable = {
  ok: false;
  reason: 'no-token' | 'rate-limited' | 'failed';
  /** Cloudflare read the question and turned it down (a 400 or a 422). */
  refused?: true;
};

export const UNAVAILABLE_TEXT = 'Stats can’t be read right now.';

/** A site id as the app makes them (crypto.randomUUID). */
export const isSiteId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

const DATASET = /^[a-z_][a-z0-9_]{0,63}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day in UTC as YYYY-MM-DD, `back` days before `from`. */
export function utcDay(from: Date, back = 0): string {
  const d = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())
  );
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** The time zone days are in when nothing says otherwise. */
export const UTC = 'UTC';

/**
 * The time zone to count days in (#689): the one asked for in the address,
 * else where the reader is (Cloudflare's `cf.timezone`), else UTC. Neither
 * is trusted: a zone the runtime doesn't know falls through.
 */
export function statsZone(asked: unknown, located?: unknown): string {
  const zone = [asked, located].find(isZone);
  return zone ? zoneNow(zone) : UTC;
}

/** The ranges the Stats tab offers, in days; 365 is "12 months". */
export const RANGES = [7, 30, 90, 365] as const;
export type Range = (typeof RANGES)[number];
export const isRange = (value: unknown): value is Range =>
  RANGES.includes(Number(value) as Range);

/** What each dimension reads, in schema v2's blobs. */
export const DIMENSIONS = {
  channel: { kind: 'view', columns: ['blob12'] },
  referrer: { kind: 'view', columns: ['blob5'] },
  utm_source: { kind: 'view', columns: ['blob6'] },
  campaign: { kind: 'view', columns: ['blob6', 'blob7', 'blob8'] },
  country: { kind: 'view', columns: ['blob3'] },
  device: { kind: 'view', columns: ['blob4'] },
  path: { kind: 'view', columns: ['blob2'] },
  link: {
    kind: 'link',
    // The page last (#1502): daily totals from before it have five parts.
    columns: ['blob14', 'blob15', 'blob16', 'blob17', 'blob18', 'blob2'],
  },
  short_link: { kind: 'click', columns: ['blob14', 'blob12'] },
} as const;
export type Dimension = keyof typeof DIMENSIONS;
export const DIMENSION_NAMES = Object.keys(DIMENSIONS) as Dimension[];

/** Values of a many-part dimension are kept as one text, tab-separated. */
export const SEP = '\t';

/** The block type of the links in the footer, which is on every page. */
const FOOTER = 'footer';

/**
 * Link counts with the footer's links once, not once for each page they
 * were pressed on: ten pages' footers would crowd out the other links.
 */
export function mergeFooterLinks(values: Count[]): Count[] {
  const sums = new Map<string, number>();
  for (const { value, count } of values) {
    const parts = value.split(SEP);
    const key =
      parts[1] === FOOTER ? [...parts.slice(0, 5), ''].join(SEP) : value;
    sums.set(key, (sums.get(key) ?? 0) + count);
  }
  return [...sums].map(([value, count]) => ({ value, count }));
}

/** The most values of a dimension one question asks for. */
const LIMIT = 50;
/** Links are asked for by page, so there are more of them. */
const LINK_LIMIT = 200;

const quote = (text: string) => `'${text.replace(/[\\']/g, '')}'`;

/**
 * Who a query is about: one site, or every site (staff, the nightly job).
 * Ids are checked; a bad one throws, as it's a bug, not a visitor's input.
 */
function sitesWhere(sites: string[] | 'all') {
  if (sites === 'all') return '';
  if (!sites.length || !sites.every(isSiteId))
    throw new Error('A site id is not an id');
  return ` AND index1 IN (${sites.map(quote).join(', ')})`;
}

/** When a day starts in a time zone, as the SQL API reads it: in UTC. */
const startsAt = (day: string, zone: string) =>
  zone === UTC
    ? `${day} 00:00:00`
    : new Date(startOfDate(day, zone))
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ');

/** From the start of `from` to the start of `to`, both YYYY-MM-DD in `zone`. */
function timeWhere(from: string, to: string, zone: string) {
  if (!DAY.test(from) || !DAY.test(to)) throw new Error('A day is not a day');
  return `timestamp >= toDateTime('${startsAt(from, zone)}') AND timestamp < toDateTime('${startsAt(to, zone)}')`;
}

/** The day a point is on, in `zone`. Checked: it goes in the SQL as text. */
function dayColumn(zone: string) {
  if (zone === UTC) return "formatDateTime(timestamp, '%Y-%m-%d') AS day";
  if (!isZone(zone) || !/^[A-Za-z0-9_+/-]+$/.test(zone))
    throw new Error('A time zone is not a time zone');
  return `formatDateTime(timestamp, '%Y-%m-%d', '${zone}') AS day`;
}

/** Leaves out the creator's own visits (channel self). */
const NOT_SELF = ` AND blob12 != 'self'`;

/**
 * Totals by day and kind, with the largest sample interval seen; or, with
 * `bySite`, by site and kind over the whole span (the nightly job).
 */
export function dailySql(
  dataset: string,
  sites: string[] | 'all',
  from: string,
  to: string,
  { bySite = false, zone = UTC } = {}
): string {
  if (!DATASET.test(dataset)) throw new Error('Not a dataset');
  const first = bySite ? 'index1 AS site' : dayColumn(zone);
  const group = bySite ? 'site, kind' : 'day, kind ORDER BY day';
  return `SELECT ${first}, blob1 AS kind, SUM(_sample_interval) AS n, MAX(_sample_interval) AS si FROM ${dataset} WHERE ${timeWhere(from, to, zone)}${sitesWhere(sites)}${NOT_SELF} GROUP BY ${group}`;
}

/** The creator's own visits, apart. */
export function selfSql(
  dataset: string,
  sites: string[] | 'all',
  from: string,
  to: string,
  zone = UTC
): string {
  if (!DATASET.test(dataset)) throw new Error('Not a dataset');
  return `SELECT SUM(_sample_interval) AS n FROM ${dataset} WHERE ${timeWhere(from, to, zone)}${sitesWhere(sites)} AND blob1 = 'view' AND blob12 = 'self'`;
}

/**
 * Views that came from another page of the same site (channel internal,
 * #22): a page opened, not a new visit.
 */
export function innerSql(
  dataset: string,
  sites: string[] | 'all',
  from: string,
  to: string,
  zone = UTC
): string {
  if (!DATASET.test(dataset)) throw new Error('Not a dataset');
  return `SELECT SUM(_sample_interval) AS n FROM ${dataset} WHERE ${timeWhere(from, to, zone)}${sitesWhere(sites)} AND blob1 = 'view' AND blob12 = 'internal'`;
}

/** What a short link's click that couldn't be saved is kept as (#1506). */
export const MISSED_CLICK = 'missed-click';

/** Short link clicks that couldn't be saved, across every page (staff). */
export function missedClicksSql(
  dataset: string,
  from: string,
  to: string
): string {
  if (!DATASET.test(dataset)) throw new Error('Not a dataset');
  return `SELECT SUM(_sample_interval) AS n FROM ${dataset} WHERE ${timeWhere(from, to, UTC)} AND index1 IN ('${MISSED_CLICK}') AND blob1 = '${MISSED_CLICK}'`;
}

/**
 * One dimension's values, most first. `bySite` and `byDay` group by site
 * and day too (the nightly job), with no limit.
 */
export function dimensionSql(
  dataset: string,
  dimension: Dimension,
  sites: string[] | 'all',
  from: string,
  to: string,
  { bySite = false, byDay = false, limit = LIMIT, zone = UTC } = {}
): string {
  if (!DATASET.test(dataset)) throw new Error('Not a dataset');
  const { kind, columns } = DIMENSIONS[dimension];
  const value = columns.map((c, i) => `${c} AS v${i}`);
  const group = [
    ...(bySite ? ['index1 AS site'] : []),
    ...(byDay ? [dayColumn(zone)] : []),
    ...value,
  ];
  const keys = [
    ...(bySite ? ['site'] : []),
    ...(byDay ? ['day'] : []),
    ...columns.map((_, i) => `v${i}`),
  ];
  // Short-link sources include self and qr: a short link isn't a page view.
  const self =
    dimension === 'channel' || dimension === 'short_link' ? '' : NOT_SELF;
  return `SELECT ${group.join(', ')}, SUM(_sample_interval) AS n FROM ${dataset} WHERE ${timeWhere(from, to, zone)}${sitesWhere(sites)} AND blob1 = '${kind}'${self} GROUP BY ${keys.join(', ')} ORDER BY n DESC${bySite || byDay ? '' : ` LIMIT ${Math.max(1, Math.min(500, Math.floor(limit)))}`}`;
}

export const apiBase = (config: ReaderConfig) =>
  (config.apiBase || 'https://api.cloudflare.com').replace(/\/+$/, '');

const accounts = new Map<string, string>();

/** The account the token belongs to, asked once per token. */
export async function accountOf(config: ReaderConfig): Promise<string | null> {
  if (config.accountId) return config.accountId;
  const token = config.token!;
  const known = accounts.get(token);
  if (known) return known;
  const response = await (config.fetch ?? fetch)(
    `${apiBase(config)}/client/v4/accounts?per_page=5`,
    { headers: { Authorization: `Bearer ${token}` }, ...inTime(config) }
  );
  if (!response.ok) return null;
  const body = (await response.json()) as { result?: { id?: string }[] };
  const id = body.result?.length === 1 ? body.result[0].id : undefined;
  if (!id || !/^[0-9a-f]{32}$/.test(id)) return null;
  accounts.set(token, id);
  return id;
}

/** Runs one query, kept 5 minutes; a failure is unavailable, logged. */
export async function query(
  config: ReaderConfig,
  sql: string
): Promise<{ ok: true; rows: Row[] } | Unavailable> {
  if (!config.token) return { ok: false, reason: 'no-token' };
  const key = config.cache
    ? new Request(
        `https://stats.levuche.invalid/sql?q=${encodeURIComponent(sql)}`
      )
    : null;
  try {
    const kept = key && (await config.cache!.match(key));
    if (kept) return { ok: true, rows: (await kept.json()) as Row[] };
    const account = await accountOf(config);
    if (!account) {
      console.error('Page stats: no account for the token');
      return { ok: false, reason: 'failed' };
    }
    const response = await (config.fetch ?? fetch)(
      `${apiBase(config)}/client/v4/accounts/${account}/analytics_engine/sql`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}` },
        body: `${sql} FORMAT JSON`,
        ...inTime(config),
      }
    );
    if (response.status === 429) {
      console.error('Page stats: rate limited');
      return { ok: false, reason: 'rate-limited' };
    }
    if (!response.ok) {
      console.error(`Page stats: the SQL API answered ${response.status}`);
      return response.status === 400 || response.status === 422
        ? { ok: false, reason: 'failed', refused: true }
        : { ok: false, reason: 'failed' };
    }
    const body = (await response.json()) as { data?: Row[] };
    const rows = body.data ?? [];
    if (key)
      await config
        .cache!.put(
          key,
          new Response(JSON.stringify(rows), {
            headers: { 'Cache-Control': 'public, max-age=300' },
          })
        )
        .catch(() => undefined);
    return { ok: true, rows };
  } catch (error) {
    console.error(
      'Page stats: reading failed',
      error instanceof Error ? error.message : 'unknown'
    );
    return { ok: false, reason: 'failed' };
  }
}

const num = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.round(n) : 0;
};

/** A dimension's row values as one text (tab-separated parts). */
export const valueOf = (row: Row, parts: number) =>
  Array.from({ length: parts }, (_, i) => String(row[`v${i}`] ?? '')).join(SEP);

// ---- The report the Stats tab, agents and CSV show ----

export interface Count {
  value: string;
  count: number;
}
/**
 * Puts blank and "direct" channels in one row (#689): both are visits with no
 * known source, which the stats call "Typed or unknown", so two rows with the
 * same name read as a mistake. Most first, as the lists show them.
 */
export function mergeBlankChannels(values: Count[]): Count[] {
  const sums = new Map<string, number>();
  for (const { value, count } of values) {
    const key = value.trim() || 'direct';
    sums.set(key, (sums.get(key) ?? 0) + count);
  }
  return [...sums]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}
export interface DayTotals {
  day: string;
  views: number;
  links: number;
  clicks: number;
}
export interface LinkRow {
  key: string;
  blockType: string;
  targetHost: string;
  targetPath: string;
  label: string;
  /** The path of the page it's on; '' in the footer or when it isn't known. */
  page: string;
  count: number;
}
export interface ShortLinkRow {
  name: string;
  count: number;
  channels: Count[];
}
export interface Campaign {
  source: string;
  medium: string;
  campaign: string;
  count: number;
}

export interface StatsReport {
  range: Range;
  /** First day in the range and the day after the last, in `zone`. */
  from: string;
  to: string;
  /** The time zone the days are in: UTC for the kept daily totals. */
  zone: string;
  days: DayTotals[];
  totals: { views: number; links: number; clicks: number };
  previous: { views: number; links: number; clicks: number };
  self: number;
  /**
   * Of the views, those from another page of the site, in the range and
   * before it: the rest are visits (visitsOf).
   */
  inner: { now: number; before: number };
  channels: Count[];
  referrers: Count[];
  campaigns: Campaign[];
  countries: Count[];
  devices: Count[];
  pages: Count[];
  links: LinkRow[];
  shortLinks: ShortLinkRow[];
  /** Some of the counts are estimates (Analytics Engine sampled them). */
  sampled: boolean;
}

/** Every day from `from` up to (not including) `to`. */
export function daysBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d < end && out.length < 400) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const KIND_FIELD = { view: 'views', link: 'links', click: 'clicks' } as const;

/** Day rows (day, kind, n) into one row per day, every day there. */
export function dayTotals(
  rows: { day: string; kind: string; n: number }[],
  from: string,
  to: string
): DayTotals[] {
  const byDay = new Map(
    daysBetween(from, to).map((day) => [
      day,
      { day, views: 0, links: 0, clicks: 0 },
    ])
  );
  for (const row of rows) {
    const field = KIND_FIELD[row.kind as keyof typeof KIND_FIELD];
    const day = byDay.get(row.day);
    if (field && day) day[field] += row.n;
  }
  return [...byDay.values()];
}

const sum = (days: DayTotals[]) =>
  days.reduce(
    (t, d) => ({
      views: t.views + d.views,
      links: t.links + d.links,
      clicks: t.clicks + d.clicks,
    }),
    { views: 0, links: 0, clicks: 0 }
  );

/**
 * Link counts, most first, as rows: one for each link. Counts of the same
 * link with no page (the footer's, and daily totals kept from before #1502)
 * or with another one (its page's address was changed) are added up, under
 * the page it was pressed on most.
 */
function linkRows(values: Count[]): LinkRow[] {
  const rows = new Map<string, LinkRow>();
  for (const { value, count } of values) {
    const [
      key = '',
      blockType = '',
      targetHost = '',
      targetPath = '',
      label = '',
      path = '',
    ] = value.split(SEP);
    const page = blockType === FOOTER ? '' : path;
    const same = [key, blockType, targetHost, targetPath, label].join(SEP);
    const row = rows.get(same);
    if (row) {
      row.count += count;
      row.page ||= page;
    } else
      rows.set(same, {
        key,
        blockType,
        targetHost,
        targetPath,
        label,
        page,
        count,
      });
  }
  return [...rows.values()].sort(
    (a, b) => b.count - a.count || a.label.localeCompare(b.label)
  );
}

/** Dimension values (tab-joined) and counts into the report's lists. */
export function shapeReport(input: {
  range: Range;
  from: string;
  to: string;
  zone?: string;
  days: DayTotals[];
  previousDays: DayTotals[];
  self: number;
  /** Views from the site's own pages in the days before. */
  innerBefore: number;
  values: Partial<Record<Dimension, Count[]>>;
  sampled: boolean;
}): StatsReport {
  const list = (d: Dimension) =>
    [...(input.values[d] ?? [])]
      .filter((one) => one.count > 0)
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
  const parts = (value: string) => value.split(SEP);
  const shortLinks = new Map<string, ShortLinkRow>();
  for (const { value, count } of list('short_link')) {
    const [name = '', channel = ''] = parts(value);
    const one = shortLinks.get(name) ?? { name, count: 0, channels: [] };
    one.count += count;
    one.channels.push({ value: channel || 'direct', count });
    shortLinks.set(name, one);
  }
  return {
    range: input.range,
    from: input.from,
    to: input.to,
    zone: input.zone ?? UTC,
    days: input.days,
    totals: sum(input.days),
    previous: sum(input.previousDays),
    self: input.self,
    inner: {
      now: list('channel').find((one) => one.value === 'internal')?.count ?? 0,
      before: input.innerBefore,
    },
    channels: mergeBlankChannels(list('channel')).filter(
      (one) => one.value !== 'self'
    ),
    referrers: list('referrer').filter((one) => one.value),
    campaigns: list('campaign')
      .map(({ value, count }) => {
        const [source = '', medium = '', campaign = ''] = parts(value);
        return { source, medium, campaign, count };
      })
      .filter((one) => one.source || one.medium || one.campaign),
    countries: list('country').map((one) => ({
      ...one,
      value: one.value || '(unknown)',
    })),
    devices: list('device'),
    pages: list('path'),
    links: linkRows(list('link')),
    shortLinks: [...shortLinks.values()]
      .map((one) => ({ ...one, channels: mergeBlankChannels(one.channels) }))
      .sort((a, b) => b.count - a.count),
    sampled: input.sampled,
  };
}

/**
 * Visits in the range and before it: views that didn't come from another
 * page of the same site, so going round five pages is one visit (#22). On a
 * site with one page they are its views.
 */
export const visitsOf = ({ totals, previous, inner }: StatsReport) => ({
  now: Math.max(0, totals.views - inner.now),
  before: Math.max(0, previous.views - inner.before),
});

/**
 * One site's report for the last 7, 30 or 90 days, from Analytics Engine
 * (fresh to the minute), today included. 12 months come from the daily
 * totals in D1 (page-stats-rollup.ts `readRollups`). Days are `zone`'s own,
 * so today starts at the creator's midnight (#689).
 *
 * `only` asks for the range's totals and these lists alone, for a screen
 * that shows no more (Home's card): what isn't asked for is empty, the
 * days before and the creator's own visits too.
 */
export async function readRecent(
  config: ReaderConfig,
  siteId: string,
  range: 7 | 30 | 90,
  now = new Date(),
  only?: readonly Dimension[],
  zone = UTC
): Promise<{ ok: true; report: StatsReport } | Unavailable> {
  if (!isSiteId(siteId)) throw new Error('A site id is not an id');
  const today = dateIn(now.getTime(), zone);
  const to = plusDays(today, 1);
  const from = plusDays(today, 1 - range);
  const before = plusDays(today, 1 - 2 * range);
  const sites = [siteId];
  const ds = config.dataset;
  const names = only ?? DIMENSION_NAMES;
  const notAsked = { ok: true, rows: [] as Row[] } as const;
  const [daily, previous, self, innerBefore, ...dims] = await Promise.all([
    query(config, dailySql(ds, sites, from, to, { zone })),
    only
      ? notAsked
      : query(config, dailySql(ds, sites, before, from, { zone })),
    only ? notAsked : query(config, selfSql(ds, sites, from, to, zone)),
    only ? notAsked : query(config, innerSql(ds, sites, before, from, zone)),
    ...names.map((d) =>
      query(
        config,
        dimensionSql(ds, d, sites, from, to, {
          zone,
          limit: d === 'link' ? LINK_LIMIT : LIMIT,
        })
      )
    ),
  ]);
  for (const one of [daily, previous, self, innerBefore, ...dims])
    if (!one.ok) return one;
  const rows = (r: typeof daily) => (r.ok ? r.rows : []);
  const asDays = (r: typeof daily) =>
    rows(r).map((row) => ({
      day: String(row.day),
      kind: String(row.kind),
      n: num(row.n),
    }));
  const values: Partial<Record<Dimension, Count[]>> = {};
  names.forEach((d, i) => {
    const parts = DIMENSIONS[d].columns.length;
    values[d] = rows(dims[i]).map((row) => ({
      value: valueOf(row, parts),
      count: num(row.n),
    }));
  });
  return {
    ok: true,
    report: shapeReport({
      range,
      from,
      to,
      zone,
      days: dayTotals(asDays(daily), from, to),
      previousDays: dayTotals(asDays(previous), before, from),
      self: num(rows(self)[0]?.n),
      innerBefore: num(rows(innerBefore)[0]?.n),
      values,
      sampled: rows(daily).some((row) => num(row.si) > 1),
    }),
  };
}

const csvCell = (value: string | number) => {
  const text = String(value);
  // A cell that a spreadsheet would run as a formula is kept as text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * The report as CSV, the rows the Stats tab shows: totals by day, then each
 * list for the range. Only totals: never a time of day or a single visit.
 */
export function reportCsv(report: StatsReport): string {
  const rows: (string | number)[][] = [
    [
      'section',
      'day or value',
      'views',
      'link clicks',
      'short link clicks',
      'page',
    ],
    ...report.days.map((d) => ['day', d.day, d.views, d.links, d.clicks]),
  ];
  const add = (section: string, list: Count[]) =>
    list.forEach((one) => rows.push([section, one.value, one.count, '', '']));
  add('channel', report.channels);
  add('referring site', report.referrers);
  report.campaigns.forEach((c) =>
    rows.push([
      'campaign',
      [c.source, c.medium, c.campaign].join(' / '),
      c.count,
      '',
      '',
    ])
  );
  add('page', report.pages);
  add('country', report.countries);
  add('device', report.devices);
  report.links.forEach((l) =>
    rows.push([
      'link',
      `${l.label || l.key} (${l.targetHost}${l.targetPath})`,
      '',
      l.count,
      '',
      l.page,
    ])
  );
  report.shortLinks.forEach((l) =>
    rows.push(['short link', l.name, '', '', l.count])
  );
  if (report.inner.now) rows.push(['visits', '', visitsOf(report).now, '', '']);
  if (report.self) rows.push(['your own visits', '', report.self, '', '']);
  rows.push(['time zone of the days', report.zone, '', '', '']);
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}
