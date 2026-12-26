'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { ChevronDownIcon } from '@/components/app-icons';
import { DateRangeField } from '@/components/app-ui';
import {
  FilterList,
  type TableFilter,
  TableSearch,
} from '@/components/data-table';
import { isDay } from '@/lib/app-dates';
import { buttonClasses } from '@/lib/button';
import { type TableQuery, tableHref } from '@/lib/table';

const noChanges = () => () => {};

const WIDE = '(min-width: 1024px)';
const onWidth = (change: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
};

/**
 * The Answers tab's filter, on the shared table's parts
 * (src/components/data-table): its search box (`q`), its list of
 * sections (`state`, a block id), which holds many (#1648), and the tab's own days (`from`, `to`,
 * a shared DateRangeField, app#993, with the browser's `tz`, so they're the creator's own days; UTC without
 * script). Everything stays in the address, so each part keeps the others.
 * The sections and days fold away on a phone, so the answers come first.
 */
export function AnswerFilters({
  base,
  query,
  sections,
  filtered,
}: {
  base: string;
  query: TableQuery;
  sections: TableFilter[];
  filtered: boolean;
}) {
  const offset = useSyncExternalStore(
    noChanges,
    () => String(new Date().getTimezoneOffset()),
    () => ''
  );
  const wide = useSyncExternalStore(
    onWidth,
    () => window.matchMedia(WIDE).matches,
    () => false
  );
  const [opened, setOpened] = useState<boolean | null>(null);
  const rest = query.rest ?? {};
  const open = opened ?? (wide || Boolean(query.state || rest.from || rest.to));
  return (
    <div
      data-answer-filters
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border"
    >
      <TableSearch
        query={query}
        label="Search"
        placeholder="Name, email, words…"
      />
      <details
        open={open}
        onToggle={(event) => setOpened(event.currentTarget.open)}
        className="group"
        data-answer-more
      >
        <summary className="text-lv-link flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-semibold [&::-webkit-details-marker]:hidden">
          Section and days
          <ChevronDownIcon className="shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="flex flex-col gap-4 pt-2">
          <div className="flex flex-col gap-2">
            <p className="text-app-small m-0 font-semibold">Section</p>
            <FilterList
              base={base}
              query={query}
              filters={sections}
              label="Sections"
              find="Find a section"
            />
          </div>
          <form
            method="get"
            action={base}
            className="m-0 flex flex-col gap-3"
            data-answer-days
          >
            <DateRangeField
              id="answers-days"
              label="Sent between"
              fromName="from"
              toName="to"
              defaultValue={{
                from: isDay(rest.from) ? rest.from : undefined,
                to: isDay(rest.to) ? rest.to : undefined,
              }}
            />
            {query.q ? <input type="hidden" name="q" value={query.q} /> : null}
            {query.state ? (
              <input type="hidden" name="state" value={query.state} />
            ) : null}
            {offset ? <input type="hidden" name="tz" value={offset} /> : null}
            <button type="submit" className={buttonClasses('outline')}>
              Show these days
            </button>
          </form>
        </div>
      </details>
      {filtered ? (
        <Link
          href={tableHref(base, { q: '', state: '', page: 1 })}
          className={buttonClasses('quiet')}
          data-answers-clear
        >
          Clear search and filters
        </Link>
      ) : null}
    </div>
  );
}
