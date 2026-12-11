'use client';

import { buttonClasses } from '@/lib/button';

/** How the last "Read the page again" on a link card went (#5). */
export interface Rereading {
  state: 'busy' | 'updated' | 'same' | 'failed';
  /** Why the page couldn't be read, from the server. */
  message?: string;
}

/**
 * "Read the page again" in a link card's settings (#5): what the page says
 * now replaces the card's title, line, picture and icon. `state` is how
 * the last read of this card went, if there was one.
 */
export function ReadAgain({
  href,
  state,
  onRead,
}: {
  href: string;
  state: Rereading | null;
  onRead: () => void;
}) {
  const busy = state?.state === 'busy';
  return (
    <div className="flex flex-col items-start gap-1" data-read-again>
      <button
        type="button"
        className={buttonClasses('outline')}
        aria-busy={busy}
        disabled={!href.trim() || busy}
        onClick={onRead}
      >
        Read the page again
      </button>
      <p role="status" className="text-lv-text-2 text-app-small m-0">
        {!state
          ? 'Brings in the title, line, picture and icon the page has now, in place of these.'
          : state.state === 'busy'
            ? 'Reading the page…'
            : state.state === 'updated'
              ? 'Updated from the page as it is now.'
              : state.state === 'same'
                ? 'Already up to date with the page.'
                : `${state.message ?? 'That link’s page couldn’t be read.'} The card stays as it was.`}
      </p>
    </div>
  );
}
