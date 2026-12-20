'use client';

import { useSyncExternalStore } from 'react';

const STYLES = {
  /** "7 Dec 2026, 18:57" */
  dateTime: { dateStyle: 'medium', timeStyle: 'short' },
  /** "7 Dec 2026" */
  date: { dateStyle: 'medium' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

/** The words for a moment, in a time zone; UTC ones say so. */
export function timeWords(
  iso: string,
  style: keyof typeof STYLES,
  timeZone?: string
): string {
  const words = new Date(iso).toLocaleString('en-GB', {
    ...STYLES[style],
    ...(timeZone ? { timeZone } : {}),
  });
  return timeZone === 'UTC' && style === 'dateTime' ? `${words} UTC` : words;
}

/** A browser's time zone doesn't change while a page is open. */
const noChanges = () => () => {};

/**
 * The words for a moment in the creator's own time zone, for a label that
 * can't hold a `<time>` (an `aria-label`, #703). As `LocalTime`: UTC,
 * marked so, on the server's drawing, then the browser's own zone.
 */
export function useLocalTimeWords(
  iso: string,
  style: keyof typeof STYLES = 'dateTime'
) {
  return useSyncExternalStore(
    noChanges,
    () => timeWords(iso, style),
    () => timeWords(iso, style, 'UTC')
  );
}

/**
 * A moment in the creator's own time zone (#520). The server doesn't know
 * it, so the first drawing (and a browser without script) says the time in
 * UTC, marked "UTC"; the browser then swaps in its own zone's time.
 */
export function LocalTime({
  iso,
  style = 'dateTime',
}: {
  iso: string;
  style?: keyof typeof STYLES;
}) {
  const words = useLocalTimeWords(iso, style);
  return (
    <time dateTime={iso} data-local-time>
      {words}
    </time>
  );
}
