// Where a visitor goes back to once they're signed in. Buildbase brings
// everyone back to the app's front address, and its SDK then goes on to the
// address signing in started from. The sign-in screen loads the page again
// at the same moment (sign-in.tsx), and that reload won: a visitor who
// pressed "Make a page like this" on an example landed on an empty Make a
// page form, with the example gone (22 Dec 2026). So the screen keeps the
// address itself, in this tab only, and goes there in place of reloading.

const KEY = 'lv-sign-in-return';

/** How long a kept address is good for: an email code can take a while. */
export const RETURN_FOR_MS = 60 * 60 * 1000;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Whether `path` is a path on this app, never an address elsewhere. */
function isOwnPath(path: unknown): path is string {
  if (typeof path !== 'string' || !/^\/(?![/\\])/.test(path)) return false;
  try {
    const base = 'https://app.invalid';
    return new URL(path, base).origin === base;
  } catch {
    return false;
  }
}

/** Keeps `path` as signing in starts. Without storage nothing is kept. */
export function keepReturn(path: string, store: Store, now = Date.now()) {
  if (!isOwnPath(path)) return;
  try {
    store.setItem(KEY, JSON.stringify({ path, at: now }));
  } catch {
    // Private windows can refuse storage: signing in still works, and
    // Buildbase's own return address may still bring them back.
  }
}

/**
 * The kept address, once: read and forgotten, so a later sign-in in this
 * tab never goes to an old one. Null when there is none, or it is too old.
 */
export function takeReturn(store: Store, now = Date.now()): string | null {
  try {
    const raw = store.getItem(KEY);
    store.removeItem(KEY);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { path?: unknown; at?: unknown } | null;
    if (!kept || typeof kept.at !== 'number') return null;
    if (now - kept.at > RETURN_FOR_MS) return null;
    return isOwnPath(kept.path) ? kept.path : null;
  } catch {
    return null;
  }
}
