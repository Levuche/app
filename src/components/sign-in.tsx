'use client';

import { AuthStatus, useSaaSAuth } from '@buildbase/sdk/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { type ButtonLook, buttonClasses } from '@/lib/button';
import { keepReturn, takeReturn } from '@/lib/sign-in-return';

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

/** This tab's storage, or null where the browser refuses it. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Keeps where signing in started from, for the sign-in screen to go back to
 * (src/lib/sign-in-return.ts). Call it with the address given to `signIn`.
 */
export function keepSignInReturn(path: string) {
  const store = tabStorage();
  if (store) keepReturn(path, store);
}

/**
 * The sign-in button for a signed-out visitor. Buildbase's hosted page signs
 * them in, or creates their account, then brings them back to this same
 * address. Once the browser holds a session, this goes on to the address
 * the press kept (back from the hosted page, which lands on the front
 * address), or loads the page again so the one they asked for appears
 * (signed in on levuche.com in another tab). A full load, not
 * router.refresh(): this screen is the unauthorized() boundary, which a
 * refresh alone can leave in place. Never a reload when an address was
 * kept: it cancels Buildbase's own way back, and the page the visitor
 * chose was lost (22 Dec 2026).
 *
 * `guest` asks Buildbase to go straight on as a guest (#1108), with its bot
 * check first; where that can't be, its usual page shows. A guest button
 * always stands beside the usual one, which does the going back for both:
 * `paired` on each, so only the one pressed says it's busy.
 */
export function SignInButton({
  guest = false,
  paired = false,
  label = 'Sign in',
  busyLabel = 'Signing in…',
  look = 'primary',
  className = buttonClasses(look, 'self-start'),
}: {
  guest?: boolean;
  paired?: boolean;
  label?: string;
  busyLabel?: string;
  look?: ButtonLook;
  /** All its classes, in place of `look`: on a page in a creator's look. */
  className?: string;
}) {
  const auth = useSaaSAuth();
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const left = useRef(false);
  useEffect(() => {
    if (guest || !auth.isAuthenticated || left.current) return;
    const store = tabStorage();
    const back = store && takeReturn(store);
    if (back && back !== returnPath()) {
      left.current = true;
      window.location.replace(back);
    } else if (mayReload()) window.location.reload();
    else startRefresh(() => router.refresh());
  }, [guest, auth.isAuthenticated, router]);

  // A press that came while the browser was still asking about a session.
  const [asked, setAsked] = useState(false);
  const pending = useRef(false);
  const [pressed, setPressed] = useState(false);
  const { isLoading, isAuthenticated, isSessionUnverified, signIn } = auth;
  const start = useCallback(() => {
    const path = returnPath();
    keepSignInReturn(path);
    void signIn(path, guest ? { method: 'guest' } : undefined);
  }, [signIn, guest]);
  useEffect(() => {
    // The sign-in service can't be reached: an old press starts nothing later.
    if (isSessionUnverified) pending.current = false;
    if (!pending.current || isLoading || isAuthenticated) return;
    pending.current = false;
    start();
  }, [isLoading, isAuthenticated, isSessionUnverified, start]);

  if (auth.isSessionUnverified) {
    // Said once, by the usual button.
    if (guest) return null;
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
  const busy = signingIn && (pressed || !paired);
  return (
    <button
      type="button"
      data-sign-in={guest ? 'guest' : 'usual'}
      className={className}
      aria-busy={busy || undefined}
      disabled={signingIn}
      onClick={() => {
        setPressed(true);
        if (auth.isLoading) {
          pending.current = true;
          setAsked(true);
          return;
        }
        start();
      }}
    >
      <span className="grid justify-items-center">
        <span className="col-start-1 row-start-1">
          {busy ? busyLabel : label}
        </span>
        {[label, busyLabel].map((words) => (
          <span
            key={words}
            aria-hidden
            className="invisible col-start-1 row-start-1"
          >
            {words}
          </span>
        ))}
      </span>
    </button>
  );
}
