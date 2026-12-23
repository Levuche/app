// Page states on a live page (C14): sections that show or hide once a
// visitor has done something, as a thank-you after a form, remembered for
// that visitor. ui says what a state is and which sections it shows
// (src/system/page-state.ts in @levuche/ui); this is the server's part. A
// live levuche.page runs no script, so a link to `?state=name` (or
// `?state=-name`, the way back) comes to the sites Worker, which keeps the
// visitor's states in one cookie on the site's own address and sends them
// on to the page without the `state` part. A form section with `setsState`
// adds its state the same way once its answers are in.
//
// The cookie is the visitor's own choice, kept only to draw the page they
// asked for: names of states, never anything about them. HttpOnly (no
// script reads it), SameSite=Lax, and only on the site's own address.
import {
  blockShows,
  changedStates,
  cleanShowWhen,
  pageStates,
  readStateCookie,
  STATE_COOKIE,
  STATE_COOKIE_DAYS,
  STATE_QUERY,
  stateChange,
  stateCookieValue,
  stateName,
} from '@levuche/ui';

type Blocks = readonly { props?: unknown }[];

/** Every state a site's pages use: the only ones its cookie keeps. */
export function siteStates(pages: readonly { blocks: Blocks }[]): string[] {
  return [...new Set(pages.flatMap((page) => pageStates(page.blocks)))];
}

/** A visitor's states, from a request's Cookie header. */
export function visitorStates(cookie: string | null | undefined): string[] {
  return readStateCookie(cookie);
}

/**
 * The visitor's states once a link's `state` part is followed, keeping only
 * states the site uses (so a made-up address can't fill the cookie), or
 * null when the address has no `state` part or nothing changes.
 */
export function followStateLink(
  url: URL,
  current: readonly string[],
  used: readonly string[]
): string[] | null {
  const change = stateChange(url);
  if (!change) return null;
  const known = (name: string) => used.includes(name);
  const next = changedStates(current.filter(known), {
    on: change.on.filter(known),
    off: change.off,
  });
  // Nothing to keep or clear: no cookie is sent.
  return next.join('.') === current.join('.') ? null : next;
}

/** The address without its `state` part, where the visitor goes on to. */
export function withoutStateLink(url: URL): string {
  const next = new URL(url);
  next.searchParams.delete(STATE_QUERY);
  return next.href;
}

/**
 * A form section's state, turned on once its answers are in (`setsState`),
 * or undefined when it sets none.
 */
export function formState(props: Record<string, unknown>) {
  return stateName(props.setsState) || undefined;
}

/**
 * The Set-Cookie header that keeps these states for the site at `base`
 * (its own address: a subdomain of levuche.page, or a path on the dev
 * host), or clears the cookie when there are none. Kept 180 days, or for
 * `seconds` when given: a preview link's states end with the link.
 */
export function stateCookie(
  states: readonly string[],
  base: string,
  seconds = STATE_COOKIE_DAYS * 24 * 60 * 60
): string {
  const at = new URL(base);
  const value = stateCookieValue(states);
  return [
    `${STATE_COOKIE}=${value}`,
    `Path=${at.pathname.replace(/\/+$/, '') || '/'}`,
    value ? `Max-Age=${seconds}` : 'Max-Age=0',
    ...(at.protocol === 'https:' ? ['Secure'] : []),
    'HttpOnly',
    'SameSite=Lax',
  ].join('; ');
}

/** The visitor's states with a form's turned on. */
export function withFormState(
  current: readonly string[],
  state: string
): string[] {
  return changedStates(current, { on: [state], off: [] });
}

/**
 * A line under a section's name in the editor, which shows every section:
 * when this one shows on the live page, or the state it turns on.
 */
export function stateNote(block: { type: string; props: unknown }) {
  const props =
    block.props && typeof block.props === 'object'
      ? (block.props as Record<string, unknown>)
      : {};
  const when = cleanShowWhen(props.showWhen);
  if (when)
    return when.show === 'after'
      ? `Shows only once “${when.state}” is on`
      : `Shows only until “${when.state}” is on`;
  const sets = block.type === 'form-section' ? formState(props) : undefined;
  return sets ? `Turns on “${sets}” once sent` : null;
}

/**
 * One way the editor's preview can show a page that uses states: every
 * section (`states` null, as the editor always did), or the page as a
 * visitor with these states on sees it.
 */
export interface StateView {
  value: string;
  label: string;
  states: readonly string[] | null;
}

/**
 * The ways the editor's preview can show this page: every section, a new
 * visitor, then each state a section waits for, and every state on when
 * there are two or more. None when no section shows or hides by a state,
 * since every view would look the same.
 */
export function stateViews(
  blocks: readonly { props?: unknown }[]
): StateView[] {
  const shown = [
    ...new Set(
      blocks.flatMap((block) => {
        const props =
          block.props && typeof block.props === 'object'
            ? (block.props as Record<string, unknown>)
            : {};
        const when = cleanShowWhen(props.showWhen);
        return when ? [when.state] : [];
      })
    ),
  ];
  if (shown.length === 0) return [];
  return [
    { value: 'all', label: 'Every section', states: null },
    { value: 'new', label: 'A new visitor', states: [] },
    ...shown.map((state) => ({
      value: `on:${state}`,
      label: `Once “${state}” is on`,
      states: [state],
    })),
    ...(shown.length > 1
      ? [{ value: 'every', label: 'Every state on', states: shown }]
      : []),
  ];
}

/** Whether a section shows in this view of the editor's preview. */
export function showsInView(
  props: unknown,
  view: Pick<StateView, 'states'> | null | undefined
): boolean {
  if (!view?.states) return true;
  const record =
    props && typeof props === 'object'
      ? (props as Record<string, unknown>)
      : {};
  return blockShows(record.showWhen, view.states);
}
