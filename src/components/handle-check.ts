'use client';

import { useEffect, useState } from 'react';
import type { HandleCheck } from '@/app/api/handles/route';
import { HANDLE } from '@/lib/handle';

/** How long typing pauses before the address is checked. */
const CHECK_AFTER_MS = 400;

/**
 * Checks the address as it's typed, after a pause: free, taken or kept
 * back, with free names to pick when it isn't. Says nothing until there's
 * an answer, and nothing at all without the page's script; the server
 * checks again when the form is sent.
 */
export function useHandleCheck(handle: string) {
  const [check, setCheck] = useState<HandleCheck | null>(null);
  useEffect(() => {
    const wanted = handle.trim().toLowerCase();
    if (wanted.length < HANDLE.min) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/handles?handle=${encodeURIComponent(wanted)}`,
          { signal: controller.signal }
        );
        if (res.ok) setCheck((await res.json()) as HandleCheck);
      } catch {
        // Aborted by the next key, or offline: the server checks on send.
      }
    }, CHECK_AFTER_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [handle]);
  // An answer for what's in the box now, never for an earlier value.
  return check?.handle === handle.trim().toLowerCase() ? check : null;
}
