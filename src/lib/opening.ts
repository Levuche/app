/*
 * Whether a screen is being opened: a link was pressed and what it opens
 * isn't there yet. Each pending link (components/link-pending.tsx) says so
 * here, and the shell (components/screen-area.tsx) shows its loading screen.
 */

let waiting = 0;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

/** Says a link is waiting for its screen. Call what it gives back once it isn't. */
export function startOpening() {
  waiting += 1;
  tell();
  let over = false;
  return () => {
    if (over) return;
    over = true;
    waiting -= 1;
    tell();
  };
}

export const isOpening = () => waiting > 0;

/** Calls `listener` at each change, until what it gives back is called. */
export function onOpening(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
