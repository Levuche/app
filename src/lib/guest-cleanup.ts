// Freeing what idle guests leave behind (#1113). A guest who never gave an
// email is removed by Buildbase after 30 days idle; it then sends
// user.deleted (by `guest_expired`) and workspace.deleted for each of the
// guest's workspaces. The billing webhook (./billing-events.ts) hands both
// here: the guest's pages that never went live are marked deleted long
// enough ago that the usual purge (./delete-site.ts) removes them at once,
// with their sections, pictures and files, and frees their addresses.
//
// A page is a guest's while sites.guest_owner names its maker: set when a
// guest makes it, cleared when it moves into an account (#1112,
// ./move-ticket.ts) and when its maker is seen signed in as a real
// account (they gave an email, #1111). A page that ever went live, one
// already removed, or one that is moving into an account right now is
// never freed.
//
// No Next.js and relative imports only, so it's tested in plain Node
// (src/lib/guest-cleanup.test.ts).
import type {
  D1Database,
  D1PreparedStatement,
} from '@cloudflare/workers-types';
import { RESTORE_DAYS } from './db.ts';

/** Records that a guest made this page. */
export async function markGuestPage(
  db: D1Database,
  siteId: string,
  guestId: string
) {
  await db
    .prepare('UPDATE sites SET guest_owner = ?2 WHERE id = ?1')
    .bind(siteId, guestId)
    .run();
}

/**
 * Their pages are no longer a guest's: called with a signed-in person who
 * isn't a guest, so a guest who gave an email keeps every page they made.
 * Cheap when there is nothing to clear (a partial index).
 */
export async function keepGuestPages(db: D1Database, userId: string) {
  await db
    .prepare('UPDATE sites SET guest_owner = NULL WHERE guest_owner = ?1')
    .bind(userId)
    .run();
}

/** Which pages: one guest's, or the page of one workspace. */
export type GuestPages = { guestId: string } | { workspaceId: string };

/**
 * A guest's page that may be freed: never live, not already removed, and
 * with no move into an account under way (a ticket not yet used to move
 * it and not expired).
 */
const FREEABLE = `guest_owner IS NOT NULL AND live_version IS NULL
  AND purged_at IS NULL AND status IN ('unpublished', 'deleted')
  AND NOT EXISTS (
    SELECT 1 FROM move_tickets m WHERE m.site_id = sites.id
    AND m.moved_to IS NULL AND m.expires_at > ?2
  )`;

const which = (pages: GuestPages) =>
  'guestId' in pages
    ? { where: 'guest_owner = ?1', id: pages.guestId }
    : { where: 'workspace_id = ?1', id: pages.workspaceId };

/** The ids of the pages `freeGuestPages` would free now. */
export async function freeableGuestPages(
  db: D1Database,
  pages: GuestPages,
  now = new Date()
): Promise<string[]> {
  const { where, id } = which(pages);
  const { results } = await db
    .prepare(`SELECT id FROM sites WHERE ${where} AND ${FREEABLE} ORDER BY id`)
    .bind(id, now.toISOString())
    .all<{ id: string }>();
  return results.map((row) => row.id);
}

/**
 * Marks those pages deleted RESTORE_DAYS ago (a page the guest deleted
 * keeps the status it had before), so the next purge removes them for
 * good; they can't be brought back. One statement, for the webhook's batch.
 */
export function freeGuestPages(
  db: D1Database,
  pages: GuestPages,
  now = new Date()
): D1PreparedStatement {
  const { where, id } = which(pages);
  const removedAt = new Date(
    now.getTime() - RESTORE_DAYS * 86_400_000 - 1000
  ).toISOString();
  return db
    .prepare(
      `UPDATE sites SET
         status_before_delete = CASE WHEN status = 'deleted'
           THEN status_before_delete ELSE status END,
         status = 'deleted',
         deleted_at = ?3,
         updated_at = ?2
       WHERE ${where} AND ${FREEABLE}`
    )
    .bind(id, now.toISOString(), removedAt);
}
