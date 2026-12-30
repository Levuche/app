/*
 * Showcase pages in the database (#565, migration 0026): making a page a
 * showcase, turning it back, share links and the one public read behind a
 * share link. The rules are in showcase.ts.
 *
 * Only the Levuche team acts on showcases (the staff screen checks
 * requireStaff on every action), across workspaces, like pausing a page.
 * The share-link read is the one read not kept to a workspace: the token
 * is the key, as for the private preview link.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { endPreviewLinks, readDraft, type SiteSnapshot } from './db.ts';
import {
  hashShareToken,
  isShowcaseLinkToken,
  leftOutNames,
  newShareCode,
  newShareToken,
  parseShowcaseKey,
  CLAIM_HOLD_MINUTES,
  FOREVER,
  UNDO_MINUTES,
  showcaseKey,
  type ShowcaseFor,
} from './showcase.ts';

/** What making a page a showcase came to. */
export type MakeShowcase =
  | 'made'
  /** No page at that address, or it's deleted or paused. */
  | 'no-page'
  /** The page has been published: it's public already, so it can't be one. */
  | 'published'
  /** The account asked for a showcase made for it to come down (#569). */
  | 'removed-before';

/**
 * Makes a page a showcase for an account. It doesn't end (FOREVER, owner,
 * 10 Dec 2026): it waits until it's claimed, removed or made ordinary. Only
 * a page that has never been published can be one, since a showcase is
 * never public before it's claimed. Its private preview link is turned off,
 * so its share link is the only way to see it. Making it again for another
 * account changes the account and keeps when it was first made.
 */
export async function makeShowcase(
  db: D1Database,
  input: { siteId: string; account: ShowcaseFor; by: string; now?: Date }
): Promise<MakeShowcase> {
  const site = await db
    .prepare(
      `SELECT status, live_version AS liveVersion,
       (SELECT COUNT(*) FROM versions v WHERE v.site_id = sites.id) AS versions
       FROM sites WHERE id = ?1`
    )
    .bind(input.siteId)
    .first<{ status: string; liveVersion: number | null; versions: number }>();
  if (!site || site.status === 'deleted' || site.status === 'paused')
    return 'no-page';
  if (site.status !== 'unpublished' || site.liveVersion || site.versions > 0)
    return 'published';
  const removed = await db
    .prepare(
      `SELECT 1 AS yes FROM sites WHERE showcase_for = ?1
       AND showcase_removed_at IS NOT NULL
       UNION ALL SELECT 1 FROM showcase_takedowns
       WHERE account = ?1 AND cleared_at IS NULL LIMIT 1`
    )
    .bind(showcaseKey(input.account))
    .first<{ yes: number }>();
  if (removed) return 'removed-before';
  const { meta } = await db
    .prepare(
      `UPDATE sites SET showcase_for = ?2, showcase_by = ?3,
       showcase_ends_at = ?4, preview_token = NULL,
       showcase_made_at = coalesce(showcase_made_at, ?5),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND status = 'unpublished' AND live_version IS NULL`
    )
    .bind(
      input.siteId,
      showcaseKey(input.account),
      input.by,
      FOREVER,
      (input.now ?? new Date()).toISOString()
    )
    .run();
  if (meta.changes === 0) return 'published';
  // A showcase is seen only at its share links: its preview links end.
  await endPreviewLinks(db, input.siteId, input.now ?? new Date());
  return 'made';
}

/**
 * Turns a showcase back into an ordinary page: its share links stop working
 * at once. False when it wasn't a showcase.
 */
