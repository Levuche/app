/*
 * The day a site took its first order, paid or free (sites.first_order_at,
 * migration 0094). A site with one is never emptied or deleted for good
 * (../delete-site.ts). Relative imports only: the app and the sites Worker
 * both note it.
 */
import type { D1Database } from '@cloudflare/workers-types';

/**
 * Notes a site's first order. Safe to call for every order: the day is
 * written once and never moves. A checkout opened before the owner deleted
 * the site can still be paid after: the site then comes back as offline (or
 * paused, as it was), with `close_reason` saying why. True when this was the
 * first.
 */
export async function noteFirstOrder(
  db: D1Database,
  siteId: string,
  at: Date
): Promise<boolean> {
  const site = await db
    .prepare(
      `SELECT first_order_at AS first, purged_at AS purged FROM sites
       WHERE id = ?1`
    )
    .bind(siteId)
    .first<{ first: string | null; purged: string | null }>();
  if (!site || site.first) return false;
  if (site.purged) {
    // Can't happen while sites that were put on sale are left alone.
    console.error(
      JSON.stringify({ message: 'An order came for a removed site', siteId })
    );
    return false;
  }
  const { meta } = await db
    .prepare(
      `UPDATE sites SET first_order_at = ?2,
       close_reason = CASE WHEN status = 'deleted' THEN 'owner_deleted'
         ELSE close_reason END,
       status = CASE
         WHEN status != 'deleted' THEN status
         WHEN status_before_delete = 'paused' THEN 'paused'
         ELSE 'offline' END,
       deleted_at = NULL, status_before_delete = NULL
       WHERE id = ?1 AND first_order_at IS NULL AND purged_at IS NULL`
    )
    .bind(siteId, at.toISOString())
    .run();
  return meta.changes > 0;
}
