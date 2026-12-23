/**
 * Runs `work` once the browser has nothing better to do, a few seconds from
 * now at the latest (Safari has no requestIdleCallback: a moment after the
 * page has drawn). Gives back what calls it off, for an effect to return.
 */
export function whenIdle(work: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const waiting = requestIdleCallback(work, { timeout: 4000 });
    return () => cancelIdleCallback(waiting);
  }
  const waiting = setTimeout(work, 1000);
  return () => clearTimeout(waiting);
}
