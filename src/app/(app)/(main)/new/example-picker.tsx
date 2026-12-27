'use client';

import { EXAMPLE_CATEGORIES, examplesIn } from '@levuche/ui';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { SelectField, TextField } from '@/components/app-ui';
import { ExampleThumb } from '@/components/example-thumb';
import { EVERY_KIND, findExamples } from '@/lib/example-search';

/** How many examples show at a time. */
const AT_A_TIME = 6;

/**
 * "Or start from an example" on a new page (#172), under the form, so a
 * blank start stays first and needs no tap. A creator searches every one of
 * levuche.com's examples or picks a kind of page from a menu, which holds
 * as many kinds as there will be (#1648), sees six, drawn small, and picks
 * one: the link reloads /new with ?example= (#171), keeping `handle`.
 * Looking changes nothing.
 */
export function ExamplePicker({ handle }: { handle?: string }) {
  const [kind, setKind] = useState<string>(EVERY_KIND);
  const [search, setSearch] = useState('');
  const [shown, setShown] = useState(AT_A_TIME);
  const examples = useMemo(
    () =>
      findExamples(
        EXAMPLE_CATEGORIES,
        (id) => examplesIn(id as (typeof EXAMPLE_CATEGORIES)[number]['id']),
        kind,
        search
      ),
    [kind, search]
  );
  const total = EXAMPLE_CATEGORIES.reduce(
    (sum, one) => sum + examplesIn(one.id).length,
    0
  );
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
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Find an example"
          type="search"
          autoComplete="off"
          placeholder="Bakery, yoga, podcast…"
          maxLength={60}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setShown(AT_A_TIME);
          }}
        />
        <SelectField
          label="Kind of page"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            setShown(AT_A_TIME);
          }}
        >
          <option value={EVERY_KIND}>{`Every kind (${total})`}</option>
          {EXAMPLE_CATEGORIES.map((option) => (
            <option key={option.id} value={option.id}>
              {`${option.title} (${examplesIn(option.id).length})`}
            </option>
          ))}
        </SelectField>
      </div>
      <p role="status" className="sr-only" data-example-count>
        {examples.length === 1 ? '1 example' : `${examples.length} examples`}
      </p>
      {examples.length ? null : (
        <p className="text-lv-text-2 m-0" data-no-example>
          No example has all of these words. Try fewer, or every kind.
        </p>
      )}
      <ul
        data-example-list
        className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3"
      >
        {examples.slice(0, shown).map((example) => (
          <li
            key={`${example.category}/${example.slug}`}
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
