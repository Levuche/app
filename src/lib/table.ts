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

/** One page of rows; a page past the end shows the last one. */
export function pageOf<T>(rows: T[], page: number, per = 20): TablePage<T> {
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
