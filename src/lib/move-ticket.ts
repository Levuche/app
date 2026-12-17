/*
 * Moving a guest's page into the account they already have (#1112).
 *
 * A guest who types an email that already has a Levuche account can't turn
 * the guest into that account. So, before they sign in, their guest session
 * writes a move ticket for the page: a random secret kept in a cookie, its
 * SHA-256 here (migration 0052). Once they're signed in as the real
 * account, /move takes the ticket and moves the page's row into a new
 * workspace of that account, as a showcase claim does (finishClaim in
 * showcase-store.ts): a page's data all hangs off its site id, so its
 * address, sections and pictures come along.
 *
 * Only an unpublished page that isn't a showcase moves. A guest can't pay
 * (checkBuy refuses guests), so a guest's page is never paid or live.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { hashShareToken, isShareToken, newShareToken } from './showcase.ts';

/** How long a ticket lasts. */
export const MOVE_MINUTES = 30;

/** The cookie that carries the ticket's secret from the guest to /move. */
export const MOVE_COOKIE = 'lv-move';

/**
 * The cookie's options for the app at `url`: httpOnly, so the page's tags
 * never read the secret, and on every path, because Buildbase can bring a
 * person back anywhere after signing in; Your pages sends them on to
 * /move while it's there (as a waiting showcase claim does).
 */
export const moveCookieOptions = (secure: boolean) => ({
  httpOnly: true,
  secure,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: MOVE_MINUTES * 60,
});

/** Why a ticket couldn't be used. */
export type MoveRefusal = 'missing' | 'used' | 'expired' | 'same-person';

/**
 * What Your pages says when /move couldn't bring a guest page along
 * (`/?moved=…`), or null for anything else in the address.
 */
export function movedNote(kind: string | undefined): string | null {
  if (kind === 'used')
    return 'That guest page has already moved into an account. Look for it in Your pages.';
  if (kind === 'expired')
    return 'We couldn’t bring your guest page along: the link to move it lasts 30 minutes. You can start a new page from the same example.';
  if (kind === 'missing' || kind === 'same-person')
    return 'We couldn’t find that guest page. You can start a new page from the same example.';
  if (kind === 'no-room')
    return 'Your account can’t make another page just now, so your guest page didn’t move yet. Try again in a moment.';
  return null;
}

/** A ticket that was just taken. */
export interface MoveTicket {
  guestId: string;
  siteId: string;
  workspaceId: string;
}

const minutesAfter = (from: Date, minutes: number) =>
  new Date(from.getTime() + minutes * 60_000).toISOString();

/**
 * Writes a ticket for the guest's page and returns its secret, for the
 * cookie. An older unused ticket for the same page stops working.
 */
