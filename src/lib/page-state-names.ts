// The two names a live page's states travel under (C14), kept apart from
// src/lib/page-states.ts so the sites Worker can tell whether a request has
// any page states at all without loading @levuche/ui. They match ui's
// STATE_QUERY and STATE_COOKIE (page-states.test.ts checks).

/** The query part of a link that turns a page state on or off. */
export const STATE_QUERY = 'state';

/** The cookie a visitor's page states are kept in, on the site's address. */
export const STATE_COOKIE = 'page_state';

/** Whether a request's Cookie header holds any page states. */
export function hasStateCookie(cookie: string | null | undefined): boolean {
  return new RegExp(`(?:^|;)\\s*${STATE_COOKIE}=[^;\\s]`).test(cookie ?? '');
}
