'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import { SearchIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import {
  guideCount,
  MAX_QUERY,
  searchGuides,
  type GuideEntry,
} from '@/lib/help';

/**
 * The list of help guides with a search box. With JavaScript the list
 * narrows as the creator types; without it, the box is a plain form that
 * asks /help?q=… and the server draws the same narrowed list. `inPanel` is
 * the help panel's list (help-panel.tsx): it leaves the address alone, and
 * the panel opens a guide in place when its card is chosen.
 */
export function HelpSearch({
  guides,
  initialQuery,
  inPanel = false,
}: {
  guides: GuideEntry[];
  initialQuery: string;
  inPanel?: boolean;
}) {
  const Title = inPanel ? 'h3' : 'h2';
  const [query, setQuery] = useState(initialQuery);
  const id = useId();
  const found = searchGuides(guides, query);
  const searching = query.trim() !== '';

  const search = (next: string) => {
    const value = next.slice(0, MAX_QUERY);
    setQuery(value);
    if (inPanel) return;
    // Keep the address in step, so reloading or going back shows the same
    // list, without a new entry in the history for every letter.
    const url = value.trim()
      ? `/help?q=${encodeURIComponent(value.trim())}`
      : '/help';
    window.history.replaceState(window.history.state, '', url);
  };

  return (
    <>
      <form
        role="search"
        aria-label="Guides"
        action="/help"
        method="get"
        onSubmit={(event) => event.preventDefault()}
        className="flex flex-col gap-1.5"
      >
        <label htmlFor={id} className="font-semibold">
          Search the guides
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id={id}
            type="search"
            name="q"
            value={query}
            maxLength={MAX_QUERY}
            autoComplete="off"
            enterKeyHint="search"
            aria-describedby={`${id}-count`}
            onChange={(event) => search(event.target.value)}
            className="border-lv-line-strong bg-lv-surface text-lv-text hover:border-lv-link min-h-app-control rounded-app-md min-w-0 flex-1 basis-56 border px-3 text-base transition-colors"
          />
          <button
            type="submit"
            className={buttonClasses('outline', 'min-h-app-control')}
          >
            <SearchIcon />
            Search
          </button>
        </div>
      </form>

      <p
        id={`${id}-count`}
        role="status"
        className="text-lv-text-2 text-app-small m-0"
      >
        {found.length
          ? searching
            ? `${guideCount(found.length)} found`
            : guideCount(found.length)
          : `No guides match “${query.trim()}”. Try other words.`}
      </p>

      {found.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" data-help-guides>
          {found.map((guide) => (
            <li
              key={guide.slug}
              data-guide={guide.slug}
              className="bg-lv-surface border-lv-line hover:border-lv-link rounded-app-lg p-card relative flex flex-col gap-1 border transition-[border-color,box-shadow] duration-150 hover:shadow-md motion-reduce:transition-none"
            >
              <Title className="text-app-heading m-0 font-semibold">
                {/* The whole card opens the guide; the link's name stays the title. */}
                <Link
                  href={`/help/${guide.slug}`}
                  className="text-lv-text no-underline after:absolute after:inset-0 after:rounded-[inherit] after:content-['']"
                >
                  {guide.title}
                </Link>
              </Title>
              {guide.summary ? (
                <p className="text-lv-text-2 text-app-small m-0">
                  {guide.summary}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0">
          <Link
            href="/help"
            onClick={(event) => {
              event.preventDefault();
              search('');
              document.getElementById(id)?.focus();
            }}
            className="text-lv-link font-semibold underline underline-offset-4"
          >
            See all guides
          </Link>
        </p>
      )}
    </>
  );
}
