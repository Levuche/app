'use client';

import { mixedExamples, type Example } from '@levuche/ui';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { ExampleThumb } from '@/components/example-thumb';
import { Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { blockName, type ExampleApply } from '@/lib/example-start';
import { examplesOrigin } from '@/lib/site';
import { applyExample, type ApplyExampleResult } from './actions';

/** How many ideas the card shows. */
const SHOWN = 3;

/** A few of levuche.com's examples, the same ones for a site every time. */
function ideasFor(seed: string): Example[] {
  const all = mixedExamples(2);
  let start = 0;
  for (const letter of seed) start = (start * 31 + letter.charCodeAt(0)) % 997;
  return Array.from(
    { length: SHOWN },
    (_, step) => all[(start + step) % all.length]
  );
}

/** The ways to use an example, as the sheet asks (#581). */
const WAYS: {
  how: ExampleApply;
  label: string;
  detail: (sections: number, theirs: number) => string;
  button: string;
}[] = [
  {
    how: 'replace',
    label: 'Replace my page with this example',
    detail: (sections, theirs) =>
      `Your ${sections === 1 ? 'section' : `${sections} sections`} give${sections === 1 ? 's' : ''} way to its ${theirs}, with its sample words and pictures, in its look. Your page’s name stays.`,
    button: 'Replace my page',
  },
  {
    how: 'look',
    label: 'Use its look only',
    detail: () =>
      'Its colours, fonts, cards, corners and background. Your sections and words stay as they are.',
    button: 'Use its look',
  },
  {
    how: 'add',
    label: 'Add its sections to my page',
    detail: (_, theirs) =>
      `Its ${theirs} sections, with their sample words and pictures, after yours. Your look stays.`,
    button: 'Add its sections',
  },
];

function doneWords(done: { how: ExampleApply; added: number }): string {
  if (done.how === 'replace')
    return `Your page is now a copy of this example, with ${done.added} sections.`;
  if (done.how === 'look') return 'Your page now has this example’s look.';
  return `Added ${done.added} sections to the end of your page.`;
}

type Done = ApplyExampleResult | null;

/**
 * "Ideas for your page" on the overview (#172): three of levuche.com's
 * example pages, as small cards of their name and line. Each opens a sheet with a bigger look, a link
 * to every example, and "Use this example", which asks how (#581): replace
 * the page with it, take its look only, or add its sections. Whatever they
 * pick comes as levuche.com draws it, sample words and pictures included,
 * so the preview shows what they picked. Nothing goes live until the
 * creator publishes.
 */
export function ExampleIdeas({
  workspaceId,
  sections,
}: {
  workspaceId: string;
  /** How many sections the home page holds now. */
  sections: number;
}) {
  const ideas = ideasFor(workspaceId);
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Example | null>(null);
  const [asking, setAsking] = useState(false);
  const [how, setHow] = useState<ExampleApply>('replace');
  const [done, setDone] = useState<Done>(null);
  const [pending, start] = useTransition();

  const show = (example: Example) => {
    setOpen(example);
    setAsking(false);
    setHow('replace');
    setDone(null);
    sheet.current?.showModal();
  };
  const way = WAYS.find((one) => one.how === how) ?? WAYS[0];

  return (
    <section
      aria-labelledby="example-ideas"
      data-example-ideas
      className="font-app bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-4"
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h2 id="example-ideas" className="text-app-heading m-0 flex-1">
          Ideas for your page
        </h2>
        <a
          href={`${examplesOrigin}/examples`}
          className={buttonClasses('quiet', '-me-2')}
        >
          See all examples
        </a>
      </div>
      <p className="text-lv-text-2 text-app-small m-0">
        Pages other creators could make. Look at one, then make your page like
        it, take its look, or add its sections.
      </p>
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-3">
        {ideas.map((example) => (
          <li key={`${example.category}/${example.slug}`} className="flex">
            <button
              type="button"
              aria-haspopup="dialog"
              className="border-lv-line text-lv-text rounded-app-md hover:border-lv-line-strong focus-visible:outline-lv-focus flex w-full cursor-pointer flex-col items-start gap-0.5 border bg-transparent px-3 py-2.5 text-left font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => show(example)}
            >
              <span className="font-medium">{example.name}</span>
              <span className="text-lv-text-2 text-app-small">
                {example.tagline}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet
        ref={sheet}
        id="example-idea"
        title={open ? open.name : 'Example'}
        under={
          open ? (
            <p className="text-lv-text-2 m-0">{open.tagline}</p>
          ) : undefined
        }
      >
        {open ? (
          <div className="flex flex-col gap-4">
            <div className="flex justify-center">
              <ExampleThumb example={open} width={220} height={380} />
            </div>
            <p className="text-lv-text-2 text-app-small m-0">
              {open.blocks.map((block) => blockName(block.type)).join(', ')}.
            </p>
            {done && 'how' in done ? (
              <div role="status" className="flex flex-col gap-3">
                <p className="m-0 font-semibold">{doneWords(done)}</p>
                <p className="text-lv-text-2 m-0">
                  {done.how === 'look'
                    ? 'Change it any time on the Brand tab.'
                    : 'Its words, links and pictures are made up: change them to your own on the Page tab.'}{' '}
                  Visitors see nothing new until you publish.
                </p>
                <Link
                  href={`/sites/${workspaceId}/${done.how === 'look' ? 'brand' : 'edit'}`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  {done.how === 'look'
                    ? 'Open the Brand tab'
                    : 'Open the Page tab'}
                </Link>
              </div>
            ) : asking ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  start(async () => {
                    setDone(
                      await applyExample(
                        workspaceId,
                        `${open.category}/${open.slug}`,
                        how
                      )
                    );
                  });
                }}
              >
                <fieldset
                  data-example-ways
                  className="m-0 flex flex-col gap-2 border-0 p-0"
                >
                  <legend className="mb-2 p-0 font-semibold">
                    How do you want to use it?
                  </legend>
                  {WAYS.map((one) => (
                    <label
                      key={one.how}
                      className="border-lv-line has-checked:border-lv-primary has-checked:bg-lv-brand-soft rounded-app-md flex cursor-pointer items-start gap-3 border p-3"
                    >
                      <input
                        type="radio"
                        name="how"
                        value={one.how}
                        checked={how === one.how}
                        onChange={() => setHow(one.how)}
                        className="accent-lv-primary mt-1 size-4 shrink-0"
                      />
                      <span className="flex flex-col gap-0.5">
                        <span className="font-semibold">{one.label}</span>
                        <span className="text-lv-text-2 text-app-small">
                          {one.detail(sections, open.blocks.length)}
                        </span>
                      </span>
                    </label>
                  ))}
                </fieldset>
                <p className="text-lv-text-2 text-app-small m-0">
                  {how === 'look'
                    ? 'Nothing goes live until you publish.'
                    : 'Its words, links and pictures are made up, to show the page. Change them to your own before you publish: nothing goes live until you do.'}
                </p>
                {done && 'error' in done ? (
                  <p role="alert" className="text-lv-danger m-0 font-semibold">
                    {done.error}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="submit"
                    aria-busy={pending}
                    disabled={pending}
                    className={buttonClasses('primary')}
                  >
                    {pending ? 'Working…' : way.button}
                  </button>
                  <button
                    type="button"
                    className={buttonClasses('outline')}
                    onClick={() => setAsking(false)}
                  >
                    Not now
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={buttonClasses('primary')}
                  onClick={() => setAsking(true)}
                >
                  Use this example
                </button>
                <a
                  href={`${examplesOrigin}/examples/${open.category}/${open.slug}`}
                  className={buttonClasses('outline')}
                >
                  See the example
                </a>
              </div>
            )}
          </div>
        ) : null}
      </Sheet>
    </section>
  );
}
