'use client';

import { AuthStatus, useSaaSAuth } from '@buildbase/sdk/react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { buttonClasses } from '@/lib/button';

/** Set just before the page loads again after sign-in, so it happens once. */
const RELOADED_KEY = 'lv-signed-in-reload';

/**
 * Whether this page may load again for a new session: once per ten seconds,
 * so a server that still says "signed out" can't send it round in a loop.
 */
function mayReload(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(RELOADED_KEY));
    if (last && Date.now() - last < 10_000) return false;
    window.sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

/** Where signing in brings them back to: the address they opened. */
function returnPath(): string {
  const { pathname, search, hash } = window.location;
  return `${pathname}${search}${hash}`;
}

/**
 * The sign-in button for a signed-out visitor. Buildbase's hosted page signs
 * them in, or creates their account, then brings them back to this same
 * address. Once the browser holds a session (back from the hosted page, or
 * signed in on levuche.com in another tab), the page loads again so the one
 * they asked for appears. A full load, not router.refresh(): this screen is
 * the unauthorized() boundary, which a refresh alone can leave in place.
 */
export function SignInButton() {
  const auth = useSaaSAuth();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  useEffect(() => {
    if (!auth.isAuthenticated) return;
    if (mayReload()) window.location.reload();
    else startRefresh(() => router.refresh());
  }, [auth.isAuthenticated, router]);

  // A press that came while the browser was still asking about a session.
  const [asked, setAsked] = useState(false);
  const pending = useRef(false);
  const { isLoading, isAuthenticated, isSessionUnverified, signIn } = auth;
  useEffect(() => {
    // The sign-in service can't be reached: an old press starts nothing later.
    if (isSessionUnverified) pending.current = false;
    if (!pending.current || isLoading || isAuthenticated) return;
    pending.current = false;
    void signIn(returnPath());
  }, [isLoading, isAuthenticated, isSessionUnverified, signIn]);

  if (auth.isSessionUnverified) {
    return (
      <p role="status" className="text-lv-text-2 m-0">
        We can&apos;t reach the sign-in service right now. This page tries again
        by itself.
      </p>
    );
  }

  // Never off while the browser asks whether there is a session (#690): a
  // press then is kept, the button reads "Signing in…" and signing in
  // starts as soon as the answer is "no session". It is off only once
  // signing in has started. Both words take the same room, so the button
  // never changes size.
  const waiting = asked && auth.isLoading;
  const signingIn =
    waiting ||
    auth.isRedirecting ||
    auth.isAuthenticated ||
    auth.status === AuthStatus.authenticating ||
    refreshing;
  return (
    <button
      type="button"
      className={buttonClasses('primary', 'self-start')}
      aria-busy={signingIn || undefined}
      disabled={signingIn}
      onClick={() => {
        if (auth.isLoading) {
          pending.current = true;
          setAsked(true);
          return;
        }
        void auth.signIn(returnPath());
      }}
    >
      <span className="grid justify-items-center">
        <span className="col-start-1 row-start-1">
          {signingIn ? 'Signing in…' : 'Sign in'}
        </span>
        <span aria-hidden className="invisible col-start-1 row-start-1">
          Signing in…
        </span>
      </span>
    </button>
  );
}
