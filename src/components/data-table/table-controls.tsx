import { cn } from '@levuche/kit';
import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { tableHref, type TablePage, type TableQuery } from '@/lib/table';

/*
 * Search, filters and pages for the shared table. They change the address
 * (?q=&state=&page=), so they work without a script and the page reads them
 * on the server with readTableQuery (src/lib/table.ts).
 */

/**
 * Builds the address for a changed query. By default tableHref(base, query,
 * changes); pass your own to carry other parameters (a date range, a
 * section) that the table doesn't know about.
 */
export type TableHref = (changes: Partial<TableQuery>) => string;

const hrefOf = (
  base: string | undefined,
  query: TableQuery,
  href?: TableHref
): TableHref => href ?? ((changes) => tableHref(base ?? '', query, changes));

const field =
  'border-lv-field-border bg-lv-bg text-lv-text rounded-tile min-h-control border-2 px-3 font-[inherit]';

/**
 * A search box. Searching starts again at page 1 and keeps the filter; put
 * any other parameters to keep in `keep` as hidden fields.
 */
export function TableSearch({
  query,
  label,
  placeholder,
  keep = {},
}: {
  query: TableQuery;
  label: string;
  placeholder?: string;
  keep?: Record<string, string>;
}) {
  return (
    <form role="search" method="get" className="flex flex-wrap items-end gap-2">
      <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
        <label htmlFor="table-search" className="text-small font-semibold">
          {label}
        </label>
        <input
          id="table-search"
          type="search"
          name="q"
          defaultValue={query.q}
          placeholder={placeholder}
          autoComplete="off"
          className={cn(field, 'w-full min-w-0')}
        />
      </div>
      {query.state ? (
        <input type="hidden" name="state" value={query.state} />
      ) : null}
      {Object.entries({ ...query.rest, ...keep }).map(([name, value]) =>
        value ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null
      )}
      <button type="submit" className={buttonClasses('outline')}>
        Search
      </button>
    </form>
  );
}

export interface TableFilter {
  /** The ?state= value, or '' for all. */
  key: string;
  label: string;
  count: number;
}

/** Filter links with their counts; the chosen one is marked current. */
export function TableFilters({
  base,
  query,
  filters,
  label,
  href,
}: {
  base?: string;
  query: TableQuery;
  filters: TableFilter[];
  label: string;
  href?: TableHref;
}) {
  const to = hrefOf(base, query, href);
  return (
    <nav aria-label={label}>
      <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
        {filters.map((filter) => {
          const current = query.state === filter.key;
          return (
            <li key={filter.key || 'all'}>
              <Link
                href={to({ state: filter.key, page: 1 })}
                aria-current={current ? 'true' : undefined}
                data-filter={filter.key || 'all'}
                className={cn(
                  'text-small inline-flex min-h-10 items-center gap-2 rounded-full border-2 px-3 font-semibold no-underline transition-colors',
                  current
                    ? 'bg-lv-primary text-lv-on-primary border-transparent'
                    : 'border-lv-border text-lv-link hover:border-lv-link hover:bg-lv-surface-2'
                )}
              >
                {filter.label}
                <span
                  className={cn(
                    'rounded-full px-2 tabular-nums',
                    current ? 'bg-lv-on-primary/20' : 'bg-lv-surface-2'
                  )}
                >
                  {filter.count}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** "Showing 21–40 of 45", with Previous and Next. */
export function TablePagination<T>({
  base,
  query,
  shown,
  noun,
  href,
}: {
  base?: string;
  query: TableQuery;
  href?: TableHref;
  shown: TablePage<T>;
  /** Plural, as in "of 45 showcases". */
  noun: string;
}) {
  const to = hrefOf(base, query, href);
  const step = (page: number, text: string, rel: 'prev' | 'next') =>
    page < 1 || page > shown.pages ? (
      <span
        aria-disabled="true"
        className={buttonClasses('outline', 'pointer-events-none opacity-50')}
      >
        {text}
      </span>
    ) : (
      <Link href={to({ page })} rel={rel} className={buttonClasses('outline')}>
        {text}
      </Link>
    );
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p className="text-lv-text-2 text-small m-0" data-table-range>
        {shown.total === 0
          ? `No ${noun}`
          : `Showing ${shown.from}–${shown.to} of ${shown.total} ${noun}`}
        {shown.pages > 1 ? ` · page ${shown.page} of ${shown.pages}` : ''}
      </p>
      {shown.pages > 1 ? (
        <div className="flex gap-2">
          {step(shown.page - 1, 'Previous', 'prev')}
          {step(shown.page + 1, 'Next', 'next')}
        </div>
      ) : null}
    </nav>
  );
}
