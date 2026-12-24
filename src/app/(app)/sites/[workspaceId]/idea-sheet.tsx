'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ExampleThumb } from '@/components/example-thumb';
import { buttonClasses } from '@/lib/button';
import { blockName, exampleFrom, type ExampleApply } from '@/lib/example-start';
import { examplesOrigin } from '@/lib/site';
import { applyExample, type ApplyExampleResult } from './actions';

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

/**
 * What an idea's sheet holds (#172): a bigger look, a link to the example,
 * and "Use this example", which asks how (#581). Loaded when the first idea
 * is opened (idea-cards.tsx): it brings the example and every section's
 * drawing with it. A new one for each opening, so each starts at the look.
 */
export function IdeaSheet({
  workspaceId,
  sections,
  example: ref,
}: {
  workspaceId: string;
  /** How many sections the home page holds now. */
  sections: number;
  /** Which example: "category/slug". */
  example: string;
}) {
  const [asking, setAsking] = useState(false);
  const [how, setHow] = useState<ExampleApply>('replace');
  const [done, setDone] = useState<ApplyExampleResult | null>(null);
  const [pending, start] = useTransition();
  const way = WAYS.find((one) => one.how === how) ?? WAYS[0];
  const example = exampleFrom(ref);
  if (!example) return null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-center">
        <ExampleThumb example={example} width={220} height={380} />
      </div>
      <p className="text-lv-text-2 text-app-small m-0">
        {example.blocks.map((block) => blockName(block.type)).join(', ')}.
      </p>
      {done && 'how' in done ? (
        <div role="status" className="flex flex-col gap-3">
          <p className="m-0 font-semibold">{doneWords(done)}</p>
          <p className="text-lv-text-2 m-0">
            {done.how === 'look'
              ? 'Change it any time in the editor, under Design.'
              : 'Its words, links and pictures are made up: change them to your own on the Page tab.'}{' '}
            Visitors see nothing new until you publish.
          </p>
          <Link
            href={`/sites/${workspaceId}/edit${done.how === 'look' ? '?tab=design' : ''}`}
            className={buttonClasses('primary', 'self-start')}
          >
            {done.how === 'look' ? 'Open Design' : 'Open the Page tab'}
          </Link>
        </div>
      ) : asking ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => {
              setDone(await applyExample(workspaceId, ref, how));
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
                    {one.detail(sections, example.blocks.length)}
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
            href={`${examplesOrigin}/examples/${example.category}/${example.slug}`}
            className={buttonClasses('outline')}
          >
            See the example
          </a>
        </div>
      )}
    </div>
  );
}
