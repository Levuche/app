import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonClasses } from '@/lib/button';
import { tableHref, type TablePage, type TableQuery } from '@/lib/table';
import { TableSearchForm, TableSearchInput } from './table-search-box';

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

/**
 * A search box (app#843). Searching starts again at page 1 and keeps the
 * filter; put any other parameters to keep in `keep` as hidden fields.
 * With a script it searches as typing pauses; the label is for screen
 * readers, the placeholder says what to type.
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
    // Sized by width alone, so it sits the same in a toolbar row and in a
    // column, where a flex basis set its height (a tall gap above and
    // below it, app#930).
    <TableSearchForm className="flex w-full max-w-full min-w-0 items-center gap-2 sm:w-80 sm:flex-none">
      <label htmlFor="table-search" className="sr-only">
        {label}
      </label>
      <TableSearchInput
        id="table-search"
        name="q"
        defaultValue={query.q}
        placeholder={placeholder}
      />
      {query.state ? (
        <input type="hidden" name="state" value={query.state} />
      ) : null}
      {Object.entries({ ...query.rest, ...keep }).map(([name, value]) =>
        value ? (
          <input key={name} type="hidden" name={name} value={value} />
        ) : null
      )}
      <button type="submit" className={buttonClasses('secondary')}>
        Search
      </button>
    </TableSearchForm>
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
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {filters.map((filter) => {
          const current = query.state === filter.key;
          return (
            <li key={filter.key || 'all'}>
              <Link
                href={to({ state: filter.key, page: 1 })}
                aria-current={current ? 'true' : undefined}
                data-filter={filter.key || 'all'}
                className="font-app text-app-small border-lv-line bg-lv-surface text-lv-text-2 aria-[current=true]:bg-lv-brand-soft aria-[current=true]:text-lv-on-brand-soft focus-visible:outline-lv-focus [@media(hover:hover)]:hover:border-lv-line-strong inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 font-medium no-underline transition-colors duration-(--lv-duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 aria-[current=true]:border-transparent motion-reduce:transition-none pointer-coarse:min-h-11"
              >
                {filter.label}
                <b className="text-lv-text-3 font-semibold tabular-nums">
                  {filter.count}
                </b>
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
        className={buttonClasses('ghost', 'pointer-events-none opacity-45')}
      >
        {text}
      </span>
    ) : (
      <Link href={to({ page })} rel={rel} className={buttonClasses('ghost')}>
        {text}
      </Link>
    );
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <p
        className="text-lv-text-2 text-app-small m-0 tabular-nums"
        data-table-range
      >
        {shown.total === 0
          ? `No ${noun}`
          : `Showing ${shown.from}–${shown.to} of ${shown.total} ${noun}`}
        {shown.pages > 1 ? ` · page ${shown.page} of ${shown.pages}` : ''}
      </p>
      {shown.pages > 1 ? (
        <div className="flex gap-1">
          {step(shown.page - 1, 'Previous', 'prev')}
          {step(shown.page + 1, 'Next', 'next')}
        </div>
      ) : null}
    </nav>
  );
}

/**
 * What shows while rows are selected (app#843): how many, the actions for
 * them, and a way to clear. It sits under the table, raised above it.
 */
export function TableBulkBar({
  count,
  children,
}: {
  count: number;
  /** The actions, Clear last. */
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div
      role="region"
      aria-label="Selected rows"
      data-table-bulk
      className="bg-lv-surface border-lv-line shadow-app-lg rounded-app-lg font-app sticky bottom-[calc(var(--shell-tabbar-h,0px)+0.75rem)] z-(--lv-z-sticky) mt-3 flex flex-wrap items-center gap-2 border px-3 py-2"
    >
      <p
        className="text-app-body-strong m-0 me-auto tabular-nums"
        aria-live="polite"
      >
        {count} selected
      </p>
      {children}
    </div>
  );
}
