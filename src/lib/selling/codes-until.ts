/*
 * Until when a page has a discount code that works (#263), in its own row
 * (`sites.codes_until`, migration 0106). Kept apart from codes.ts, which
 * the browser loads.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** Written by the codes screen, only when it changed. */
export async function keepCodesUntil(
  db: D1Database,
  siteId: string,
  until: string | null
): Promise<void> {
  await db
    .prepare(
      `UPDATE sites SET codes_until = ?2
       WHERE id = ?1 AND codes_until IS NOT ?2`
    )
    .bind(siteId, until)
    .run();
}
