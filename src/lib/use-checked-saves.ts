'use client';

import { useCallback, useEffect, useRef } from 'react';

/** A save's answer, as the dashboard's edit actions give it. */
type Answer = { error: string } | { ok: unknown };

/**
 * Saves that name what they replace (#437). A screen holds some values by
 * key (the page's design, each screen's arrangement) and saves a new one
 * with `send(key, next, seen)`, where `seen` is the value this screen last
 * knew was saved. The server refuses when someone else (another tab, a
 * teammate, an AI agent) saved a different one meanwhile, so it's never
 * quietly overwritten.
 *
 * Saves go out one after another, so a quick second change never names a
 * value the first hasn't finished saving, and `seen` moves on only when a
 * save goes through. Gives back `save(key, next)`, stable across renders.
 */
export function useCheckedSaves<T>(
  initial: Record<string, T>,
  send: (key: string, next: T, seen: T | undefined) => Promise<Answer>
) {
  const seen = useRef<Record<string, T>>({ ...initial });
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(send);
  useEffect(() => {
    latest.current = send;
  });
  return useCallback(<A extends Answer>(key: string, next: T): Promise<A> => {
    const saved = queue.current
      .catch(() => undefined)
      .then(() => latest.current(key, next, seen.current[key]))
      .then((answer) => {
        if (!('error' in answer)) seen.current[key] = next;
        return answer as A;
      });
    queue.current = saved;
    return saved;
  }, []);
}
