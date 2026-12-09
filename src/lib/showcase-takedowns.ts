/*
 * Bringing back a showcase that was removed from its share link (owner,
 * 9 Dec 2026). Every removal is a takedown row (migration 0038) that says
 * whether a signed-in Levuche team member pressed Remove:
 *
 * - Undo: the team member who removed it may undo it from the same browser
 *   for UNDO_MINUTES (a token kept in a cookie there).
 * - Restore: anyone on the team may bring back a removal a team member
 *   made, at any time, from /staff/showcases or restore_showcase.
 * - Override: a removal by anyone else (signed out, or signed in but not on
 *   the team) may have been the creator's, so restore refuses it. Only a
 *   Levuche admin (isStaffAdmin) may override it, as a separate action with
 *   a written reason.
 *
 * Each brings the page back as a showcase, never permanent, with its old
 * end date (or SHOWCASE_DAYS from now if that has passed), and makes a new
 * share link for SHARE_HOURS. Every removal, undo, restore and override is
 * written to showcase_takedown_log. Callers check who is asking (isStaff,
 * isStaffAdmin) before calling: these functions only check the takedown.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  hashShareToken,
  hoursAfter,
  isShareToken,
  OVERRIDE_REASON_MIN,
  SHOWCASE_DAYS,
} from './showcase.ts';
import { shareShowcase } from './showcase-store.ts';

/** The longest reason kept in the log. */
export const REASON_MAX = 500;

interface Takedown {
  id: string;
  siteId: string;
  byTeam: number;
  userId: string | null;
  endsBefore: string | null;
  undoUntil: string | null;
}

const TAKEDOWN = `SELECT id, site_id AS siteId, by_team AS byTeam,
  user_id AS userId, ends_before AS endsBefore, undo_until AS undoUntil
  FROM showcase_takedowns`;

/** A new link to the page that came back. */
export interface BroughtBack {
  result: 'restored';
  takedownId: string;
  token: string;
  endsAt: string;
}

/**
 * Clears a standing takedown and makes its page a showcase again: one
 * batch, each step only if the one before it changed something, so a page
 * paused, deleted or claimed meanwhile is left as it is ('not-now').
 */
async function bringBack(
  db: D1Database,
  takedown: Takedown,
  how: 'undo' | 'restore' | 'override',
  by: string,
  reason: string,
  now: Date
): Promise<BroughtBack | { result: 'not-now' }> {
  const at = now.toISOString();
  const fresh = hoursAfter(now, SHOWCASE_DAYS * 24);
  const [cleared] = await db.batch([
    db
      .prepare(
        `UPDATE showcase_takedowns SET cleared_at = ?2, cleared_how = ?3,
         cleared_by = ?4
         WHERE id = ?1 AND cleared_at IS NULL AND EXISTS (
           SELECT 1 FROM sites s WHERE s.id = showcase_takedowns.site_id
           AND s.showcase_for IS NOT NULL
           AND s.showcase_removed_at IS NOT NULL
           AND s.status NOT IN ('paused', 'deleted'))`
      )
      .bind(takedown.id, at, how, by),
    db
      .prepare(
        `UPDATE sites SET showcase_removed_at = NULL, showcase_permanent = 0,
         showcase_ends_at = CASE WHEN ?3 > ?4 THEN ?3 ELSE ?5 END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND EXISTS (SELECT 1 FROM showcase_takedowns
           WHERE id = ?2 AND cleared_at = ?4 AND cleared_how = ?6)`
      )
      .bind(
        takedown.siteId,
        takedown.id,
        takedown.endsBefore ?? '',
        at,
        fresh,
        how
      ),
    db
      .prepare(
        `INSERT INTO showcase_takedown_log
         (id, takedown_id, site_id, account, action, user_id, by_team, reason, at)
         SELECT ?2, id, site_id, account, ?3, ?4, 1, ?5, ?6
         FROM showcase_takedowns
         WHERE id = ?1 AND cleared_at = ?6 AND cleared_how = ?3`
      )
      .bind(takedown.id, crypto.randomUUID(), how, by, reason, at),
  ]);
  if (cleared.meta.changes === 0) return { result: 'not-now' };
  const link = await shareShowcase(db, takedown.siteId, by, now);
  // Brought back with an end date in the future, so a link is always made.
  if (!link) return { result: 'not-now' };
  return {
    result: 'restored',
    takedownId: takedown.id,
    token: link.token,
    endsAt: link.endsAt,
  };
}

