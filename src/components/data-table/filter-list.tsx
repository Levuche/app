'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { cn } from '@levuche/kit';
import { CheckIcon } from '@/components/app-icons';
import { fieldBox } from '@/lib/app-ui';
import { tableHref, type TableQuery } from '@/lib/table';
import type { TableFilter } from './table-controls';

/** Rows shown before "Show all". */
const FIRST = 8;

const row =
  'font-app text-app-body text-lv-text focus-visible:outline-lv-focus rounded-app-md [@media(hover:hover)]:hover:bg-lv-surface-2 flex min-h-9 w-full items-center gap-2 px-2.5 py-1 text-start no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:min-h-11';

/**
 * TableFilters for choices that grow, such as a page's forms (#1648): a
 * list with counts, one to a line, in a column beside what it narrows. The
 * first eight, and Show all; past eight, a box finds one by its name. The
 * rows are links, so choosing works without a script. A short fixed set (an
 * order's status) stays TableFilters.
 */
export function FilterList({
  base,
  query,
  filters,
  label,
  find,
}: {
  base: string;
  query: TableQuery;
  /** Everything first, then each choice. */
  filters: TableFilter[];
  label: string;
  /** The box's name ("Find a section"). */
  find: string;
}) {
  const id = useId();
  const [every, setEvery] = useState(false);
  const [text, setText] = useState('');
  const words = text.trim().toLowerCase();
  const long = filters.length > FIRST + 1;
  const shown = filters.filter((filter, i) =>
    words
      ? filter.key && filter.label.toLowerCase().includes(words)
      : every || i <= FIRST || filter.key === query.state
  );
  return (
    <div className="flex flex-col gap-2">
      {long ? (
        <>
          <label htmlFor={id} className="sr-only">
            {find}
          </label>
          <input
            id={id}
            type="search"
            value={text}
            placeholder={find}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
            className={cn(
              fieldBox,
              'min-h-app-control-lg pointer-fine:min-h-app-control'
            )}
          />
        </>
      ) : null}
      <nav aria-label={label}>
        <ul className="m-0 flex list-none flex-col p-0">
          {shown.map((filter) => {
            const current = query.state === filter.key;
            return (
              <li key={filter.key || 'all'}>
                <Link
                  href={tableHref(base, query, { state: filter.key, page: 1 })}
                  aria-current={current ? 'true' : undefined}
                  data-filter={filter.key || 'all'}
                  className={cn(
                    row,
                    current &&
                      'bg-lv-brand-soft text-lv-on-brand-soft font-semibold'
                  )}
                >
                  {current ? (
                    <CheckIcon size={16} className="shrink-0" />
                  ) : null}
                  <span className="min-w-0 break-words">{filter.label}</span>{' '}
                  {filter.count === null ? null : (
                    <span className="text-app-small text-lv-text-2 ms-auto shrink-0 tabular-nums">
                      {filter.count}
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {words && !shown.length ? (
        <p role="status" className="text-lv-text-2 m-0 px-2.5">
          None has that name.
        </p>
      ) : null}
      {long && !every && !words ? (
        <button
          type="button"
          onClick={() => setEvery(true)}
          className={cn(
            row,
            'text-lv-link cursor-pointer border-0 bg-transparent font-semibold'
          )}
        >
          Show all {filters.length - 1}
        </button>
      ) : null}
    </div>
  );
}
