import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { tableHref, type TableQuery } from '@/lib/table';
import {
  TableFilters,
  TableSearch,
  type TableFilter,
  type TableHref,
} from './table-controls';

/*
 * One set of controls for every list the app shows, as cards or as a
 * table: a search box, the filter chips and, where a list can be shown
 * both ways, a switch between cards and a table. Each screen passes what
 * it searches and filters; how they look lives here, so they look the
 * same everywhere. Everything is in the address (?q=&state=&view=&page=),
 * so it works without a script. The pages go under the list, with
 * TablePagination.
 */

export interface ListView<V extends string = string> {
  /** The ?view= value. */
  key: V;
  label: string;
  icon: ReactNode;
}

/** Cards or a table, as two links; the one showing is marked current. */
export function ViewSwitch<V extends string>({
  query,
  base,
  href,
  views,
  current,
  label = 'Show as',
}: {
  query: TableQuery;
  base?: string;
  href?: TableHref;
  views: ListView<V>[];
  current: V;
  label?: string;
}) {
  // The first view is the plain address, so its link leaves ?view= out.
  const to = (view: V) => {
    const rest = { ...query.rest };
    if (view === views[0].key) delete rest.view;
    else rest.view = view;
    return href
      ? href({ rest })
      : tableHref(base ?? '', { ...query, rest });
  };
  return (
    <nav aria-label={label} className="flex shrink-0">
      <ul
        data-view-switch
        className="border-lv-line bg-lv-surface rounded-app-md m-0 flex list-none gap-0.5 border p-0.5"
      >
        {views.map((view) => (
          <li key={view.key}>
            <Link
              href={to(view.key)}
              aria-current={view.key === current ? 'true' : undefined}
              data-view={view.key}
              className="font-app text-app-small text-lv-text-2 aria-[current=true]:bg-lv-brand-soft aria-[current=true]:text-lv-on-brand-soft focus-visible:outline-lv-focus rounded-app-sm [@media(hover:hover)]:hover:text-lv-text inline-flex h-7 items-center gap-1.5 px-2.5 font-medium no-underline transition-colors duration-(--lv-duration-fast) focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none pointer-coarse:min-h-11 [&_svg]:size-4"
            >
              {view.icon}
              {view.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/**
 * Search, filters and the view switch above a list of cards or a table.
 * Leave out what a screen doesn't need.
 */
export function ListControls<V extends string>({
  query,
  base,
  href,
  search,
  filters,
  views,
  className,
  children,
}: {
  query: TableQuery;
  base?: string;
  href?: TableHref;
  search?: { label: string; placeholder?: string };
  filters?: { label: string; items: TableFilter[] };
  views?: { items: ListView<V>[]; current: V; label?: string };
  className?: string;
  /** Anything else for the top row, like a sort menu. */
  children?: ReactNode;
}) {
  const showFilters = filters && filters.items.length > 1;
  return (
    <div data-list-controls className={cn('flex flex-col gap-3', className)}>
      {search || views || children ? (
        <div className="flex flex-wrap items-center gap-2">
          {search ? (
            <TableSearch
              query={query}
              label={search.label}
              placeholder={search.placeholder}
            />
          ) : null}
          {children}
          {views ? (
            <div className="ms-auto">
              <ViewSwitch
                query={query}
                base={base}
                href={href}
                views={views.items}
                current={views.current}
                label={views.label}
              />
            </div>
          ) : null}
        </div>
      ) : null}
      {showFilters ? (
        <TableFilters
          base={base}
          query={query}
          href={href}
          filters={filters.items}
          label={filters.label}
        />
      ) : null}
    </div>
  );
}
