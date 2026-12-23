// Who is signed in, as the browser asks the app (/api/auth/session), for
// Buildbase's provider (`getSession` in src/components/buildbase-provider.tsx).
//
// A failed ask is not "signed out". When a page is left while it's still
// loading (a second link pressed, a new address typed), the browser cuts
// its requests off, and this one fails. Buildbase's provider takes a
// failure for "no session" and keeps the page's address as the place to
// come back to after signing in; the next page of the app that loads then
// finds a session and goes there. So a person who left a page half loaded
// was sent back to it from the page they chose (seen 23 Dec 2026, in the
// Preview screen's phone test). So a failure is asked again after a pause:
// a page that is going away never reaches the second ask, and never says
// "signed out"; a page that stays and still can't ask gives up as before.

/** The pauses before the second and third ask, in milliseconds. */
export const SESSION_RETRY_MS = [400, 800] as const;

export interface ReadSessionOptions {
  /** Asks the app; the browser's fetch by default. */
  ask?: (path: string) => Promise<{ json(): Promise<unknown> }>;
  /** Waits that long; a timer by default, which a page going away never ends. */
  wait?: (ms: number) => Promise<void>;
}

/**
 * The signed-in session's id, or null when nobody is signed in. Throws only
 * when the app couldn't be asked three times in a row.
 */
export async function readSession({
  ask = (path) => fetch(path),
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
}: ReadSessionOptions = {}): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      const answer = (await (await ask('/api/auth/session')).json()) as {
        sessionId?: unknown;
      } | null;
      return typeof answer?.sessionId === 'string' && answer.sessionId
        ? answer.sessionId
        : null;
    } catch (error) {
      const pause = SESSION_RETRY_MS[attempt];
      if (pause === undefined) throw error;
      await wait(pause);
    }
  }
}
