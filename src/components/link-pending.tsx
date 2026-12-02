'use client';

import { useLinkStatus } from 'next/link';

/**
 * A small spinner inside a Link while the screen it opens loads, so a
 * press that takes a few seconds (the editor) shows it was taken. Goes
 * inside a next/link Link; shows nothing otherwise.
 */
export function LinkPending() {
  const { pending } = useLinkStatus();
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
