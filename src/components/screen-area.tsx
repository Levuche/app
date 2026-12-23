'use client';

import { useSyncExternalStore, type ReactNode } from 'react';
import { Skeleton, useSkeleton } from '@/components/app-ui/loading';
import { isOpening, onOpening } from '@/lib/opening';

/**
 * Where the shell shows a screen. From 300 ms after a link was pressed
 * (link-pending.tsx) until its screen is ready, a grey outline takes the
 * old screen's place. The menu stays, so another place can be pressed. The
 * old screen is only hidden, so what was typed there is still there if the
 * new one never comes.
 *
 * Not a loading.tsx: that also sends the first screen of a visit in two
 * parts, which React then drew twice for a moment. A press in that moment
 * was lost, and "not found" and redirects could no longer be answered as such.
 */
export function ScreenArea({ children }: { children: ReactNode }) {
  const opening = useSyncExternalStore(onOpening, isOpening, () => false);
  // Gone the moment the screen is ready: useSkeleton alone would keep it
  // for its 400 ms.
  const show = useSkeleton(opening) && opening;
  return (
    <>
      {show ? <ScreenLoading /> : null}
      <div className={show ? 'hidden' : 'contents'}>{children}</div>
    </>
  );
}

/** A screen's outline: its title's place and a few cards, in grey. */
function ScreenLoading() {
  return (
    <div
      data-screen-loading
      className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6"
    >
      <p role="status" className="sr-only">
        Loading…
      </p>
      <Skeleton className="h-8 w-40 max-w-full" />
      {['h-32', 'h-48', 'h-32'].map((height, i) => (
        <div
          key={i}
          aria-hidden
          className={`border-lv-line rounded-app-lg flex flex-col gap-3 border p-4 ${height}`}
        >
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
