/*
 * Keeps the page a visitor made on levuche.com (home-start.ts) in this
 * browser tab while they sign in. It arrives after the `#` of
 * /new?…&made=1, and Buildbase's hosted page may bring them back without it,
 * so it is moved here as the screen opens, and out of the address bar.
 */
import { HOME_START_MAX } from './home-start.ts';

const KEY = 'lv-home-page';

/** How long it is good for: finding an email code can take a while. */
export const KEEP_FOR_MS = 24 * 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

interface Kept {
  made: string;
  at: number;
  /** It has been made into a page. */
  sent?: boolean;
}

/** The page in an address's `#made=…`, still encoded, or null. */
export function madeInHash(hash: string): string | null {
  const made = new URLSearchParams(hash.replace(/^#/, '')).get('made');
  return made && made.length <= HOME_START_MAX && /^[\w-]+$/.test(made)
    ? made
    : null;
}

function read(store: Store, now: number): Kept | null {
  try {
    const kept = JSON.parse(store.getItem(KEY) ?? 'null') as Kept | null;
    if (typeof kept?.made !== 'string' || typeof kept.at !== 'number')
      return null;
    return now - kept.at <= KEEP_FOR_MS ? kept : null;
  } catch {
    return null;
  }
}

/**
 * Keeps the page in `hash`, if there is one. Whether it is kept, so the
 * address may lose it. The same page again stays marked as sent.
 */
export function keepMade(hash: string, store: Store, now = Date.now()) {
  const made = madeInHash(hash);
  if (!made) return false;
  const sent = read(store, now)?.made === made && read(store, now)?.sent;
  try {
    store.setItem(KEY, JSON.stringify({ made, at: now, sent }));
    return true;
  } catch {
    // Private windows can refuse storage: the address keeps it instead.
    return false;
  }
}

/** The kept page, and whether it was already made into one. */
export function keptMade(
  store: Store,
  now = Date.now()
): { made: string; sent: boolean } | null {
  const kept = read(store, now);
  return kept && { made: kept.made, sent: kept.sent === true };
}

/**
 * Marks the kept page as made, or not after all: coming back to the same
 * one (Back, or a second press) then opens it in place of making another.
 */
export function markMade(store: Store, sent: boolean) {
  const kept = read(store, Date.now());
  if (!kept) return;
  try {
    store.setItem(KEY, JSON.stringify({ ...kept, sent }));
  } catch {
    // As above.
  }
}