export async function endShowcase(
  db: D1Database,
  siteId: string
): Promise<boolean> {
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE sites SET showcase_for = NULL, showcase_by = NULL,
         showcase_ends_at = NULL, showcase_permanent = 0,
         showcase_made_at = NULL,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND showcase_for IS NOT NULL`
      )
      .bind(siteId),
    db.prepare('DELETE FROM showcase_links WHERE site_id = ?1').bind(siteId),
  ]);
  return update.meta.changes > 0;
}

/**
 * Whether a showcase opens at its share link now, as an SQL test on
 * `sites`, with the time now as parameter `?<at>`.
 */
const opens = (at: number) => `showcase_for IS NOT NULL
  AND status NOT IN ('paused', 'deleted')
  AND (showcase_permanent = 1 OR showcase_ends_at > ?${at})`;

/**
 * A new share link's token. Links don't end (FOREVER, owner, 10 Dec 2026),
 * so a showcase keeps one working link: making a new one turns the older
 * ones off in the same batch, and turnOffShowcaseLinks turns it off with no
 * new one. Null when the page isn't a showcase now, or it was removed,
 * paused or deleted. The token is kept beside its hash (migration 0039), so
 * the team can copy the link again (currentShowcaseLink) instead of making
 * a new one each time; visits are checked against the hash.
 */
export async function shareShowcase(
  db: D1Database,
  siteId: string,
  by: string,
  now = new Date()
): Promise<{
  token: string;
  endsAt: string;
  permanent: boolean;
  handle: string | null;
} | null> {
  const token = newShareCode();
  const at = now.toISOString();
  const [, inserted, site] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `DELETE FROM showcase_links WHERE site_id = ?1 AND EXISTS (
         SELECT 1 FROM sites WHERE id = ?1 AND ${opens(2)})`
      )
      .bind(siteId, at),
    db
      .prepare(
        `INSERT INTO showcase_links
         (token_hash, site_id, made_by, made_at, ends_at, token)
         SELECT ?1, id, ?3, ?4, ?5, ?6 FROM sites
         WHERE id = ?2 AND ${opens(4)}
         RETURNING ends_at AS endsAt`
      )
      .bind(await hashShareToken(token), siteId, by, at, FOREVER, token),
    db
      .prepare(
        `SELECT s.showcase_permanent AS permanent, h.handle FROM sites s
         LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.id = ?1`
      )
      .bind(siteId),
  ]);
  const endsAt = inserted.results[0]?.endsAt;
  const handle = site.results[0]?.handle;
  return typeof endsAt === 'string'
    ? {
        token,
        endsAt,
        permanent: Number(site.results[0]?.permanent) === 1,
        handle: typeof handle === 'string' ? handle : null,
      }
    : null;
}

/**
 * Turns off every share link of a showcase (owner, 10 Dec 2026: links don't
 * end, so the team needs a way to stop one). The page stays a showcase and
 * opens at no link until someone makes a new one. The number turned off;
 * 0 when there were none, or the page isn't a showcase.
 */
export async function turnOffShowcaseLinks(
  db: D1Database,
  siteId: string
): Promise<number> {
  const { meta } = await db
    .prepare(
      `DELETE FROM showcase_links WHERE site_id = ?1 AND EXISTS (
       SELECT 1 FROM sites WHERE id = ?1 AND showcase_for IS NOT NULL)`
    )
    .bind(siteId)
    .run();
  return meta.changes;
}

/** A showcase's newest share link that still works, to copy again. */
export interface CurrentLink {
  token: string;
  endsAt: string;
  permanent: boolean;
  /** The page's name on levuche.page, the first part of its link. */
  handle: string | null;
}

/**
 * The newest share link of a showcase that still works, or null for none
 * (or only links made before migration 0039, whose token wasn't kept).
 * Only while the page is still a showcase that opens at its links.
 */
export async function currentShowcaseLink(
  db: D1Database,
  siteId: string,
  now = new Date()
): Promise<CurrentLink | null> {
  const row = await db
    .prepare(
      `SELECT l.token, l.ends_at AS endsAt,
       s.showcase_permanent AS permanent, h.handle FROM showcase_links l
       JOIN sites s ON s.id = l.site_id
       LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE l.site_id = ?1 AND l.token IS NOT NULL AND l.ends_at > ?2
       AND s.showcase_for IS NOT NULL AND s.showcase_removed_at IS NULL
       AND s.status NOT IN ('paused', 'deleted')
       AND (s.showcase_permanent = 1 OR s.showcase_ends_at > ?2)
       ORDER BY l.made_at DESC LIMIT 1`
    )
    .bind(siteId, now.toISOString())
    .first<{
      token: string;
      endsAt: string;
      permanent: number;
      handle: string | null;
    }>();
  return row
    ? {
        token: row.token,
        endsAt: row.endsAt,
        permanent: row.permanent === 1,
        handle: row.handle,
      }
    : null;
}

/** What turning a showcase's Permanent on or off came to. */
export type SetPermanent =
  'permanent' | 'not-permanent' | 'not-changed' | 'claim-paying';

/**
 * Makes a showcase permanent, or ordinary again (owner, 9 Dec 2026). A
 * permanent showcase is an example the team keeps, linked from
 * levuche.com/showcases: nobody can claim or remove it from its link, which
 * may be shown in public. Turning it on also brings back one that had ended
 * (before showcases stopped ending). Turning it off turns its share links
 * off at once (owner, 10 Dec 2026: links don't end, so a link on a public
 * page would otherwise stay open for good); the team makes a new one to
 * send privately. Only a showcase that isn't paused, deleted or removed.
 *
 * Never made permanent while someone holds it at the checkout
 * ('claim-paying', app#739): their claim would end 'lost' after they paid.
 * A claimed page is no longer a showcase, so it can't be made permanent
 * either ('not-changed').
 */
export async function setShowcasePermanent(
  db: D1Database,
  siteId: string,
  permanent: boolean,
  now = new Date()
): Promise<SetPermanent> {
  const at = now.toISOString();
  if (permanent) {
    const paying = await db
      .prepare(
        `SELECT 1 AS one FROM showcase_claims
         WHERE site_id = ?1 AND status = 'paying' AND held_until > ?2 LIMIT 1`
      )
      .bind(siteId, at)
      .first<{ one: number }>();
    if (paying) return 'claim-paying';
  }
  const flip = db
    .prepare(
      `UPDATE sites SET showcase_permanent = ?2, showcase_ends_at = ?3,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND showcase_for IS NOT NULL
       AND showcase_removed_at IS NULL
       AND status NOT IN ('paused', 'deleted')
       AND showcase_permanent != ?2
       AND (?2 = 0 OR NOT EXISTS (SELECT 1 FROM showcase_claims c
         WHERE c.site_id = ?1 AND c.status = 'paying'
         AND c.held_until > ?4))`
    )
    .bind(siteId, permanent ? 1 : 0, FOREVER, at);
  // Links made before showcases stopped ending get no end either.
  const links = db
    .prepare(
      `UPDATE showcase_links SET ends_at = ?3 WHERE site_id = ?1
       AND ends_at > ?2 AND EXISTS (SELECT 1 FROM sites
         WHERE id = ?1 AND showcase_permanent = 1)`
    )
    .bind(siteId, at, FOREVER);
  const [update] = await db.batch(permanent ? [flip, links] : [flip]);
  if (update.meta.changes === 0) return 'not-changed';
  if (!permanent)
    await db
      .prepare(
        `DELETE FROM showcase_links WHERE site_id = ?1 AND EXISTS (
         SELECT 1 FROM sites WHERE id = ?1 AND showcase_permanent = 0)`
      )
      .bind(siteId)
      .run();
  return permanent ? 'permanent' : 'not-permanent';
}

/** What a share link opens. */
export interface SharedShowcase {
  siteId: string;
  /** The team's workspace the page is in until it's claimed. */
  workspaceId: string;
  handle: string;
  account: ShowcaseFor;
  /** When this link stops working: FOREVER, since links don't end. */
  linkEndsAt: string;
  /** A permanent showcase: an example, not claimable or removable. */
  permanent: boolean;
  draft: SiteSnapshot;
}

/**
 * The showcase behind a share link, for /showcase/<name>/<code> (or an
 * older /showcase/<token>), which anyone with the link can open. Null for
 * an unknown or ended link, and for a page that's no longer a showcase,
 * has ended, or is paused or deleted.
 */
export async function showcaseByToken(
  db: D1Database,
  token: string,
  now = new Date()
): Promise<SharedShowcase | null> {
  if (!isShowcaseLinkToken(token)) return null;
  const at = now.toISOString();
  const row = await db
    .prepare(
      `SELECT s.id, s.workspace_id AS workspaceId, h.handle,
       s.showcase_for AS showcaseFor, l.ends_at AS endsAt,
       s.showcase_permanent AS permanent
       FROM showcase_links l
       JOIN sites s ON s.id = l.site_id
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE l.token_hash = ?1 AND l.ends_at > ?2
       AND s.showcase_for IS NOT NULL
       AND (s.showcase_permanent = 1 OR s.showcase_ends_at > ?2)
       AND s.status NOT IN ('paused', 'deleted')`
    )
    .bind(await hashShareToken(token), at)
    .first<{
      id: string;
      workspaceId: string;
      handle: string;
      showcaseFor: string;
      endsAt: string;
      permanent: number;
    }>();
  const account = parseShowcaseKey(row?.showcaseFor ?? null);
  if (!row || !account) return null;
  const draft = await readDraft(db, row.id);
  return draft
    ? {
        siteId: row.id,
        workspaceId: row.workspaceId,
        handle: row.handle,
        account,
        linkEndsAt: row.endsAt,
        permanent: row.permanent === 1,
        draft,
      }
    : null;
}

/** One showcase, as the staff screen lists it. */
export interface ShowcaseRow {
  siteId: string;
  workspaceId: string;
  handle: string;
  account: ShowcaseFor | null;
  by: string | null;
  endsAt: string | null;
  status: string;
  /** Share links still working now. */
  openLinks: number;
  /** When the newest share link was made, or null for none yet. */
  lastShared: string | null;
  /** Kept for good as an example (setShowcasePermanent). */
  permanent: boolean;
}

/**
 * The kind of every section on a showcase's draft, in order. CROSS JOIN
 * keeps SQLite to this order: the few showcases, their pages, their
 * sections. On its own it read every section of every creator's page.
 */
const SHOWCASE_BLOCKS = `SELECT p.site_id AS siteId, b.type FROM sites s
  CROSS JOIN pages p ON p.site_id = s.id AND p.removed = 0
  CROSS JOIN blocks b ON b.page_id = p.id
  WHERE s.id IN (SELECT value FROM json_each(?1))
  AND s.showcase_for IS NOT NULL
  ORDER BY b.position`;

/**
 * The names of the sections each showcase's share link leaves out, by site.
 * It reads every section of the sites asked for, so the team's table asks
 * only for the rows it shows (#1508): the live database read about 13,500
 * rows for all of them each time.
 */
export async function showcaseLeftOut(
  db: D1Database,
  siteIds: readonly string[]
): Promise<Map<string, string[]>> {
  if (siteIds.length === 0) return new Map();
  const { results } = await db
    .prepare(SHOWCASE_BLOCKS)
    .bind(JSON.stringify(siteIds))
    .all<{ siteId: string; type: string }>();
  const bySite = new Map<string, { type: string }[]>();
  for (const one of results) {
    const types = bySite.get(one.siteId);
    if (types) types.push(one);
    else bySite.set(one.siteId, [one]);
  }
  return new Map(
    [...bySite].map(([siteId, types]) => [siteId, leftOutNames(types)])
  );
}

/** Every showcase, by address, for the staff screen. */
export async function showcases(
  db: D1Database,
  now = new Date()
): Promise<ShowcaseRow[]> {
  const at = now.toISOString();
  const sites = await db
    .prepare(
      `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle,
         s.showcase_for AS showcaseFor, s.showcase_by AS by,
         s.showcase_ends_at AS endsAt, s.status,
         s.showcase_permanent AS permanent,
         (SELECT COUNT(*) FROM showcase_links l
          WHERE l.site_id = s.id AND l.ends_at > ?1) AS openLinks,
         (SELECT max(made_at) FROM showcase_links l
          WHERE l.site_id = s.id) AS lastShared
         FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.showcase_for IS NOT NULL AND s.status != 'deleted'
         AND s.showcase_removed_at IS NULL
         ORDER BY h.handle`
    )
    .bind(at)
    .all<Record<string, unknown>>();
  return (
    sites.results as unknown as (Omit<ShowcaseRow, 'account' | 'permanent'> & {
      showcaseFor: string;
      permanent: number;
    })[]
  ).map(({ showcaseFor, permanent, ...row }) => ({
    ...row,
    permanent: permanent === 1,
    account: parseShowcaseKey(showcaseFor),
  }));
}

/** Who pressed Remove on a share link (owner, 9 Dec 2026). */
export interface Remover {
  /** Their Buildbase user id when signed in, team or not; else null. */
  userId: string | null;
  /** Signed in and on the Levuche team (isStaff). */
  team: boolean;
}

/** What a removal came to: its takedown, and an Undo token for the team. */
export interface Removed {
  takedownId: string;
  /** Only for a signed-in team member: works for UNDO_MINUTES, once. */
  undoToken: string | null;
  undoUntil: string | null;
}

/**
 * Takes a showcase down at the request of anyone holding a working share
 * link (#569): "Remove this page" on its banner, once they've confirmed.
 * It ends at once, every link with it, and its account isn't made a
 * showcase again while the takedown stands. Removing a page nobody asked
 * for costs nothing, so no proof is asked. The takedown records who
 * pressed it (owner, 9 Dec 2026): a signed-in team member's removal can be
 * undone by them for UNDO_MINUTES, or restored by the team later; anyone
 * else's stays (showcase-takedowns.ts). It also keeps the hash of the link
 * it came from, so that link can say the page was removed and bring it
 * back (bringBackFromLink). Null for a link that doesn't open
 * a showcase now, and for a permanent one: its link is public, so only
 * the team takes it down.
 */
export async function removeShowcase(
  db: D1Database,
  token: string,
  by: Remover,
  now = new Date()
): Promise<Removed | null> {
  const found = await showcaseByToken(db, token, now);
  if (!found || found.permanent) return null;
  const at = now.toISOString();
  const id = crypto.randomUUID();
  const team = by.team && Boolean(by.userId);
  const undoToken = team ? newShareToken() : null;
  const undoUntil = team ? minutesAfter(now, UNDO_MINUTES) : null;
  const [insert] = await db.batch([
    db
      .prepare(
        `INSERT INTO showcase_takedowns (id, site_id, account, removed_at,
         by_team, user_id, ends_before, undo_hash, undo_until, link_hash)
         SELECT ?1, id, showcase_for, ?3, ?4, ?5, showcase_ends_at, ?6, ?7, ?8
         FROM sites WHERE id = ?2 AND showcase_for IS NOT NULL
         AND showcase_permanent = 0 AND showcase_removed_at IS NULL
         AND status NOT IN ('paused', 'deleted')`
      )
      .bind(
        id,
        found.siteId,
        at,
        team ? 1 : 0,
        by.userId,
        undoToken ? await hashShareToken(undoToken) : null,
        undoUntil,
        await hashShareToken(token)
      ),
    db
      .prepare(
        `UPDATE sites SET showcase_removed_at = ?2, showcase_ends_at = ?2,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND EXISTS (
           SELECT 1 FROM showcase_takedowns WHERE id = ?3)`
      )
      .bind(found.siteId, at, id),
    db
      .prepare(
        `DELETE FROM showcase_links WHERE site_id = ?1 AND EXISTS (
           SELECT 1 FROM showcase_takedowns WHERE id = ?2)`
      )
      .bind(found.siteId, id),
    logTakedown(db, id, 'remove', by.userId, team, null, at),
  ]);
  return insert.meta.changes > 0
    ? { takedownId: id, undoToken, undoUntil }
    : null;
}

/** One line in the takedown log, written from its takedown row. */
export function logTakedown(
  db: D1Database,
  takedownId: string,
  action: 'remove' | 'undo' | 'restore' | 'override',
  userId: string | null,
  team: boolean,
  reason: string | null,
  at: string
) {
  return db
    .prepare(
      `INSERT INTO showcase_takedown_log
       (id, takedown_id, site_id, account, action, user_id, by_team, reason, at)
       SELECT ?2, id, site_id, account, ?3, ?4, ?5, ?6, ?7
       FROM showcase_takedowns WHERE id = ?1`
    )
    .bind(
      takedownId,
      crypto.randomUUID(),
      action,
      userId,
      team ? 1 : 0,
      reason,
      at
    );
}

/** One person's claim on a showcase (#566). */
export interface ShowcaseClaim {
  id: string;
  siteId: string;
  userId: string;
  /** The claimer's own workspace: the fee is bought on it, the page moves in. */
  workspaceId: string;
  fromWorkspaceId: string;
  status: 'paying' | 'claimed' | 'lost';
}

const CLAIM = `SELECT id, site_id AS siteId, user_id AS userId,
  workspace_id AS workspaceId, from_workspace_id AS fromWorkspaceId, status
  FROM showcase_claims`;

/** The person's claim on this showcase still at the checkout, if any. */
export async function openClaim(
  db: D1Database,
  siteId: string,
  userId: string
): Promise<ShowcaseClaim | null> {
  return db
    .prepare(
      `${CLAIM} WHERE site_id = ?1 AND user_id = ?2 AND status = 'paying'`
    )
    .bind(siteId, userId)
    .first<ShowcaseClaim>();
}

/** Records a claim as its checkout starts. */
export async function startClaim(
  db: D1Database,
  claim: Omit<ShowcaseClaim, 'id' | 'status'>,
  now = new Date()
): Promise<ShowcaseClaim | null> {
  const id = crypto.randomUUID();
  const at = now.toISOString();
  // Only while nobody else holds the page (one claimer at a time, #566).
  const { meta } = await db
    .prepare(
      `INSERT INTO showcase_claims
       (id, site_id, user_id, workspace_id, from_workspace_id, made_for,
        made_by, held_until)
       SELECT ?1, ?2, ?3, ?4, ?5, showcase_for, showcase_by, ?7
       FROM sites WHERE id = ?2 AND showcase_permanent = 0 AND NOT EXISTS (
         SELECT 1 FROM showcase_claims o WHERE o.site_id = ?2
         AND o.user_id != ?3 AND o.status = 'paying' AND o.held_until > ?6)`
    )
    .bind(
      id,
      claim.siteId,
      claim.userId,
      claim.workspaceId,
      claim.fromWorkspaceId,
      at,
      minutesAfter(now, CLAIM_HOLD_MINUTES)
    )
    .run();
  return meta.changes > 0 ? { ...claim, id, status: 'paying' } : null;
}

const minutesAfter = (now: Date, minutes: number) =>
  new Date(now.getTime() + minutes * 60_000).toISOString();

/**
 * When someone else's hold on this showcase ends, or null when nobody
 * else holds it: they started paying less than CLAIM_HOLD_MINUTES ago.
 */
export async function heldByOther(
  db: D1Database,
  siteId: string,
  userId: string,
  now = new Date()
): Promise<string | null> {
  const row = await db
    .prepare(
      `SELECT max(held_until) AS until FROM showcase_claims
       WHERE site_id = ?1 AND user_id != ?2 AND status = 'paying'
       AND held_until > ?3`
    )
    .bind(siteId, userId, now.toISOString())
    .first<{ until: string | null }>();
  return row?.until ?? null;
}

/** Renews the person's own hold; false when someone else holds it now. */
export async function renewHold(
  db: D1Database,
  claim: ShowcaseClaim,
  now = new Date()
): Promise<boolean> {
  const { meta } = await db
    .prepare(
      `UPDATE showcase_claims SET held_until = ?3
       WHERE id = ?1 AND status = 'paying' AND NOT EXISTS (
         SELECT 1 FROM showcase_claims o WHERE o.site_id = ?2
         AND o.id != ?1 AND o.status = 'paying' AND o.held_until > ?4)`
    )
    .bind(
      claim.id,
      claim.siteId,
      minutesAfter(now, CLAIM_HOLD_MINUTES),
      now.toISOString()
    )
    .run();
  return meta.changes > 0;
}

/** One claim, only for the person who made it. */
export async function claimOf(
  db: D1Database,
  id: string,
  userId: string
): Promise<ShowcaseClaim | null> {
  return db
    .prepare(`${CLAIM} WHERE id = ?1 AND user_id = ?2`)
    .bind(id, userId)
    .first<ShowcaseClaim>();
}

/** The person's claims still at the checkout, to finish once paid. */
export async function claimsPaying(
  db: D1Database,
  userId: string
): Promise<ShowcaseClaim[]> {
  return (
    await db
      .prepare(`${CLAIM} WHERE user_id = ?1 AND status = 'paying'`)
      .bind(userId)
      .all<ShowcaseClaim>()
  ).results;
}

/**
 * Moves a paid claim's page into the claimer's workspace (#567): a page's
 * data all hangs off its site id, so this is the site's workspace_id, in
 * one statement that only moves a page still waiting as a showcase. It
 * becomes an ordinary, unpublished page there, its share links end, its
 * badge takes the claimer's affiliate code as D1 keeps it (the claimer owns
 * their new workspace), the keys to the team's email tools and what waited
 * for them are deleted, as they open the team's accounts, and the claim is 'claimed'. When another claim got there first, or the page
 * was removed, paused or deleted meanwhile, the claim is 'lost' and the
 * team refunds it. Call only once Buildbase says the claim's workspace
 * holds the page fee. Safe to call again.
 */
export async function finishClaim(
  db: D1Database,
  claim: ShowcaseClaim
): Promise<'claimed' | 'lost'> {
  if (claim.status !== 'paying') return claim.status;
  const { meta } = await db
    .prepare(
      `UPDATE sites SET workspace_id = ?2, showcase_for = NULL,
       showcase_by = NULL, showcase_ends_at = NULL, preview_token = NULL,
       showcase_made_at = NULL,
       badge_ref = (SELECT code FROM affiliate_codes WHERE user_id = ?4),
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?1 AND workspace_id = ?3 AND showcase_for IS NOT NULL
       AND showcase_removed_at IS NULL AND showcase_permanent = 0
       AND status = 'unpublished'`
    )
    .bind(claim.siteId, claim.workspaceId, claim.fromWorkspaceId, claim.userId)
    .run();
  const status = meta.changes > 0 ? 'claimed' : 'lost';
  await db.batch([
    db
      .prepare(
        `UPDATE showcase_claims SET status = ?2,
         done_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND status = 'paying'`
      )
      .bind(claim.id, status),
    ...(status === 'claimed'
      ? [
          db
            .prepare('DELETE FROM showcase_links WHERE site_id = ?1')
            .bind(claim.siteId),
          db
            .prepare('DELETE FROM email_tool_sends WHERE site_id = ?1')
            .bind(claim.siteId),
          db
            .prepare('DELETE FROM email_tools WHERE site_id = ?1')
            .bind(claim.siteId),
        ]
      : []),
  ]);
  return status;
}

/** A claim as the staff screen lists it. */
export interface ClaimRow extends ShowcaseClaim {
  handle: string | null;
  createdAt: string;
  doneAt: string | null;
}

/** The latest claims, newest first, for the staff screen. */
export async function recentClaims(
  db: D1Database,
  limit = 30
): Promise<ClaimRow[]> {
  return (
    await db
      .prepare(
        `SELECT c.id, c.site_id AS siteId, c.user_id AS userId,
         c.workspace_id AS workspaceId, c.from_workspace_id AS fromWorkspaceId,
         c.status, c.created_at AS createdAt, c.done_at AS doneAt, h.handle
         FROM showcase_claims c
         LEFT JOIN handles h ON h.site_id = c.site_id AND h.kind = 'site'
         ORDER BY c.created_at DESC LIMIT ?1`
      )
      .bind(limit)
      .all<ClaimRow>()
  ).results;
}

/** A showcase as the team's table lists it: one now, or one claimed. */
export interface ShowcaseListRow {
  siteId: string;
  workspaceId: string;
  handle: string | null;
  account: ShowcaseFor | null;
  by: string | null;
  endsAt: string | null;
  status: string;
  removedAt: string | null;
  /**
   * Who removed it, while a takedown stands: true for a signed-in team
   * member (the team can restore it), false for anyone else (only an
   * admin can override), null when it isn't removed.
   */
  removedByTeam: boolean | null;
  openLinks: number;
  lastShared: string | null;
  /** When it was made a showcase (migration 0041), or null if not known. */
  madeAt: string | null;
  /**
   * The newest working share link, kept so the team can copy it again;
   * null when none works or only older ones (before 0039) do.
   */
  link: { token: string; endsAt: string } | null;
  /** Kept for good as an example (setShowcasePermanent). */
  permanent: boolean;
  /** Claims at the checkout now, and paid ones that lost (refund them). */
  paying: number;
  lost: number;
  /** The claim that moved the page, if one did. */
  claim: {
    id: string;
    userId: string;
    doneAt: string | null;
    fromWorkspaceId: string;
  } | null;
}

/**
 * Every showcase for the team's table (#564): those that are showcases
 * now, removed ones, and pages that were claimed, newest first. Deleted
 * pages are left out.
 */
export async function showcaseList(
  db: D1Database,
  now = new Date()
): Promise<ShowcaseListRow[]> {
  const at = now.toISOString();
  const [current, claimed] = await db.batch<Record<string, unknown>>([
    db
      .prepare(
        `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle,
         s.showcase_for AS showcaseFor, s.showcase_by AS by,
         s.showcase_ends_at AS endsAt, s.status,
         s.showcase_made_at AS madeAt,
         s.showcase_removed_at AS removedAt,
         (SELECT t.by_team FROM showcase_takedowns t
          WHERE t.site_id = s.id AND t.cleared_at IS NULL
          ORDER BY t.removed_at DESC LIMIT 1) AS removedByTeam,
         s.showcase_permanent AS permanent,
         (SELECT COUNT(*) FROM showcase_links l
          WHERE l.site_id = s.id AND l.ends_at > ?1) AS openLinks,
         (SELECT max(made_at) FROM showcase_links l
          WHERE l.site_id = s.id) AS lastShared,
         (SELECT l.token FROM showcase_links l
          WHERE l.site_id = s.id AND l.ends_at > ?1 AND l.token IS NOT NULL
          ORDER BY l.made_at DESC LIMIT 1) AS linkToken,
         (SELECT l.ends_at FROM showcase_links l
          WHERE l.site_id = s.id AND l.ends_at > ?1 AND l.token IS NOT NULL
          ORDER BY l.made_at DESC LIMIT 1) AS linkEndsAt,
         (SELECT COUNT(*) FROM showcase_claims c
          WHERE c.site_id = s.id AND c.status = 'paying') AS paying,
         (SELECT COUNT(*) FROM showcase_claims c
          WHERE c.site_id = s.id AND c.status = 'lost') AS lost
         FROM sites s
         LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.showcase_for IS NOT NULL AND s.status != 'deleted'`
      )
      .bind(at),
    db.prepare(
      `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle,
       c.made_for AS showcaseFor, c.made_by AS by, s.status,
       c.id AS claimId, c.user_id AS userId, c.done_at AS doneAt,
       c.from_workspace_id AS fromWorkspaceId,
       (SELECT COUNT(*) FROM showcase_claims o
        WHERE o.site_id = s.id AND o.status = 'lost') AS lost
       FROM showcase_claims c
       JOIN sites s ON s.id = c.site_id
       LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE c.status = 'claimed' AND s.status != 'deleted'`
    ),
  ]);
  type Row = Record<string, string | number | null>;
  const text = (value: unknown) => (value == null ? null : String(value));
  const rows: ShowcaseListRow[] = [
    ...(current.results as Row[]).map((row) => ({
      siteId: String(row.siteId),
      workspaceId: String(row.workspaceId),
      handle: text(row.handle),
      account: row.showcaseFor
        ? parseShowcaseKey(String(row.showcaseFor))
        : null,
      by: text(row.by),
      endsAt: text(row.endsAt),
      status: String(row.status),
      removedAt: text(row.removedAt),
      removedByTeam: row.removedAt ? Number(row.removedByTeam) === 1 : null,
      openLinks: Number(row.openLinks),
      lastShared: text(row.lastShared),
      madeAt: text(row.madeAt),
      link:
        row.linkToken && row.linkEndsAt
          ? { token: String(row.linkToken), endsAt: String(row.linkEndsAt) }
          : null,
      permanent: Number(row.permanent) === 1,
      paying: Number(row.paying),
      lost: Number(row.lost),
      claim: null,
    })),
    ...(claimed.results as Row[]).map((row) => ({
      siteId: String(row.siteId),
      workspaceId: String(row.workspaceId),
      handle: text(row.handle),
      account: row.showcaseFor
        ? parseShowcaseKey(String(row.showcaseFor))
        : null,
      by: text(row.by),
      endsAt: null,
      status: String(row.status),
      removedAt: null,
      removedByTeam: null,
      openLinks: 0,
      lastShared: null,
      madeAt: null,
      link: null,
      permanent: false,
      paying: 0,
      lost: Number(row.lost),
      claim: {
        id: String(row.claimId),
        userId: String(row.userId),
        doneAt: text(row.doneAt),
        fromWorkspaceId: String(row.fromWorkspaceId),
      },
    })),
  ];
  // Newest activity first: claimed, removed, last shared, or made.
  const when = (row: ShowcaseListRow) =>
    row.claim?.doneAt ??
    row.removedAt ??
    [row.lastShared ?? '', row.madeAt ?? ''].sort().at(-1) ??
    '';
  return rows.sort((a, b) => when(b).localeCompare(when(a)));
}

/**
 * The showcase behind a share link when it can be claimed (#566): as
 * showcaseByToken, but null for a permanent one, which is an example the
 * team keeps and nobody claims while it's permanent.
 */
export async function claimableShowcase(
  db: D1Database,
  token: string,
  now = new Date()
): Promise<SharedShowcase | null> {
  const found = await showcaseByToken(db, token, now);
  return found && !found.permanent ? found : null;
}

/** A page that could be made a showcase, for the team's screen. */
export interface ShowcaseCandidate {
  siteId: string;
  workspaceId: string;
  handle: string;
  createdAt: string;
}

/**
 * The pages in `workspaceIds` (the signed-in team member's own) that could
 * be made a showcase but aren't one: never published, not paused or
 * deleted, and not a showcase now or before (owner, 9 Dec 2026: a page
 * made for a showcase didn't show on the team's screen until "Make it a
 * showcase" was pressed). Newest first.
 */
export async function showcaseCandidates(
  db: D1Database,
  workspaceIds: readonly string[]
): Promise<ShowcaseCandidate[]> {
  if (workspaceIds.length === 0) return [];
  return (
    await db
      .prepare(
        `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle,
         s.created_at AS createdAt
         FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.workspace_id IN (SELECT value FROM json_each(?1))
         AND s.showcase_for IS NULL AND s.showcase_removed_at IS NULL
         AND s.status = 'unpublished' AND s.live_version IS NULL
         AND NOT EXISTS (SELECT 1 FROM versions v WHERE v.site_id = s.id)
         AND NOT EXISTS (SELECT 1 FROM showcase_claims c WHERE c.site_id = s.id)
         ORDER BY s.created_at DESC`
      )
      .bind(JSON.stringify(workspaceIds))
      .all<ShowcaseCandidate>()
  ).results;
}

/**
 * A permanent showcase by its address (owner, 9 Dec 2026), as a share link
 * would open it: it shows at its address on levuche.page, so its handle is
 * no secret. Null for any page that isn't a permanent showcase now.
 */
export async function permanentShowcaseByHandle(
  db: D1Database,
  handle: string
): Promise<SharedShowcase | null> {
  const row = await db
    .prepare(
      `SELECT s.id, s.workspace_id AS workspaceId, h.handle,
       s.showcase_for AS showcaseFor
       FROM handles h JOIN sites s ON s.id = h.site_id
       WHERE h.handle = ?1 AND h.kind = 'site'
       AND s.showcase_for IS NOT NULL AND s.showcase_permanent = 1
       AND s.showcase_removed_at IS NULL
       AND s.status NOT IN ('paused', 'deleted')`
    )
    .bind(handle.trim().toLowerCase())
    .first<{
      id: string;
      workspaceId: string;
      handle: string;
      showcaseFor: string;
    }>();
  const account = parseShowcaseKey(row?.showcaseFor ?? null);
  if (!row || !account) return null;
  const draft = await readDraft(db, row.id);
  return draft
    ? {
        siteId: row.id,
        workspaceId: row.workspaceId,
        handle: row.handle,
        account,
        linkEndsAt: FOREVER,
        permanent: true,
        draft,
      }
    : null;
}
