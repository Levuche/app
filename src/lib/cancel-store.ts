// The record of what creators cancelled (table `cancellations`, 0105): one
// row a purchase, written once when they confirm and settled when Buildbase
// says the purchase was refunded (./billing-events.ts) or when the Levuche
// team closes it on /staff. Relative imports only, so it's tested in plain
// Node (./cancel-store.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import type { Purchase } from './cancel.ts';
import { SITE_FEATURE } from './billing.ts';

export interface Cancellation {
  id: string;
  siteId: string;
  workspaceId: string;
  userId: string;
  grantId: string;
  feature: string;
  paidAt: string | null;
  askedAt: string;
  settledAt: string | null;
  settledAs: 'refunded' | 'closed' | null;
}

const COLUMNS = `id, site_id AS siteId, workspace_id AS workspaceId,
  user_id AS userId, grant_id AS grantId, feature, paid_at AS paidAt,
  asked_at AS askedAt, settled_at AS settledAt, settled_as AS settledAs`;

/**
 * Keeps that someone cancelled a purchase. A second press answers the row
 * the first one wrote, with `fresh` false, so nothing is sent twice.
 */
export async function askCancel(
  db: D1Database,
  who: { siteId: string; workspaceId: string; userId: string },
  purchase: Pick<Purchase, 'grantId' | 'offerSlug' | 'feature' | 'paidAt'>,
  now = new Date()
): Promise<{ row: Cancellation; fresh: boolean }> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO cancellations
       (id, site_id, workspace_id, user_id, grant_id, offer_slug, feature,
        paid_at, asked_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
       ON CONFLICT (workspace_id, grant_id) DO NOTHING`
    )
    .bind(
      id,
      who.siteId,
      who.workspaceId,
      who.userId,
      purchase.grantId,
      purchase.offerSlug,
      purchase.feature,
      purchase.paidAt,
      now.toISOString()
    )
    .run();
  const row = await db
    .prepare(
      `SELECT ${COLUMNS} FROM cancellations
       WHERE workspace_id = ?1 AND grant_id = ?2`
    )
    .bind(who.workspaceId, purchase.grantId)
    .first<Cancellation>();
  if (!row) throw new Error('The cancellation was not kept');
  return { row, fresh: row.id === id };
}

/** What was cancelled on a page, by the purchase's grant. */
export async function cancellationsOf(db: D1Database, workspaceId: string) {
  const { results } = await db
    .prepare(`SELECT ${COLUMNS} FROM cancellations WHERE workspace_id = ?1`)
    .bind(workspaceId)
    .all<Cancellation>();
  return new Map(results.map((row) => [row.grantId, row]));
}

/**
 * Settles what Buildbase says was refunded, for the webhook's own batch.
 * `grantIds` are every grant the purchase wrote; one of them is the row's.
 */
export const settleRefunded = (
  db: D1Database,
  workspaceId: string,
  grantIds: readonly string[]
) =>
  db
    .prepare(
      `UPDATE cancellations SET settled_as = 'refunded',
         settled_by = 'buildbase',
         settled_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE workspace_id = ?1 AND settled_as IS NOT 'refunded'
       AND grant_id IN (SELECT value FROM json_each(?2))`
    )
    .bind(workspaceId, JSON.stringify(grantIds));

/**
 * SQL that is true when the page's hold came from its creator cancelling it,
 * for a query over `sites s`: the refund that settled it and the hold are
 * written together. A page bought again and refunded later for another
 * reason isn't one.
 */
export const HOLD_WAS_CANCELLED = `EXISTS (
  SELECT 1 FROM cancellations c WHERE c.site_id = s.id
  AND c.workspace_id = s.workspace_id AND c.feature = '${SITE_FEATURE}'
  AND c.settled_as = 'refunded'
  AND abs(julianday(c.settled_at) - julianday(s.billing_hold_at)) < 1.0 / 1440
)`;

export interface OpenCancellation {
  id: string;
  handle: string | null;
  feature: string;
  offerSlug: string;
  paidAt: string | null;
  askedAt: string;
}

/** What still has to be paid back, the oldest first, for /staff. */
export async function openCancellations(db: D1Database, limit = 100) {
  const { results } = await db
    .prepare(
      `SELECT c.id, h.handle, c.feature, c.offer_slug AS offerSlug,
         c.paid_at AS paidAt, c.asked_at AS askedAt
       FROM cancellations c
       LEFT JOIN handles h ON h.site_id = c.site_id AND h.kind = 'site'
       WHERE c.settled_at IS NULL ORDER BY c.asked_at LIMIT ?1`
    )
    .bind(limit)
    .all<OpenCancellation>();
  return results;
}

/**
 * Closes one that isn't paid back in Buildbase, by someone on the team (paid
 * back another way, or asked too late). False when it's settled already.
 */
export async function closeCancellation(
  db: D1Database,
  id: string,
  actor: string,
  now = new Date()
) {
  const { meta } = await db
    .prepare(
      `UPDATE cancellations SET settled_as = 'closed', settled_by = ?2,
         settled_at = ?3
       WHERE id = ?1 AND settled_at IS NULL`
    )
    .bind(id, actor, now.toISOString())
    .run();
  return meta.changes > 0;
}
