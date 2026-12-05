/**
 * The page's account holder for selling (#187): the person who agreed to
 * the Seller terms on Start selling, kept in `sites.selling_holder`. The
 * publish checks hold a page back while its holder has left the team
 * (holder-missing, gates.ts); this keeps that from happening by accident:
 * while the page can sell, the holder can't be removed from the team or
 * made anything but an admin, by an agent's team tools or by the creator
 * approving such a request in the dashboard (team-actions.ts runs both).
 *
 * Buildbase's own Users screen can't be stopped from here; if the holder
 * leaves that way, holder-missing holds the page's selling back until an
 * admin agrees again on Start selling and becomes the holder.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { type SellingEnv, sellingVisible } from './switches.ts';

/** What the holder check needs of a page. */
export interface HolderSite {
  sellingAllowed: boolean;
  sellingHolder: string | null;
}

/** Whether `userId` is the page's holder and the page can sell. */
export function isProtectedHolder(
  site: HolderSite,
  env: SellingEnv,
  userId: string
): boolean {
  return (
    Boolean(site.sellingHolder) &&
    site.sellingHolder === userId &&
    sellingVisible(site, env)
  );
}

/**
 * Whether a team change must be refused: removing the holder, or giving
 * them any role but admin, while the page can sell.
 */
export function holderChangeRefused(
  site: HolderSite,
  env: SellingEnv,
  userId: string,
  change: { remove: true } | { role: string }
): boolean {
  if (!isProtectedHolder(site, env, userId)) return false;
  return 'remove' in change || change.role !== 'admin';
}

/**
 * Records `userId` as the page's holder after they agreed, when the page
 * has none or its holder has left the team (`members` from Buildbase).
 * A holder still on the team stays: agreeing again doesn't move it.
 * Answers the holder the page has now, or null when the page is gone.
 */
export async function recordHolder(
  db: D1Database,
  siteId: string,
  userId: string,
  members: ReadonlySet<string>
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT selling_holder AS holder FROM sites
       WHERE id = ?1 AND status != 'deleted'`
    )
    .bind(siteId)
    .first<{ holder: string | null }>();
  if (!row) return null;
  if (row.holder && row.holder !== userId && members.has(row.holder))
    return row.holder;
  if (row.holder === userId) return userId;
  // Only over the holder read above, so two people agreeing at once
  // can't both become it.
  const { meta } = await db
    .prepare(
      `UPDATE sites SET selling_holder = ?2,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND status != 'deleted' AND selling_holder IS ?3`
    )
    .bind(siteId, userId, row.holder)
    .run();
  if (meta.changes > 0) return userId;
  const now = await db
    .prepare(`SELECT selling_holder AS holder FROM sites WHERE id = ?1`)
    .bind(siteId)
    .first<{ holder: string | null }>();
  return now?.holder ?? null;
}
