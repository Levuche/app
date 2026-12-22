// Which font checker queue the app uses (app#1145). Kept apart from
// font-uploads.ts so src/lib/sites.ts, which most routes load, doesn't pull
// the font upload code into every bundle.
import type { FontQueue } from './font-uploads.ts';

/**
 * The FONT_QUEUE binding to use, or null to check fonts in the Worker:
 * where it isn't bound, or where FONT_CHECKS is "worker" (the browser
 * tests and a computer without the checker, where the queue is bound in
 * wrangler.jsonc but nothing takes uploads off it).
 */
export function usableFontQueue(
  queue: FontQueue | null | undefined,
  checks: string | undefined
): FontQueue | null {
  if (checks === 'worker') return null;
  return queue ?? null;
}
