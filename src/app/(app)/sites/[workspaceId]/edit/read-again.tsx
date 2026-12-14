'use client';

import { buttonClasses } from '@/lib/button';

/** How the last "Read the page again" on a link card went (#5). */
export interface Rereading {
  state: 'busy' | 'updated' | 'same' | 'failed';
  /** Why the page couldn't be read, from the server. */
  message?: string;
}

/** What the button and its line say. */
export interface ReadAgainWords {
  button: string;
  before: string;
  busy: string;
  updated: string;
  same: string;
  failed: string;
  kept: string;
}

/** A link card's (#5). */
export const READ_PAGE_AGAIN: ReadAgainWords = {
  button: 'Read the page again',
  before:
    'Brings in the title, line, picture and icon the page has now, in place of these.',
  busy: 'Reading the page…',
  updated: 'Updated from the page as it is now.',
  same: 'Already up to date with the page.',
  failed: 'That link’s page couldn’t be read.',
  kept: 'The card stays as it was.',
};

/** A GitHub profile's (#12). */
export const READ_PROFILE_AGAIN: ReadAgainWords = {
  button: 'Read the profile again',
  before:
    'Brings in the name, picture, bio, followers, repos and stars the profile has on GitHub now.',
  busy: 'Reading the profile from GitHub…',
  updated: 'Updated from GitHub as it is now.',
  same: 'Already up to date with GitHub.',
  failed: 'GitHub didn’t answer with that profile.',
  kept: 'The section stays as it was.',
};

/**
 * "Read the page again" in a link card's settings (#5): what the page says
 * now replaces the card's title, line, picture and icon. A GitHub profile
 * (#12) reads its profile from GitHub the same way. `state` is how the
 * last read of this section went, if there was one.
 */
export function ReadAgain({
  href,
  state,
  onRead,
  words = READ_PAGE_AGAIN,
}: {
  href: string;
  state: Rereading | null;
  onRead: () => void;
  words?: ReadAgainWords;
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
        {words.button}
      </button>
      <p role="status" className="text-lv-text-2 text-app-small m-0">
        {!state
          ? words.before
          : state.state === 'busy'
            ? words.busy
            : state.state === 'updated'
              ? words.updated
              : state.state === 'same'
                ? words.same
                : `${state.message ?? words.failed} ${words.kept}`}
      </p>
    </div>
  );
}
