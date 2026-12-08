/**
 * The page's account holder for selling (#187): the person who agreed to
 * the Seller terms on Start selling, kept in `sites.selling_holder`. Only
 * the page's owner agrees (`connectPayouts`, decided in #431), and the
 * owner can't be removed or have their role changed, so the holder stays
 * on the team. The publish checks still hold a page back if the holder
 * ever leaves it (holder-missing, gates.ts), until the owner agrees again.
 */
import type { D1Database } from '@cloudflare/workers-types';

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