export async function makeMoveTicket(
  db: D1Database,
  ticket: MoveTicket,
  now = new Date()
): Promise<string> {
  const token = newShareToken();
  const hash = await hashShareToken(token);
  await db.batch([
    db
      .prepare(
        `DELETE FROM move_tickets WHERE site_id = ?1 AND guest_id = ?2
         AND used_at IS NULL`
      )
      .bind(ticket.siteId, ticket.guestId),
    db
      .prepare(
        `INSERT INTO move_tickets
         (token_hash, guest_id, site_id, workspace_id, created_at, expires_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
      )
      .bind(
        hash,
        ticket.guestId,
        ticket.siteId,
        ticket.workspaceId,
        now.toISOString(),
        minutesAfter(now, MOVE_MINUTES)
      ),
  ]);
  return token;
}

/**
 * Takes the ticket for `userId`: checks it exists, is unused and not
 * expired, and marks it used, once, even if two tabs try at the same time.
 * The guest can't take their own ticket.
 */
export async function takeMoveTicket(
  db: D1Database,
  token: string | undefined,
  userId: string,
  now = new Date()
): Promise<
  { ok: true; ticket: MoveTicket } | { ok: false; refusal: MoveRefusal }
> {
  if (!token || !isShareToken(token)) return { ok: false, refusal: 'missing' };
  const hash = await hashShareToken(token);
  const row = await db
    .prepare(
      `SELECT guest_id AS guestId, site_id AS siteId,
       workspace_id AS workspaceId, expires_at AS expiresAt, used_at AS usedAt
       FROM move_tickets WHERE token_hash = ?1`
    )
    .bind(hash)
    .first<MoveTicket & { expiresAt: string; usedAt: string | null }>();
  if (!row) return { ok: false, refusal: 'missing' };
  if (row.usedAt) return { ok: false, refusal: 'used' };
  if (row.expiresAt <= now.toISOString())
    return { ok: false, refusal: 'expired' };
  if (row.guestId === userId) return { ok: false, refusal: 'same-person' };
  const { meta } = await db
    .prepare(
      `UPDATE move_tickets SET used_at = ?2, used_by = ?3
       WHERE token_hash = ?1 AND used_at IS NULL AND expires_at > ?2`
    )
    .bind(hash, now.toISOString(), userId)
    .run();
  if (meta.changes === 0) return { ok: false, refusal: 'used' };
  return {
    ok: true,
    ticket: {
      guestId: row.guestId,
      siteId: row.siteId,
      workspaceId: row.workspaceId,
    },
  };
}

/**
 * Gives a taken ticket back when the move couldn't start (Buildbase
 * wouldn't make the workspace), so the same person can try again while it
 * lasts. A ticket whose page already moved stays used.
 */
export async function releaseMoveTicket(
  db: D1Database,
  token: string,
  userId: string
) {
  await db
    .prepare(
      `UPDATE move_tickets SET used_at = NULL, used_by = NULL
       WHERE token_hash = ?1 AND used_by = ?2 AND moved_to IS NULL`
    )
    .bind(await hashShareToken(token), userId)
    .run();
}

/** The page's address, to name its new workspace after. */
export async function movingHandle(db: D1Database, siteId: string) {
  const row = await db
    .prepare(`SELECT handle FROM handles WHERE site_id = ?1 AND kind = 'site'`)
    .bind(siteId)
    .first<{ handle: string }>();
  return row?.handle ?? null;
}

/**
 * Moves the ticket's page into `toWorkspaceId`, owned by `ownerId`. The
 * page's badge now credits the new owner, and it is no longer a guest's
 * page, so the idle-guest cleanup (#1113) never frees it. The guest's draft
 * saves become the owner's, since they are the same person. Returns 'gone' when the page is
 * no longer an unpublished, non-showcase page in the guest's workspace.
 */
export async function moveGuestSite(
  db: D1Database,
  ticket: MoveTicket,
  toWorkspaceId: string,
  ownerId: string
): Promise<'moved' | 'gone'> {
  const { meta } = await db
    .prepare(
      `UPDATE sites SET workspace_id = ?2,
       badge_ref = (SELECT code FROM affiliate_codes WHERE user_id = ?4),
       guest_owner = NULL,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND workspace_id = ?3 AND status = 'unpublished'
       AND showcase_for IS NULL`
    )
    .bind(ticket.siteId, toWorkspaceId, ticket.workspaceId, ownerId)
    .run();
  if (meta.changes === 0) return 'gone';
  await db
    .prepare(
      `UPDATE move_tickets SET moved_to = ?2
       WHERE site_id = ?1 AND guest_id = ?3 AND used_at IS NOT NULL
       AND moved_to IS NULL`
    )
    .bind(ticket.siteId, toWorkspaceId, ticket.guestId)
    .run();
  // What they saved as a guest was theirs: without this, the editor and
  // Publish call it "a former teammate's" change once the guest is gone.
  await db
    .prepare(
      `UPDATE draft_saves SET user_id = ?3 WHERE site_id = ?1 AND user_id = ?2`
    )
    .bind(ticket.siteId, ticket.guestId, ownerId)
    .run();
  return 'moved';
}
