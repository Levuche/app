// The server's Buildbase client and the signed-in person. Server code only.
import BuildBase, { type IUserProfile } from '@buildbase/sdk';
import { sessionCookieName } from '@levuche/kit/server';
import { cookies } from 'next/headers';
import { unauthorized } from 'next/navigation';
import { cache } from 'react';
import { buildbase, isAuthConfigured } from '@/lib/buildbase-config';
import { retryBusy } from '@/lib/busy-retry';
import { sessionMemo } from '@/lib/session-memo';

/**
 * The session cookie levuche.com sets for every levuche.com host, named by
 * @levuche/kit so the two sites can't drift apart. A development environment
 * has its own name, so dev and production never read each other's session.
 */
export const SESSION_COOKIE_NAME = sessionCookieName(buildbase.environment);

async function sessionId() {
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value || null;
}

/**
 * The signed-in creator's session id, for the few calls the SDK doesn't
 * make (src/lib/selling.ts). A credential: never logged or sent elsewhere.
 */
export const currentSessionId = sessionId;

const settings = {
  serverUrl: buildbase.serverUrl,
  orgId: buildbase.orgId,
  environment: buildbase.environment,
  getSessionId: sessionId,
};

/**
 * How long a read may take, in milliseconds, tries after a "busy" included.
 * The SDK waits 30 seconds: with Buildbase slow, a creator looked at a blank
 * screen for all of it. Now the read fails as an unreachable Buildbase does,
 * and the screen's error page says so, with Try again.
 */
const READ_TIMEOUT_MS = 8_000;

/** Buildbase for reads. For anything that makes, buys or removes: bbWrites. */
export const bb = BuildBase({ ...settings, timeout: READ_TIMEOUT_MS });

/**
 * Buildbase for writes (a workspace made or removed, a purchase, someone
 * leaving), with the SDK's own 30 seconds: one that is given up on may still
 * have happened, so it is given time to answer.
 */
export const bbWrites = BuildBase(settings);

/**
 * Who each session is, for a few seconds (src/lib/session-memo.ts). Never a
 * guest: a guest who gives an email (#1111) is an account at once, and the
 * checkout they go on to must not see the guest still.
 */
const profiles = sessionMemo<IUserProfile>({
  name: 'profiles',
  keep: (profile) => !profile.isAnonymous,
});

/**
 * The signed-in person, checked with Buildbase on the server. The cookie
 * alone is never trusted. Null when signed out, when the session has ended,
 * or while sign-in isn't set up here. Remembered in this Worker for
 * SESSION_MEMO_MS, and asked once more when Buildbase is busy.
 */
export const getUser = cache(async (): Promise<IUserProfile | null> => {
  const id = await sessionId();
  if (!isAuthConfigured || !id) return null;
  return profiles.get(id, async () => {
    try {
      return await retryBusy(() => bb.users.getProfile());
    } catch (error) {
      // 401, 403 and 404 mean the session is gone; anything else (Buildbase
      // unreachable, a 5xx) is a real failure for the error page to show.
      const status = (error as { status?: number }).status;
      if (status === 401 || status === 403 || status === 404) return null;
      throw error;
    }
  });
});

/**
 * Ends a session at Buildbase (`POST /api/v1/public/logout`), so the session
 * id stops working on every Levuche site, levuche.com included, even in a
 * copy of the cookie a browser kept. The SDK's `signOut()` revokes it from
 * the browser too, but clears the browser's state even when that call fails,
 * so the sign-out route ends it again here. Idempotent, and it works on an
 * expired session. Never throws: signing out must still clear the cookie.
 */
export async function endSession(id: string): Promise<boolean> {
  if (!isAuthConfigured || !id) return false;
  await profiles.forget(id);
  try {
    const res = await fetch(`${buildbase.serverUrl}/api/v1/public/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-session-id': id },
      body: '{}',
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return true;
    // Status only: the session id is a credential and never goes in a log.
    console.error(
      JSON.stringify({
        message: 'Buildbase did not end the session',
        status: res.status,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Buildbase did not end the session',
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
  }
  return false;
}

/**
 * The signed-in creator, for every page, layout and server function that
 * shows or changes a creator's things. With no valid session it stops the
 * render and shows the sign-in screen (src/app/unauthorized.tsx) at the same
 * address, so nothing a page renders reaches a signed-out visitor.
 */
export async function requireUser(): Promise<IUserProfile> {
  return (await getUser()) ?? unauthorized();
}
