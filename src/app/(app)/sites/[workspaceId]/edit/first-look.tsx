import Link from 'next/link';
import { buttonClasses } from '@/lib/button';

/**
 * The first run's second step (#18), above the Design tab a new page opens
 * on (`?start=1`): make it look like yours, with a way on to the sections.
 * Nothing has to be picked; the starting look stands until they change it.
 */
export function FirstLook({
  workspaceId,
  onNext,
}: {
  workspaceId: string;
  onNext: () => void;
}) {
  return (
    <section
      aria-labelledby="first-look"
      data-first-look
      className="bg-lv-surface-2 rounded-app-lg flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3"
    >
      <div className="flex max-w-xl flex-col gap-1">
        <p data-first-run-step className="text-lv-text-2 text-app-small m-0">
          Step 2 of 2
        </p>
        <h2 id="first-look" className="text-app-heading m-0 font-semibold">
          Make it look like yours
        </h2>
        <p className="text-lv-text-2 m-0">
          Pick a look, colours and a background. You can change them any time
          under Design.
        </p>
      </div>
      <Link
        href={`/sites/${workspaceId}/edit`}
        className={buttonClasses('primary')}
        // In place, so a pick still saving isn't left behind. Without the
        // script it opens the editor on its sections.
        onClick={(event) => {
          event.preventDefault();
          onNext();
        }}
      >
        Next: fill in your page
      </Link>
    </section>
  );
}