/** What pressing Undo came to. */
export type Undone =
  BroughtBack | { result: 'gone' | 'expired' | 'not-yours' | 'not-now' };

/**
 * Undo, right after a removal: only the team member who removed it, with
 * the token their browser was given, within UNDO_MINUTES. Call only for
 * someone signed in and on the team.
 */
export async function undoTakedown(
  db: D1Database,
  input: { undoToken: string; userId: string; now?: Date }
): Promise<Undone> {
  const now = input.now ?? new Date();
  if (!isShareToken(input.undoToken)) return { result: 'gone' };
  const takedown = await db
    .prepare(`${TAKEDOWN} WHERE undo_hash = ?1 AND cleared_at IS NULL`)
    .bind(await hashShareToken(input.undoToken))
    .first<Takedown>();
  if (!takedown) return { result: 'gone' };
  if (!takedown.undoUntil || takedown.undoUntil <= now.toISOString())
    return { result: 'expired' };
  if (!takedown.byTeam || takedown.userId !== input.userId)
    return { result: 'not-yours' };
  return bringBack(
    db,
    takedown,
    'undo',
    input.userId,
    'Undone right after removing it',
    now
  );
}

/** The takedown Undo would clear, for the page that says it's gone. */
export async function undoable(
  db: D1Database,
  undoToken: string,
  userId: string,
  now = new Date()
): Promise<{ undoUntil: string } | null> {
  if (!isShareToken(undoToken)) return null;
  const row = await db
    .prepare(
      `SELECT undo_until AS undoUntil FROM showcase_takedowns
       WHERE undo_hash = ?1 AND cleared_at IS NULL AND by_team = 1
       AND user_id = ?2 AND undo_until > ?3`
    )
    .bind(await hashShareToken(undoToken), userId, now.toISOString())
    .first<{ undoUntil: string }>();
  return row ?? null;
}

/** What a restore or override came to. */
export type Restored =
  | BroughtBack
  | {
      result: 'not-removed' | 'not-team' | 'reason-needed' | 'not-now';
    };

/**
 * Restore (any team member) or override (a Levuche admin only: check
 * isStaffAdmin first) the standing takedown on a page, by its site id.
 * Restore refuses a removal anyone but a signed-in team member made
 * ('not-team'): only an override clears that, and an override needs a
 * reason of OVERRIDE_REASON_MIN characters. Every restore needs a reason.
 */
export async function restoreShowcase(
  db: D1Database,
  input: {
    siteId: string;
    by: string;
    reason: string;
    override?: boolean;
    now?: Date;
  }
): Promise<Restored> {
  const now = input.now ?? new Date();
  const reason = input.reason.trim().slice(0, REASON_MAX);
  const takedown = await db
    .prepare(
      `${TAKEDOWN} WHERE site_id = ?1 AND cleared_at IS NULL
       ORDER BY removed_at DESC LIMIT 1`
    )
    .bind(input.siteId)
    .first<Takedown>();
  if (!takedown) return { result: 'not-removed' };
  if (input.override) {
    if (reason.length < OVERRIDE_REASON_MIN) return { result: 'reason-needed' };
  } else {
    if (!reason) return { result: 'reason-needed' };
    if (!takedown.byTeam) return { result: 'not-team' };
  }
  return bringBack(
    db,
    takedown,
    input.override && !takedown.byTeam ? 'override' : 'restore',
    input.by,
    reason,
    now
  );
}

/** One line of the takedown log, as the team's screen lists it. */
export interface TakedownLogRow {
  id: string;
  siteId: string;
  handle: string | null;
  account: string;
  action: 'remove' | 'undo' | 'restore' | 'override';
  userId: string | null;
  byTeam: boolean;
  reason: string | null;
  at: string;
}

/** The latest removals, undos, restores and overrides, newest first. */
export async function takedownLog(
  db: D1Database,
  limit = 50
): Promise<TakedownLogRow[]> {
  const { results } = await db
    .prepare(
      `SELECT l.id, l.site_id AS siteId, h.handle, l.account, l.action,
       l.user_id AS userId, l.by_team AS byTeam, l.reason, l.at
       FROM showcase_takedown_log l
       LEFT JOIN handles h ON h.site_id = l.site_id AND h.kind = 'site'
       ORDER BY l.at DESC, l.rowid DESC LIMIT ?1`
    )
    .bind(limit)
    .all<Omit<TakedownLogRow, 'byTeam'> & { byTeam: number }>();
  return results.map((row) => ({ ...row, byTeam: row.byTeam === 1 }));
}
