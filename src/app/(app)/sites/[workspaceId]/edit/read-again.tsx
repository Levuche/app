'use client';

import { buttonClasses } from '@/lib/button';
import {
  isLiveType,
  LIVE_SECTIONS,
  liveLink,
  type LiveType,
} from '@/lib/live-sections';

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

/** What each live section's button brings in (#253). */
const LIVE_BEFORE: Readonly<Record<LiveType, string>> = {
  'latest-videos':
    'Reads your channel now. Once published, your page brings in new videos by itself every few hours.',
  'latest-posts':
    'Reads your blog now. Once published, your page brings in new posts by itself every few hours.',
  'podcast-episodes':
    'Reads your podcast now. Once published, your page brings in new episodes by itself every few hours.',
  'repo-card':
    'Reads it now. Once published, your page keeps its stars and forks up to date by itself.',
  'repo-list':
    'Reads them now. Once published, your page keeps them up to date by itself.',
  'package-stats':
    'Reads it now. Once published, your page keeps its version and downloads up to date by itself.',
  'contribution-graph':
    'Reads them now. Once published, your page keeps your days and streaks up to date by itself.',
  'live-status':
    'Asks Twitch now. Once published, your page checks by itself about every 15 minutes.',
};

/**
 * What a section the app reads (blocks.ts READ_BLOCKS) says about reading
 * it, the link it's read from and whose site that is; null for any other section.
 */
export function readWords(
  type: string,
  props: Record<string, unknown>
): { href: string; site: string; words: ReadAgainWords } | null {
  if (type === 'github-profile')
    return {
      href: String(props.profile ?? ''),
      site: 'GitHub',
      words: READ_PROFILE_AGAIN,
    };
  if (!isLiveType(type)) return null;
  return {
    href: liveLink(type, props),
    site: LIVE_SECTIONS[type].site,
    words: {
      button: LIVE_SECTIONS[type].button,
      before: LIVE_BEFORE[type],
      busy: 'Reading…',
      updated: 'Up to date as of now.',
      same: 'Already up to date.',
      failed: 'That link couldn’t be read.',
      kept: 'The section stays as it was.',
    },
  };
}

/**
 * "Read the page again" in a link card's settings (#5): what the page says
 * now replaces the card's title, line, picture and icon. A GitHub profile
 * (#12) and the live sections (#253) are read from their own sites the
 * same way. `state` is how the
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
