'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';

/*
 * Which pages this browser has opened for the signed-in person (#437), so
 * that someone removed from a page is told so, while anyone else still
 * gets "not found" and can't learn that a page exists. Kept in this
 * browser only, per person, and never sent anywhere.
 */

const MAX_KEPT = 50;
const keyFor = (userId: string) => `levuche.pagesOn.${userId}`;

function pagesOn(userId: string): string[] {
  try {
    const kept: unknown = JSON.parse(
      localStorage.getItem(keyFor(userId)) ?? '[]'
    );
    return Array.isArray(kept)
      ? kept.filter((id) => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/** Notes that the person has this page open, on every screen of it. */
export function RememberPageOn({
  userId,
  workspaceId,
}: {
  userId: string;
  workspaceId: string;
}) {
  useEffect(() => {
    const on = pagesOn(userId);
    if (on.includes(workspaceId)) return;
    try {
      localStorage.setItem(
        keyFor(userId),
        JSON.stringify([...on, workspaceId].slice(-MAX_KEPT))
      );
    } catch {
      // Storage off or full: they're told "not found" instead, as before.
    }
  }, [userId, workspaceId]);
  return null;
}

const noChange = () => () => {};

/**
 * Whether this browser had the page open for them: null while it can't be
 * read yet (on the server and the first render), then true or false.
 */
function useWasOnPage(userId: string, workspaceId: string) {
  return useSyncExternalStore(
    noChange,
    () => pagesOn(userId).includes(workspaceId),
    () => null
  );
}

/**
 * A page's "not found" (#437): to someone who had it open here and was
 * taken off its team, it says so and offers Your pages; to anyone else
 * it's the usual "Page not found".
 */
export function PageGone({ userId }: { userId: string }) {
  const { workspaceId = '' } = useParams<{ workspaceId?: string }>();
  const was = useWasOnPage(userId, workspaceId);
  if (was === null) return null;
  return (
    <>
      <h1 className="text-title m-0">
        {was ? 'You’re no longer on this page' : 'Page not found'}
      </h1>
      <p className="text-lv-text-2 m-0">
        {was
          ? 'You’ve been taken off its team, so you can’t open it any more. If you think that’s a mistake, ask its owner to invite you again.'
          : 'That page isn’t here. It may have moved.'}
      </p>
      <p className="m-0">
        <Link
          href="/"
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          {was ? 'Your pages' : 'Go to your dashboard'}
        </Link>
      </p>
    </>
  );
}
