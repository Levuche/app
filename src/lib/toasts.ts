/*
 * The rules behind the app's toasts (app#841), kept apart from React so
 * they have tests. A toast says what just happened, briefly, at the
 * bottom right of a larger screen and just above the tab bar on a phone.
 *
 * - A success or a note goes by itself after 4 seconds, and waits while
 *   the pointer or keyboard is on it, so nobody loses it mid-read.
 * - An error stays until it's closed, because it usually needs doing
 *   something about. It can offer Retry; a success can offer Undo.
 * - A busy toast ("Publishing…") stays until the work ends and the app
 *   replaces it with the result, or dismisses it.
 * - Three at most show at once, newest last; the same words again replace
 *   the older toast instead of stacking.
 */
export type ToastTone = 'ok' | 'err' | 'info' | 'busy';

export type ToastAction = { label: string; run: () => void };

export type Toast = {
  id: number;
  tone: ToastTone;
  text: string;
  /** A second, quieter line: why, or what happens next. */
  detail?: string;
  action?: ToastAction;
};

export const TOAST_LIFE = 4000;
export const TOAST_MAX = 3;

/** How long a toast stays by itself, or null when it waits to be closed. */
export function toastLife(tone: ToastTone): number | null {
  return tone === 'err' || tone === 'busy' ? null : TOAST_LIFE;
}

/** The list with `toast` added: same words replace, oldest go first. */
export function addToast(list: Toast[], toast: Toast, max = TOAST_MAX) {
  const rest = list.filter(
    (one) => !(one.text === toast.text && one.tone === toast.tone)
  );
  return [...rest, toast].slice(-max);
}

export function dropToast(list: Toast[], id: number) {
  return list.filter((one) => one.id !== id);
}
