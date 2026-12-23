'use client';

import { useLayoutEffect } from 'react';
import { useLinkStatus } from 'next/link';
import { startOpening } from '@/lib/opening';

/**
 * A small spinner inside a Link while the screen it opens loads, so a
 * press that takes a few seconds (the editor) shows it was taken. Goes
 * inside a next/link Link; shows nothing otherwise. The shell shows its
 * loading screen meanwhile (screen-area.tsx).
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
  // A layout effect, so the new screen is never painted hidden.
  useLayoutEffect(() => (pending ? startOpening() : undefined), [pending]);
  if (!pending) return null;
  return (
    <>
      <span
        aria-hidden
        data-link-pending
        className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
      />
      <span className="sr-only">Opening</span>
    </>
  );
}
