'use client';

import { EXAMPLE_CATEGORIES, examplesIn } from '@levuche/ui';
import Link from 'next/link';
import { useState } from 'react';
import { ExampleThumb } from '@/components/example-thumb';

/** How many examples show at a time. */
const AT_A_TIME = 6;

const pill =
  'text-lv-text aria-pressed:border-lv-primary aria-pressed:bg-lv-surface-2 border-lv-line hover:border-lv-link text-app-small min-h-10 shrink-0 cursor-pointer rounded-full border bg-transparent px-3.5 font-[inherit] font-semibold whitespace-nowrap transition-colors';

/**
 * "Or start from an example" on a new page (#172), under the form, so a
 * blank start stays first and needs no tap. A creator picks a kind of page,
 * sees six of levuche.com's examples for it, drawn small, and picks one:
 * the link reloads /new with ?example= (#171), keeping `handle`. Looking
 * changes nothing.
 */
export function ExamplePicker({ handle }: { handle?: string }) {
  const [category, setCategory] = useState(EXAMPLE_CATEGORIES[0].id);
  const [shown, setShown] = useState(AT_A_TIME);
  const examples = examplesIn(category);
  const hrefFor = (ref: string) => {
    const search = new URLSearchParams({ example: ref });
    if (handle) search.set('handle', handle);
    return `/new?${search}`;
  };

  return (
    <section
      aria-labelledby="start-from"
      data-example-picker
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1">
        <h2 id="start-from" className="text-app-heading m-0 font-semibold">
          Or start from an example
        </h2>
        <p className="text-lv-text-2 m-0">
          Get a copy of it, sample words and pictures included, then change them
          to your own. Or take its look only.
        </p>
      </div>
      <div
        role="group"
        aria-label="Kind of page"
        className="flex flex-wrap gap-2"
      >
        {EXAMPLE_CATEGORIES.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={category === option.id}
            className={pill}
            onClick={() => {
              setCategory(option.id);
              setShown(AT_A_TIME);
            }}
          >
            {option.title}
          </button>
        ))}
      </div>
      <ul
        data-example-list
        className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3"
      >
        {examples.slice(0, shown).map((example) => (
          <li
            key={example.slug}
            className="group relative flex flex-col items-center gap-2"
          >
            <ExampleThumb example={example} width={140} height={240} />
            {/* The drawn page has links of its own, so it sits beside the
                link, and the link covers the whole card. */}
            <Link
              href={hrefFor(`${example.category}/${example.slug}`)}
              className="text-lv-text group-hover:text-lv-link text-app-small text-center font-semibold no-underline after:absolute after:inset-0"
            >
              {example.name}
            </Link>
          </li>
        ))}
      </ul>
      {shown < examples.length ? (
        <button
          type="button"
          className="text-lv-link text-app-small min-h-10 cursor-pointer self-start border-0 bg-transparent p-0 font-[inherit] font-semibold underline-offset-4 hover:underline"
          onClick={() => setShown((count) => count + AT_A_TIME)}
        >
          Show {Math.min(AT_A_TIME, examples.length - shown)} more
        </button>
      ) : null}
    </section>
  );
}
