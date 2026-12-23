'use client';

import { useRef, useState } from 'react';
import { onDemand } from '@/components/on-demand';
import { Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { examplesOrigin } from '@/lib/site';

const IdeaSheet = onDemand(
  () => import('./idea-sheet').then((module) => module.IdeaSheet),
  () => (
    <p
      role="status"
      className="text-lv-text-2 text-app-small m-0 grid min-h-96 place-items-center"
    >
      Loading the example…
    </p>
  )
);

/** One idea, as its card shows it, and which example it is. */
export type Idea = {
  category: string;
  slug: string;
  name: string;
  tagline: string;
};

/**
 * The ideas' cards and their sheet's frame. An overview visit rarely opens
 * one, so what the sheet holds, with every section's drawing, is loaded
 * when the first is pressed.
 */
export function IdeaCards({
  workspaceId,
  sections,
  ideas,
}: {
  workspaceId: string;
  sections: number;
  ideas: readonly Idea[];
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  /** The idea open now, and a new number for each opening. */
  const [open, setOpen] = useState<{ idea: Idea; times: number } | null>(null);
  const show = (idea: Idea) => {
    setOpen((was) => ({ idea, times: (was?.times ?? 0) + 1 }));
    sheet.current?.showModal();
  };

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
        {ideas.map((idea) => (
          <li key={`${idea.category}/${idea.slug}`} className="flex">
            <button
              type="button"
              aria-haspopup="dialog"
              className="border-lv-line text-lv-text rounded-app-md hover:border-lv-line-strong focus-visible:outline-lv-focus flex w-full cursor-pointer flex-col items-start gap-0.5 border bg-transparent px-3 py-2.5 text-left font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2"
              onClick={() => show(idea)}
            >
              <span className="font-medium">{idea.name}</span>
              <span className="text-lv-text-2 text-app-small">
                {idea.tagline}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet
        ref={sheet}
        id="example-idea"
        title={open ? open.idea.name : 'Example'}
        under={
          open ? (
            <p className="text-lv-text-2 m-0">{open.idea.tagline}</p>
          ) : undefined
        }
      >
        {open ? (
          <IdeaSheet
            key={open.times}
            workspaceId={workspaceId}
            sections={sections}
            example={`${open.idea.category}/${open.idea.slug}`}
          />
        ) : null}
      </Sheet>
    </section>
  );
}
