'use client';

import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { ChevronDownIcon } from '@/components/app-icons';
import { SearchIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';

const field =
  'border-lv-field-border bg-lv-card text-lv-text hover:border-lv-link min-h-control rounded-tile w-full min-w-0 border-2 px-3 font-[inherit] text-base transition-colors sm:text-body';
const label = 'text-small text-lv-text-2 font-bold';

const noChanges = () => () => {};

const WIDE = '(min-width: 1024px)';
const onWidth = (change: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', change);
  return () => query.removeEventListener('change', change);
};

export interface SectionChoice {
  blockId: string;
  name: string;
  count: number;
}

/**
 * The Answers tab's filter: a plain GET form, so the address holds what's
 * shown and Back, a reload or a shared link keeps it. The browser adds its
 * time zone, so From and To are the creator's own days (UTC without it).
 */
export function AnswerFilters({
  workspaceId,
  sections,
  total,
  section,
  search,
  from,
  to,
  filtered,
}: {
  workspaceId: string;
  sections: SectionChoice[];
  total: number;
  section: string;
  search: string;
  from: string;
  to: string;
  filtered: boolean;
}) {
  const offset = useSyncExternalStore(
    noChanges,
    () => String(new Date().getTimezoneOffset()),
    () => ''
  );
  // Section and days fold away on a phone, so the answers come first;
  // beside the list on a wide screen, or once used, they're open.
  const wide = useSyncExternalStore(
    onWidth,
    () => window.matchMedia(WIDE).matches,
    () => false
  );
  const [opened, setOpened] = useState<boolean | null>(null);
  const open = opened ?? (wide || Boolean(section || from || to));
  return (
    <form
      method="get"
      action={`/sites/${workspaceId}/answers`}
      role="search"
      aria-label="Filter answers"
      data-answer-filters
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-4 border-2"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="answers-q" className={label}>
          Search
        </label>
        <div className="relative">
          <SearchIcon
            aria-hidden
            className="text-lv-text-2 pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
          />
          <input
            id="answers-q"
            name="q"
            type="search"
            defaultValue={search}
            maxLength={100}
            placeholder="Name, email, words…"
            className={`${field} ps-10`}
          />
        </div>
      </div>
      <details
        open={open}
        onToggle={(event) => setOpened(event.currentTarget.open)}
        className="group"
        data-answer-more
      >
        <summary className="text-lv-link flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-bold [&::-webkit-details-marker]:hidden">
          Section and days
          <ChevronDownIcon className="shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="flex flex-col gap-4 pt-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="answers-section" className={label}>
              Section
            </label>
            <select
              id="answers-section"
              name="section"
              defaultValue={section}
              className={field}
            >
              <option value="">All sections ({total})</option>
              {sections.map((one) => (
                <option key={one.blockId} value={one.blockId}>
                  {one.name} ({one.count})
                </option>
              ))}
            </select>
          </div>
          <fieldset className="m-0 flex min-w-0 flex-col gap-1.5 border-0 p-0">
            <legend className={`${label} mb-1.5 p-0`}>Sent between</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="answers-from" className="text-small">
                  From
                </label>
                <input
                  id="answers-from"
                  name="from"
                  type="date"
                  defaultValue={from}
                  className={field}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor="answers-to" className="text-small">
                  To
                </label>
                <input
                  id="answers-to"
                  name="to"
                  type="date"
                  defaultValue={to}
                  className={field}
                />
              </div>
            </div>
          </fieldset>
        </div>
      </details>
      {offset ? <input type="hidden" name="tz" value={offset} /> : null}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClasses('outline', 'flex-1')}>
          Show answers
        </button>
        {filtered ? (
          <Link
            href={`/sites/${workspaceId}/answers`}
            className={buttonClasses('quiet')}
            data-answers-clear
          >
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
