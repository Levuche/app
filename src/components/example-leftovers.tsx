import Link from 'next/link';
import { leftoverWords, type ExampleLeftover } from '@/lib/example-leftovers';

/** The most sections the note lists before it counts the rest. */
export const LEFTOVERS_SHOWN = 6;

/**
 * A note on the Publish screen (#583) naming the sections that still show
 * an example's made-up words, sample links or sample pictures
 * (exampleLeftovers in src/lib/example-leftovers.ts), each with a link to
 * the section in the editor. It never stops a publish.
 */
export function ExampleLeftovers({
  sections,
  workspaceId,
}: {
  sections: readonly ExampleLeftover[];
  workspaceId: string;
}) {
  if (sections.length === 0) return null;
  const more = sections.length - LEFTOVERS_SHOWN;
  return (
    <div
      role="note"
      data-example-leftovers
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg p-card flex flex-col gap-2"
    >
      <p className="m-0">
        {sections.length === 1
          ? 'One section still shows the example’s content.'
          : `${sections.length} sections still show the example’s content.`}{' '}
        Visitors would see it as yours. Change it before you publish, or publish
        anyway if you mean to keep it.
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {sections.slice(0, LEFTOVERS_SHOWN).map((section) => (
          <li
            key={section.blockId}
            data-example-leftover={section.what.join(' ')}
            className="flex flex-wrap items-baseline gap-x-2"
          >
            <span className="min-w-0">
              <span className="font-medium">{section.label}</span>:{' '}
              {leftoverWords(section.what)}
            </span>
            <Link
              href={`/sites/${workspaceId}/edit?block=${section.blockId}`}
              className="font-semibold underline underline-offset-4"
            >
              Change {section.label.toLowerCase()}
            </Link>
          </li>
        ))}
      </ul>
      {more > 0 ? (
        <p className="m-0" data-example-leftovers-more>
          And {more} more {more === 1 ? 'section' : 'sections'}.
        </p>
      ) : null}
    </div>
  );
}
