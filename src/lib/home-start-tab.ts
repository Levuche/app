// The browser's side of home-start-keep.ts: this tab's storage and address.
import { keepMade, keptMade, madeInHash, markMade } from './home-start-keep.ts';

function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Moves the page in the address into this tab's storage. */
export function keepMadePage() {
  const store = tabStorage();
  const { hash, pathname, search } = window.location;
  if (store && keepMade(hash, store))
    window.history.replaceState(window.history.state, '', pathname + search);
}

/** The page to make, from the address or kept while they signed in. */
export function madePage(): { made: string; sent: boolean } | null {
  keepMadePage();
  const store = tabStorage();
  const made = madeInHash(window.location.hash);
  return (store && keptMade(store)) ?? (made ? { made, sent: false } : null);
}

/** Marks it made, or not after all. */
export function markMadePage(sent: boolean) {
  const store = tabStorage();
  if (store) markMade(store, sent);
}
