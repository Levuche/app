'use client';

import { mixedExamples, type Example } from '@levuche/ui';
import Link from 'next/link';
import { useRef, useState, useTransition } from 'react';
import { ExampleThumb } from '@/components/example-thumb';
import { Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { blockName } from '@/lib/example-start';
import { examplesOrigin } from '@/lib/site';
import { addExampleSections } from './actions';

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

type Done = { added: number } | { error: string } | null;

/**
 * "Ideas for your page" on the overview (#172): three of levuche.com's
 * example pages, drawn small. Each opens a sheet with a bigger look, a link
 * to every example, and "Use this layout", which asks first, then adds the
 * example's sections, empty, to the end of the draft. Nothing is replaced
 * and nothing goes live until the creator publishes.
 */
export function ExampleIdeas({ workspaceId }: { workspaceId: string }) {
  const ideas = ideasFor(workspaceId);
  const sheet = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<Example | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<Done>(null);
  const [pending, start] = useTransition();

  const show = (example: Example) => {
    setOpen(example);
    setConfirming(false);
    setDone(null);
    sheet.current?.showModal();
  };

  return (
    <section
      aria-labelledby="example-ideas"
      data-example-ideas
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
    >
      <h2 id="example-ideas" className="text-lead m-0 font-semibold">
        Ideas for your page
      </h2>
      <p className="text-lv-text-2 m-0">
        Pages other creators could make. Look at one, or add its sections to
        yours.
      </p>
      <ul className="m-0 flex list-none flex-wrap gap-4 p-0">
        {ideas.map((example) => (
          <li
            key={`${example.category}/${example.slug}`}
            className="group relative flex flex-col items-center gap-2"
          >
            <ExampleThumb example={example} width={120} height={200} />
            {/* The drawn page has buttons of its own, so it sits beside the
                button, and the button covers the whole card. */}
            <button
              type="button"
              aria-haspopup="dialog"
              className="text-lv-text group-hover:text-lv-link text-small cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold after:absolute after:inset-0"
              onClick={() => show(example)}
            >
              {example.name}
            </button>
          </li>
        ))}
      </ul>
      <a
        href={`${examplesOrigin}/examples`}
        className="text-lv-link self-start font-semibold underline-offset-4 hover:underline"
      >
        See all examples
      </a>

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
            <p className="text-lv-text-2 text-small m-0">
              {open.blocks.map((block) => blockName(block.type)).join(', ')}.
            </p>
            {done && 'added' in done ? (
              <div role="status" className="flex flex-col gap-3">
                <p className="m-0 font-semibold">
                  Added {done.added} sections to the end of your page.
                </p>
                <p className="text-lv-text-2 m-0">
                  Fill them in on the Page tab. Visitors see nothing new until
                  you publish.
                </p>
                <Link
                  href={`/sites/${workspaceId}/edit`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  Open the Page tab
                </Link>
              </div>
            ) : confirming ? (
              <div className="flex flex-col gap-3">
                <p className="m-0">
                  Add these sections, empty, to the end of your page? Your own
                  sections stay as they are, and nothing goes live until you
                  publish.
                </p>
                {done && 'error' in done ? (
                  <p role="alert" className="text-lv-danger m-0 font-semibold">
                    {done.error}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    aria-busy={pending}
                    disabled={pending}
                    className={buttonClasses('primary')}
                    onClick={() =>
                      start(async () => {
                        setDone(
                          await addExampleSections(
                            workspaceId,
                            `${open.category}/${open.slug}`
                          )
                        );
                      })
                    }
                  >
                    {pending ? 'Adding…' : 'Add the sections'}
                  </button>
                  <button
                    type="button"
                    className={buttonClasses('outline')}
                    onClick={() => setConfirming(false)}
                  >
                    Not now
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={buttonClasses('primary')}
                  onClick={() => setConfirming(true)}
                >
                  Use this layout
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
