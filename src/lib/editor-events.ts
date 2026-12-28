/**
 * The editor's named events (#166): the steps between signing up and
 * having a live page, sent with the Buildbase SDK's `track()` so they reach
 * Google Analytics (and mark Microsoft Clarity recordings) as the creator's
 * cookie choice allows. Props never hold page text, links, names or emails:
 * only kinds, counts and sizes. The list and what each means are in
 * docs/FUNNEL.md.
 */

export type EditorEvent =
  | 'site_created'
  | 'lead'
  | 'guest_started'
  | 'checkout_email_added'
  | 'guest_move_started'
  | 'handle_claimed'
  | 'block_added'
  | 'block_removed'
  | 'picture_uploaded'
  | 'published'
  | 'rolled_back'
  | 'went_offline'
  | 'preview_link_shared'
  | 'short_link_created';

export type EventProps = Record<string, string | number | boolean>;

export interface TrackedEvent {
  name: EditorEvent;
  props?: EventProps;
}

/**
 * A page was just made. `lead` is the standard event Buildbase passes on to
 * the ad tags (Meta calls it Lead), so an ad can aim at people who start a
 * page; `site_created` is our own step and goes to analytics only.
 */
export const PAGE_STARTED: readonly TrackedEvent[] = [
  { name: 'site_created' },
  { name: 'lead', props: { source: 'page_started' } },
];

/**
 * The event an action's outcome stands for, from the `?done=` it came back
 * with (publish/actions.ts), or null for one that isn't a step.
 */
export function outcomeEvent(done: string | undefined): TrackedEvent | null {
  if (!done) return null;
  // A publish that left out a picture it couldn't copy is still one.
  const published = /^published-(?:left-out-)?(\d+)$/.exec(done);
  if (published)
    return { name: 'published', props: { first: published[1] === '1' } };
  if (/^live-\d+$/.test(done)) return { name: 'rolled_back' };
  if (done === 'preview-on') return { name: 'preview_link_shared' };
  return null;
}

/** A picture's size as a coarse bucket, never its exact bytes. */
export function sizeBucket(bytes: number): string {
  const kb = bytes / 1024;
  if (!(kb >= 0)) return 'unknown';
  if (kb < 100) return 'under_100kb';
  if (kb < 500) return '100_500kb';
  if (kb < 2048) return '500kb_2mb';
  return 'over_2mb';
}
