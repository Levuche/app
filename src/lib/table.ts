/**
 * Plain helpers for the app's shared table (src/components/data-table):
 * its search, filter and page live in the address (?q=&state=&page=), so
 * a table works without a script, can be bookmarked and is read on the
 * server. No imports, so node tests load it.
 */

export interface TableQuery {
  /** What was typed in the search box, trimmed. */
  q: string;
  /** The chosen filter's key, or '' for all. */
  state: string;
  /** 1-based page number. */
  page: number;
  /**
   * Every other parameter in the address (a section, a date range), kept as
   * it is so the table's links carry it. One-time ones (`done`) are left out.
   */
  rest?: Record<string, string>;
}

/** Parameters the table owns, and ones a link should never carry over. */
const OWN = new Set(['q', 'state', 'page', 'done']);

type Params = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? '';

/** The table's query from a page's searchParams. */
export function readTableQuery(params: Params): TableQuery {
  const page = Number.parseInt(one(params.page), 10);
  const rest: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    const text = one(value);
    if (!OWN.has(key) && text) rest[key] = text;
  }
  return {
    q: one(params.q).trim().slice(0, 100),
    state: one(params.state).trim(),
    page: Number.isFinite(page) && page > 0 ? page : 1,
    rest,
  };
}

/** True when every word typed is in one of the row's texts. */
export function matchesSearch(
  q: string,
  texts: (string | null | undefined)[]
): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return words.every((word) => hay.includes(word));
}

export interface TablePage<T> {
  rows: T[];
  page: number;
  pages: number;
  total: number;
  /** 1-based number of the first and last row shown, 0 when none. */
  from: number;
  to: number;
}

/** Rows a page of the shared table shows unless a screen sets its own. */
export const TABLE_PER_PAGE = 25;

/** One page of rows; a page past the end shows the last one. */
export function pageOf<T>(
  rows: T[],
  page: number,
  per = TABLE_PER_PAGE
): TablePage<T> {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / per));
  const at = Math.min(Math.max(1, page), pages);
  const start = (at - 1) * per;
  const shown = rows.slice(start, start + per);
  return {
    rows: shown,
    page: at,
    pages,
    total,
    from: shown.length ? start + 1 : 0,
    to: start + shown.length,
  };
}

/**
 * The address for the table with some of its query changed. Empty values
 * and page 1 are left out, so the plain address is the first page of all.
 */
export function tableHref(
  base: string,
  query: TableQuery,
  changes: Partial<TableQuery> = {}
): string {
  const next = { ...query, ...changes };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(next.rest ?? {}))
    if (value) params.set(key, value);
  if (next.q) params.set('q', next.q);
  if (next.state) params.set('state', next.state);
  if (next.page > 1) params.set('page', String(next.page));
  const search = params.toString();
  return search ? `${base}?${search}` : base;
}

/**
 * A date in a table cell (app#843): "Today, 14:02", then the weekday and
 * time within the last six days ("Mon, 9:40"), then the day and month
 * ("3 Dec"), with the year once it isn't this year ("3 Dec 2025"). In
 * `timeZone` when given, so the server writes what the reader sees.
 */
export function tableWhen(when: Date, now: Date, timeZone?: string): string {
  const part = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(date);
  const day = (date: Date) =>
    part(date, { year: 'numeric', month: '2-digit', day: '2-digit' })
      .split('/')
      .reverse()
      .join('-');
  const time = part(when, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round(
    (Date.parse(day(now)) - Date.parse(day(when))) / 86_400_000
  );
  if (days === 0) return `Today, ${time}`;
  if (days > 0 && days < 7)
    return `${part(when, { weekday: 'short' })}, ${time}`;
  const sameYear =
    part(when, { year: 'numeric' }) === part(now, { year: 'numeric' });
  return part(when, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/**
 * Which way a list is shown (?view=), when it can be shown as cards or as
 * a table. Anything else in the address falls back to the first.
 */
export function readView<V extends string>(
  query: TableQuery,
  views: readonly V[]
): V {
  const asked = query.rest?.view ?? '';
  return (views as readonly string[]).includes(asked) ? (asked as V) : views[0];
}

/** How a table is sorted (?sort=): a column's key, and which way. */
export interface TableSort<K extends string = string> {
  key: K;
  desc: boolean;
}

/**
 * The sort a `?sort=` asks for: a column's key, or `-key` for the other
 * way round. Anything else in the address falls back to `fallback`.
 */
export function readSort<K extends string>(
  query: TableQuery,
  keys: readonly K[],
  fallback: TableSort<K>
): TableSort<K> {
  const asked = query.rest?.sort ?? '';
  const desc = asked.startsWith('-');
  const key = desc ? asked.slice(1) : asked;
  return (keys as readonly string[]).includes(key)
    ? { key: key as K, desc }
    : fallback;
}

/** A sort as its `?sort=` value. */
export const sortParam = (sort: TableSort) =>
  `${sort.desc ? '-' : ''}${sort.key}`;

/**
 * Rows in a sort's order: numbers as numbers, text in the reader's way
 * (accents and case don't split it). A tie keeps the rows' own order.
 */
export function sortRows<T, K extends string>(
  rows: readonly T[],
  sort: TableSort<K>,
  value: (row: T, key: K) => string | number | null
): T[] {
  const words = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const ordered = rows
    .map((row, at) => ({ row, at, key: value(row, sort.key) }))
    .sort((a, b) => {
      // Nothing to sort by goes last, whichever way.
      if (a.key === null || a.key === '')
        return b.key === null || b.key === '' ? a.at - b.at : 1;
      if (b.key === null || b.key === '') return -1;
      const by =
        typeof a.key === 'number' && typeof b.key === 'number'
          ? a.key - b.key
          : words.compare(String(a.key), String(b.key));
      return (sort.desc ? -by : by) || a.at - b.at;
    });
  return ordered.map((one) => one.row);
}
