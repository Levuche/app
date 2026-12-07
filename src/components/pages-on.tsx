'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useSyncExternalStore } from 'react';

/*
 * Which pages this browser has opened for the signed-in person (#437), so
 * that someone removed from a page is told so, and someone who left one is
 * told they left (#441), while anyone else still gets "not found" and
 * can't learn that a page exists. Kept in this browser only, per person,
 * and never sent anywhere.
 */

const MAX_KEPT = 50;
const keyFor = (userId: string) => `levuche.pagesOn.${userId}`;
/** The pages they left themselves here, so they read "You left" (#441). */
const leftKeyFor = (userId: string) => `levuche.pagesLeft.${userId}`;

function readList(key: string): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(kept)
      ? kept.filter((id) => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeList(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(-MAX_KEPT)));
  } catch {
    // Storage off or full: they're told "not found" instead, as before.
  }
}

const pagesOn = (userId: string) => readList(keyFor(userId));

/**
 * Notes that they left this page themselves (#441), so its "not found"
 * says they left rather than that they were taken off. Called once
 * Buildbase has accepted the leave.
 */
export function rememberLeft(userId: string, workspaceId: string) {
  const left = readList(leftKeyFor(userId)).filter((id) => id !== workspaceId);
  writeList(leftKeyFor(userId), [...left, workspaceId]);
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
    // Back on a page they once left: leaving it again says so afresh.
    const left = readList(leftKeyFor(userId));
    if (left.includes(workspaceId))
      writeList(
        leftKeyFor(userId),
        left.filter((id) => id !== workspaceId)
      );
    const on = pagesOn(userId);
    if (!on.includes(workspaceId))
      writeList(keyFor(userId), [...on, workspaceId]);
  }, [userId, workspaceId]);
  return null;
}

const noChange = () => () => {};

/**
 * How this browser knew the page for them: null while it can't be read yet
 * (on the server and the first render), then 'left' when they left it here,
 * 'removed' when they had it open and are no longer on it, or 'never'.
 */
function useWasOnPage(userId: string, workspaceId: string) {
  return useSyncExternalStore(
    noChange,
    () =>
      readList(leftKeyFor(userId)).includes(workspaceId)
        ? 'left'
        : pagesOn(userId).includes(workspaceId)
          ? 'removed'
          : 'never',
    () => null
  );
}

const GONE = {
  left: {
    title: 'You left this page',
    text: 'You’re no longer on its team, so you can’t open it any more. An admin can invite you again.',
    link: 'Your pages',
  },
  removed: {
    title: 'You’re no longer on this page',
    text: 'You’ve been taken off its team, so you can’t open it any more. If you think that’s a mistake, ask its owner to invite you again.',
    link: 'Your pages',
  },
  never: {
    title: 'Page not found',
    text: 'That page isn’t here. It may have moved.',
    link: 'Go to your dashboard',
  },
} as const;

/**
 * A page's "not found" (#437): to someone who had it open here and was
 * taken off its team, it says so and offers Your pages; to someone who left
 * it here, that they left (#441); to anyone else it's the usual "Page not
 * found".
 */
export function PageGone({ userId }: { userId: string }) {
  const { workspaceId = '' } = useParams<{ workspaceId?: string }>();
  const was = useWasOnPage(userId, workspaceId);
  if (was === null) return null;
  const words = GONE[was];
  return (
    <>
      <h1 className="text-title m-0">{words.title}</h1>
      <p className="text-lv-text-2 m-0">{words.text}</p>
      <p className="m-0">
        <Link
          href="/"
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          {words.link}
        </Link>
      </p>
    </>
  );
}
