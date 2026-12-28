// Clocks on a live page, which runs no script: Countdown and Local time. The
// page is drawn at a moment (`drawnAt`) and kept for its next visitors, and
// the style sheet moves the numbers on from there (ui's ticking-number.tsx)
// by how old the page is, which each answer says in `--page-age`. What a
// style sheet can't change (the date, "Open now", a countdown that's over)
// is right until `until`; then the page is drawn again.
import type { PageSnapshot } from '../../src/lib/db.ts';

/** The sections that show a clock. */
const CLOCKS: ReadonlySet<string> = new Set(['countdown', 'local-time']);

const QUARTER = 15 * 60_000;

export interface PageClock {
  /** When the page was drawn, in ms. */
  drawnAt: number;
  /** When it has to be drawn again. */
  until: number;
}

/**
 * The clock of a page drawn at `now`, or null when it shows none. It holds
 * until the next quarter of an hour, since every time zone's midnight and
 * change of clocks falls on one, as opening hours mostly do, or until a
 * countdown ends before that.
 */
export function pageClock(
  blocks: PageSnapshot['blocks'],
  now: number
): PageClock | null {
  const clocks = blocks.filter((block) => CLOCKS.has(block.type));
  if (!clocks.length) return null;
  const ends = clocks
    .filter((block) => block.type === 'countdown')
    .map((block) => Date.parse(String(block.props.to ?? '')))
    .filter((end) => end > now);
  return {
    drawnAt: now,
    until: Math.min((Math.floor(now / QUARTER) + 1) * QUARTER, ...ends),
  };
}

/** What a kept copy says of its clock, beside its own headers. */
export const clockHeaders = (
  clock: PageClock | null
): Record<string, string> =>
  clock
    ? {
        'X-Levuche-Drawn': String(clock.drawnAt),
        'X-Levuche-Until': String(clock.until),
      }
    : {};

/** The clock a kept copy was drawn with, or null. */
export function keptClock(copy: Response): PageClock | null {
  const drawnAt = Number(copy.headers.get('X-Levuche-Drawn'));
  const until = Number(copy.headers.get('X-Levuche-Until'));
  return drawnAt > 0 && until > 0 ? { drawnAt, until } : null;
}

/** What a page with a clock says before it's sent. */
export const AGE_ZERO = '--page-age:0';

/** The page as sent now: how old it is, in seconds. */
export function withPageAge(
  html: string,
  clock: PageClock | null,
  now: number
): string {
  if (!clock) return html;
  const age = Math.max(0, now - clock.drawnAt) / 1000;
  // Only the page's own, on <html>: the first one.
  return html.replace(AGE_ZERO, `--page-age:${age.toFixed(1)}`);
}
