/*
 * Leads, phase 2 (owner's plan, 10 Dec 2026): a lead's Levuche page, its
 * showcase and its share links. A lead is linked to one page
 * (leads.site_id, one lead per page by a unique index). The showcase, its
 * share links and its claim stay where the showcase system keeps them
 * (sites, showcase_links, showcase_claims, showcase-store.ts): this file
 * reads them for the lead and writes the lead's history, so nothing is
 * kept twice.
 *
 * Claimed and expired are never typed: syncLeadShowcases sets them from
 * the showcase (plan B7, B8), as the system. A lead marked do not contact
 * gets no page, showcase or share link, by hand or by agent (B9), and
 * doNotContactFor tells the showcase screens and tools the same.
 */
import type { D1Database } from '@cloudflare/workers-types';
import {
  clip,
  event,
  overWriteLimit,
  type Lead,
  type LeadMatch,
} from './lead-store.ts';
import { cleanText, LIMITS, type LeadActor, type LeadStatus } from './leads.ts';
import { tellTeamLeadMoved } from './team-slack.ts';
import {
  parseShowcaseKey,
  showcaseKey,
  showcaseName,
  showcaseProfile,
  showcaseState,
  type ShowcaseFor,
  type ShowcaseState,
} from './showcase.ts';
import {
  currentShowcaseLink,
  makeShowcase,
  shareShowcase,
  type CurrentLink,
  type MakeShowcase,
} from './showcase-store.ts';

/** Levuche itself, for the moves that come from the showcase. */
export const SYSTEM_ACTOR: LeadActor = { userId: 'system', via: 'system' };

/**
 * Share links one team member (with their agents) may make in ten minutes
 * (plan C8): a runaway agent stops there, with a clear message.
 */
export const LINKS_PER_TEN_MINUTES = 10;

/** The statuses a linked page moves a lead on from (plan C1). */
const BEFORE_PAGE: readonly LeadStatus[] = ['researched', 'qualified'];

/** The statuses a showcase's end moves a lead to expired from (plan B8). */
const CAN_EXPIRE: readonly LeadStatus[] = [
  'showcase_ready',
  'messaged',
  'replied',
];

/** A lead's page as the lead screen and the API show it. */
export interface LeadPage {
  siteId: string;
  /** For the editor's address, /sites/<workspaceId>/edit. */
  workspaceId: string | null;
  handle: string | null;
  /** Deleted, or gone from the database: shown as missing (plan C10). */
  missing: boolean;
  status: string | null;
  showcase: {
    account: ShowcaseFor;
    name: string;
    profile: string;
    state: ShowcaseState;
    endsAt: string | null;
    permanent: boolean;
  } | null;
  /** Ever claimed by the creator (the showcase is gone from the page then). */
  claimed: boolean;
  /** The working share link that ends last, only when asked for. */
  link: CurrentLink | null;
  /** When the newest share link ended, when none works now. */
  lastLinkEndedAt: string | null;
  tested: { at: string; by: string | null; notes: string | null } | null;
}

interface PageRow {
  id: string;
  workspaceId: string;
  status: string;
  showcaseFor: string | null;
  endsAt: string | null;
  removedAt: string | null;
  permanent: number;
  handle: string | null;
  claimed: number;
  paying: number;
  openLinks: number;
  lastLinkEndedAt: string | null;
}

/**
 * The lead's page, showcase and share link, or null when no page is
 * linked. The share link's token is read only when `withLink`: it is shown
 * when one lead is opened, never in lists (plan C9).
 */
export async function leadPage(
  db: D1Database,
  lead: Pick<Lead, 'siteId'> & {
    showcaseTestedAt?: string | null;
    showcaseTestedBy?: string | null;
    showcaseTestNotes?: string | null;
  },
  { withLink = false, at = new Date() } = {}
): Promise<LeadPage | null> {
  if (!lead.siteId) return null;
  const now = at.toISOString();
  const row = await db
    .prepare(
      `SELECT s.id, s.workspace_id AS workspaceId, s.status,
       s.showcase_for AS showcaseFor, s.showcase_ends_at AS endsAt,
       s.showcase_removed_at AS removedAt, s.showcase_permanent AS permanent,
       (SELECT h.handle FROM handles h WHERE h.site_id = s.id
         AND h.kind = 'site' LIMIT 1) AS handle,
       (SELECT COUNT(*) FROM showcase_claims c WHERE c.site_id = s.id
         AND c.status = 'claimed') AS claimed,
       (SELECT COUNT(*) FROM showcase_claims c WHERE c.site_id = s.id
         AND c.status = 'paying') AS paying,
       (SELECT COUNT(*) FROM showcase_links l WHERE l.site_id = s.id
         AND l.ends_at > ?2) AS openLinks,
       (SELECT max(l.ends_at) FROM showcase_links l WHERE l.site_id = s.id
         AND l.ends_at <= ?2) AS lastLinkEndedAt
       FROM sites s WHERE s.id = ?1`
    )
    .bind(lead.siteId, now)
    .first<PageRow>();
  const tested = lead.showcaseTestedAt
    ? {
        at: lead.showcaseTestedAt,
        by: lead.showcaseTestedBy ?? null,
        notes: lead.showcaseTestNotes ?? null,
      }
    : null;
  if (!row || row.status === 'deleted')
    return {
      siteId: lead.siteId,
      workspaceId: row?.workspaceId ?? null,
      handle: row?.handle ?? null,
      missing: true,
      status: row?.status ?? null,
      showcase: null,
      claimed: false,
      link: null,
      lastLinkEndedAt: null,
      tested,
    };
  const account = parseShowcaseKey(row.showcaseFor);
  const showcase = account
    ? {
        account,
        name: showcaseName(account),
        profile: showcaseProfile(account),
        state: showcaseState(
          {
            claim: row.claimed > 0 ? true : null,
            removedAt: row.removedAt,
            status: row.status,
            endsAt: row.endsAt,
            paying: row.paying,
            openLinks: row.openLinks,
            permanent: row.permanent === 1,
          },
          now
        ),
        endsAt: row.endsAt,
        permanent: row.permanent === 1,
      }
    : null;
  const link =
    withLink && showcase ? await currentShowcaseLink(db, row.id, at) : null;
  return {
    siteId: row.id,
    workspaceId: row.workspaceId,
    handle: row.handle,
    missing: false,
    status: row.status,
    showcase,
    claimed: row.claimed > 0,
    link,
    lastLinkEndedAt: row.openLinks > 0 ? null : row.lastLinkEndedAt,
    tested,
  };
}

/** The test columns, read with the lead for leadPage. */
export async function leadTest(db: D1Database, leadId: string) {
  return db
    .prepare(
      `SELECT site_id AS siteId, showcase_tested_at AS showcaseTestedAt,
       showcase_tested_by AS showcaseTestedBy,
       showcase_test_notes AS showcaseTestNotes FROM leads WHERE id = ?1`
    )
    .bind(leadId)
    .first<{
      siteId: string | null;
      showcaseTestedAt: string | null;
      showcaseTestedBy: string | null;
      showcaseTestNotes: string | null;
    }>();
}

/** A page's id from its levuche.page address, or null. */
export async function siteIdOfHandle(
  db: D1Database,
  handle: string
): Promise<string | null> {
  const typed = handle
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^levuche\.page\//, '')
    .replace(/\.levuche\.page.*$/, '')
    .replace(/\/.*$/, '');
  if (!typed) return null;
  const row = await db
    .prepare(
      `SELECT site_id AS siteId FROM handles WHERE handle = ?1 AND kind = 'site'`
    )
    .bind(typed)
    .first<{ siteId: string }>();
  return row?.siteId ?? null;
}

/** A page's id from its workspace id (what agents call site_id). */
export async function siteIdOfWorkspace(
  db: D1Database,
  workspaceId: string
): Promise<string | null> {
  const row = await db
    .prepare('SELECT id FROM sites WHERE workspace_id = ?1')
    .bind(workspaceId)
    .first<{ id: string }>();
  return row?.id ?? null;
}

type LeadRow = {
  id: string;
  status: LeadStatus;
  siteId: string | null;
  name: string;
};

async function leadRow(db: D1Database, id: string) {
  return db
    .prepare(
      'SELECT id, status, site_id AS siteId, display_name AS name FROM leads WHERE id = ?1'
    )
    .bind(id)
    .first<LeadRow>();
}

export type LinkSite =
  | { ok: true; changed: boolean; status: LeadStatus }
  | { ok: false; kind: 'not-found' }
  | { ok: false; kind: 'locked' }
  | { ok: false; kind: 'no-site' }
  /** The page is another lead's (plan C3): never on two leads. */
  | {
      ok: false;
      kind: 'taken';
      lead: Pick<LeadMatch, 'leadId' | 'displayName'>;
    }
  /** The lead has another page: unlink that one first. */
  | { ok: false; kind: 'has-site' }
  | { ok: false; kind: 'limited' };

/**
 * Links a page to a lead (plan C1, C2). A lead still at researched or
 * qualified moves to page_created. A page already on another lead is
 * refused, naming that lead (C3); so is a deleted page, and a lead marked
 * do not contact (B9).
 */
export async function linkLeadSite(
  db: D1Database,
  leadId: string,
  siteId: string,
  actor: LeadActor
): Promise<LinkSite> {
  const lead = await leadRow(db, leadId);
  if (!lead) return { ok: false, kind: 'not-found' };
  if (lead.status === 'do_not_contact') return { ok: false, kind: 'locked' };
  const site = await db
    .prepare(
      `SELECT s.status, (SELECT h.handle FROM handles h WHERE h.site_id = s.id
       AND h.kind = 'site' LIMIT 1) AS handle FROM sites s WHERE s.id = ?1`
    )
    .bind(siteId)
    .first<{ status: string; handle: string | null }>();
  if (!site || site.status === 'deleted') return { ok: false, kind: 'no-site' };
  if (lead.siteId === siteId)
    return { ok: true, changed: false, status: lead.status };
  const other = await db
    .prepare(
      'SELECT id AS leadId, display_name AS displayName FROM leads WHERE site_id = ?1'
    )
    .bind(siteId)
    .first<{ leadId: string; displayName: string }>();
  if (other) return { ok: false, kind: 'taken', lead: other };
  if (lead.siteId) return { ok: false, kind: 'has-site' };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = new Date().toISOString();
  const moves = BEFORE_PAGE.includes(lead.status);
  try {
    const [update] = await db.batch([
      db
        .prepare(
          `UPDATE leads SET site_id = ?2, updated_at = ?3,
           status = CASE WHEN status IN ('researched', 'qualified')
             THEN 'page_created' ELSE status END
           WHERE id = ?1 AND site_id IS NULL AND status = ?4`
        )
        .bind(leadId, siteId, at, lead.status),
      db
        .prepare(
          `INSERT INTO lead_events (id, lead_id, type, to_value, user_id, via,
           client_id) SELECT ?1, ?2, 'site_linked', ?3, ?4, ?5, ?6
           WHERE changes() > 0`
        )
        .bind(
          crypto.randomUUID(),
          leadId,
          clip(site.handle ?? siteId),
          actor.userId,
          actor.via,
          actor.via === 'agent' ? (actor.clientId ?? null) : null
        ),
      ...(moves
        ? [
            db
              .prepare(
                `INSERT INTO lead_events (id, lead_id, type, from_value,
                 to_value, user_id, via, client_id, note)
                 SELECT ?1, ?2, 'status', ?3, 'page_created', ?4, ?5, ?6,
                 'Page linked' WHERE EXISTS (SELECT 1 FROM leads
                 WHERE id = ?2 AND site_id = ?7 AND status = 'page_created')`
              )
              .bind(
                crypto.randomUUID(),
                leadId,
                lead.status,
                actor.userId,
                actor.via,
                actor.via === 'agent' ? (actor.clientId ?? null) : null,
                siteId
              ),
          ]
        : []),
    ]);
    if (!update.meta.changes) {
      const again = await leadRow(db, leadId);
      if (again?.siteId === siteId)
        return { ok: true, changed: false, status: again.status };
      return { ok: false, kind: again?.siteId ? 'has-site' : 'not-found' };
    }
  } catch (error) {
    // The unique index on leads.site_id: another lead got it first.
    if (/UNIQUE/i.test(String(error))) {
      const taken = await db
        .prepare(
          'SELECT id AS leadId, display_name AS displayName FROM leads WHERE site_id = ?1'
        )
        .bind(siteId)
        .first<{ leadId: string; displayName: string }>();
      if (taken) return { ok: false, kind: 'taken', lead: taken };
    }
    throw error;
  }
  if (moves)
    await tellTeamLeadMoved({
      leadId,
      name: lead.name,
      from: lead.status,
      to: 'page_created',
      actor,
      note: 'Page linked',
    });
  return {
    ok: true,
    changed: true,
    status: moves ? 'page_created' : lead.status,
  };
}

/** Takes the page off a lead; the page itself stays as it is. */
export async function unlinkLeadSite(
  db: D1Database,
  leadId: string,
  actor: LeadActor
): Promise<
  | { ok: true; changed: boolean }
  | { ok: false; kind: 'not-found' | 'locked' | 'limited' }
> {
  const lead = await leadRow(db, leadId);
  if (!lead) return { ok: false, kind: 'not-found' };
  if (lead.status === 'do_not_contact') return { ok: false, kind: 'locked' };
  if (!lead.siteId) return { ok: true, changed: false };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE leads SET site_id = NULL, showcase_tested_at = NULL,
         showcase_tested_by = NULL, showcase_test_notes = NULL,
         updated_at = ?3 WHERE id = ?1 AND site_id = ?2`
      )
      .bind(leadId, lead.siteId, new Date().toISOString()),
    event(db, leadId, actor, 'site_unlinked', { from: lead.siteId }),
  ]);
  return { ok: true, changed: update.meta.changes > 0 };
}

/** The lead's linked page, refusing as the showcase steps all do. */
async function linkedSite(
  db: D1Database,
  leadId: string
): Promise<
  | { ok: true; lead: LeadRow; siteId: string }
  | { ok: false; kind: 'not-found' | 'locked' | 'no-page' }
> {
  const lead = await leadRow(db, leadId);
  if (!lead) return { ok: false, kind: 'not-found' };
  if (lead.status === 'do_not_contact') return { ok: false, kind: 'locked' };
  if (!lead.siteId) return { ok: false, kind: 'no-page' };
  const site = await db
    .prepare('SELECT status FROM sites WHERE id = ?1')
    .bind(lead.siteId)
    .first<{ status: string }>();
  if (!site || site.status === 'deleted') return { ok: false, kind: 'no-page' };
  return { ok: true, lead, siteId: lead.siteId };
}

export type LeadShowcase =
  | { ok: true; account: ShowcaseFor }
  | { ok: false; kind: 'not-found' | 'locked' | 'no-page' | 'limited' }
  /** No account given and the lead has none to use. */
  | { ok: false; kind: 'no-account' }
  /** The account given is another lead's. */
  | {
      ok: false;
      kind: 'other-lead';
      lead: Pick<LeadMatch, 'leadId' | 'displayName'>;
    }
  | { ok: false; kind: 'not-made'; why: Exclude<MakeShowcase, 'made'> };

/**
 * Makes the lead's page a showcase (plan C4) for an account on any
 * platform: the one given, or else the lead's primary account. An account
 * that is another lead's is refused, so a showcase never speaks to the
 * wrong person.
 */
export async function makeLeadShowcase(
  db: D1Database,
  leadId: string,
  account: ShowcaseFor | null,
  actor: LeadActor
): Promise<LeadShowcase> {
  const linked = await linkedSite(db, leadId);
  if (!linked.ok) return linked;
  let chosen = account;
  if (chosen) {
    const owner = await db
      .prepare(
        `SELECT l.id AS leadId, l.display_name AS displayName FROM lead_accounts a
         JOIN leads l ON l.id = a.lead_id WHERE a.platform = ?1 AND a.handle = ?2`
      )
      .bind(chosen.platform, chosen.handle)
      .first<{ leadId: string; displayName: string }>();
    if (owner && owner.leadId !== leadId)
      return { ok: false, kind: 'other-lead', lead: owner };
  } else {
    const primary = await db
      .prepare(
        `SELECT platform, handle FROM lead_accounts WHERE lead_id = ?1
         ORDER BY is_primary DESC, created_at LIMIT 1`
      )
      .bind(leadId)
      .first<ShowcaseFor>();
    chosen = primary ? parseShowcaseKey(showcaseKey(primary)) : null;
    if (!chosen) return { ok: false, kind: 'no-account' };
  }
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const made = await makeShowcase(db, {
    siteId: linked.siteId,
    account: chosen,
    by: actor.userId,
  });
  if (made !== 'made') return { ok: false, kind: 'not-made', why: made };
  await event(db, leadId, actor, 'showcase_made', {
    to: showcaseName(chosen),
  }).run();
  return { ok: true, account: chosen };
}

/**
 * Records the team's check of the showcase on a phone, a tablet and a
 * computer, with a note such as "email card hidden" (plan C5).
 */
export async function recordShowcaseTest(
  db: D1Database,
  leadId: string,
  notes: unknown,
  actor: LeadActor
): Promise<
  | { ok: true; testedAt: string }
  | { ok: false; kind: 'not-found' | 'locked' | 'no-page' | 'limited' }
  | { ok: false; kind: 'invalid'; problem: string }
> {
  const text = cleanText(notes, true);
  if (text && text.length > LIMITS.notes)
    return {
      ok: false,
      kind: 'invalid',
      problem: `Keep the note under ${LIMITS.notes} characters.`,
    };
  const linked = await linkedSite(db, leadId);
  if (!linked.ok) return linked;
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const at = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `UPDATE leads SET showcase_tested_at = ?2, showcase_tested_by = ?3,
         showcase_test_notes = ?4, updated_at = ?2 WHERE id = ?1`
      )
      .bind(leadId, at, actor.userId, text),
    event(db, leadId, actor, 'showcase_tested', {
      note: text ?? 'Checked on a phone, a tablet and a computer',
    }),
  ]);
  return { ok: true, testedAt: at };
}

/**
 * True when this person (with their agents) made too many links lately.
 * A new link deletes the showcase's older one (links don't end, migration
 * 0041), so showcase_links alone can't count a runaway making links on one
 * page: a lead's links are counted in its append-only history instead, and
 * showcase_links only for pages not linked to a lead.
 */
export async function tooManyLinks(
  db: D1Database,
  userId: string,
  at = new Date()
): Promise<boolean> {
  const since = new Date(at.getTime() - 10 * 60_000).toISOString();
  const row = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM lead_events WHERE user_id = ?1
         AND type = 'share_link_made' AND at > ?2)
       + (SELECT COUNT(*) FROM showcase_links k WHERE k.made_by = ?1
         AND k.made_at > ?2
         AND NOT EXISTS (SELECT 1 FROM leads l WHERE l.site_id = k.site_id))
       AS n`
    )
    .bind(userId, since)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= LINKS_PER_TEN_MINUTES;
}

export type LeadLink =
  | { ok: true; link: CurrentLink; madeNow: boolean }
  | { ok: false; kind: 'not-found' | 'locked' | 'no-page' | 'limited' }
  /** The page isn't a showcase now, or it has ended or is paused. */
  | { ok: false; kind: 'no-showcase' }
  /** Too many links made lately (plan C8). */
  | { ok: false; kind: 'too-many-links' };

/**
 * The lead's working share link, or a fresh one when none works or when
 * `fresh` (plan C6, C7). Links stay in showcase_links, as every share link
 * does; the lead's history notes that one was made, never its token.
 */
export async function leadShareLink(
  db: D1Database,
  leadId: string,
  actor: LeadActor,
  { fresh = false } = {}
): Promise<LeadLink> {
  const linked = await linkedSite(db, leadId);
  if (!linked.ok) return linked;
  if (!fresh) {
    const kept = await currentShowcaseLink(db, linked.siteId);
    if (kept) return { ok: true, link: kept, madeNow: false };
  }
  if (await tooManyLinks(db, actor.userId))
    return { ok: false, kind: 'too-many-links' };
  if (await overWriteLimit(db, actor.userId))
    return { ok: false, kind: 'limited' };
  const made = await shareShowcase(db, linked.siteId, actor.userId);
  if (!made) return { ok: false, kind: 'no-showcase' };
  await event(db, leadId, actor, 'share_link_made', {
    note: made.permanent
      ? 'Works for good'
      : 'Works until turned off or replaced',
  }).run();
  return { ok: true, link: made, madeNow: true };
}

/** A lead marked do not contact that a page or an account belongs to. */
export interface Blocked {
  leadId: string;
  displayName: string;
  reason: string | null;
}

/**
 * The do-not-contact lead a page is linked to, or an account belongs to
 * (plan B9): the showcase screens and tools refuse to make a showcase or a
 * share link for it, now and in future research.
 */
export async function doNotContactFor(
  db: D1Database,
  of: { siteId?: string | null; account?: ShowcaseFor | null }
): Promise<Blocked | null> {
  if (of.siteId) {
    const bySite = await db
      .prepare(
        `SELECT id AS leadId, display_name AS displayName,
         status_reason AS reason FROM leads
         WHERE site_id = ?1 AND status = 'do_not_contact'`
      )
      .bind(of.siteId)
      .first<Blocked>();
    if (bySite) return bySite;
  }
  if (of.account) {
    const byAccount = await db
      .prepare(
        `SELECT l.id AS leadId, l.display_name AS displayName,
         l.status_reason AS reason FROM lead_accounts a
         JOIN leads l ON l.id = a.lead_id
         WHERE a.platform = ?1 AND a.handle = ?2 AND l.status = 'do_not_contact'`
      )
      .bind(of.account.platform, of.account.handle)
      .first<Blocked>();
    if (byAccount) return byAccount;
  }
  return null;
}

/** The lead a page is linked to, if any. */
export async function leadOfSite(
  db: D1Database,
  siteId: string
): Promise<{ id: string; displayName: string; status: LeadStatus } | null> {
  return db
    .prepare(
      'SELECT id, display_name AS displayName, status FROM leads WHERE site_id = ?1'
    )
    .bind(siteId)
    .first<{ id: string; displayName: string; status: LeadStatus }>();
}

/**
 * Sets claimed and expired from the showcases themselves (plan B7, B8), as
 * the system: a lead whose page a creator claimed is claimed (unless it is
 * do not contact, which stays); a lead whose showcase ended unclaimed,
 * while it waited at showcase_ready, messaged or replied, is expired.
 * Each change goes in the lead's history. Called when the team opens the
 * leads, by the API and tools, and when a claim completes, so the lead
 * shows it without anyone typing it. Answers how many leads moved.
 */
export async function syncLeadShowcases(
  db: D1Database,
  at = new Date()
): Promise<number> {
  const now = at.toISOString();
  const { results } = await db
    .prepare(
      `SELECT l.id, l.status, l.display_name AS name,
       CASE WHEN EXISTS (SELECT 1 FROM showcase_claims c
         WHERE c.site_id = l.site_id AND c.status = 'claimed')
         THEN 'claimed' ELSE 'expired' END AS next
       FROM leads l JOIN sites s ON s.id = l.site_id
       WHERE (
         l.status NOT IN ('claimed', 'do_not_contact') AND EXISTS (
           SELECT 1 FROM showcase_claims c
           WHERE c.site_id = l.site_id AND c.status = 'claimed')
       ) OR (
         l.status IN ('showcase_ready', 'messaged', 'replied')
         AND s.showcase_for IS NOT NULL AND s.showcase_permanent = 0
         AND s.showcase_ends_at IS NOT NULL AND s.showcase_ends_at <= ?1
         AND NOT EXISTS (SELECT 1 FROM showcase_claims c
           WHERE c.site_id = l.site_id AND c.status = 'claimed')
       )
       LIMIT 200`
    )
    .bind(now)
    .all<{
      id: string;
      status: LeadStatus;
      name: string;
      next: 'claimed' | 'expired';
    }>();
  let moved = 0;
  for (const row of results) {
    if (row.next === 'expired' && !CAN_EXPIRE.includes(row.status)) continue;
    const [update] = await db.batch([
      db
        .prepare(
          `UPDATE leads SET status = ?3, status_reason = NULL,
           look_again_on = NULL, updated_at = ?4 WHERE id = ?1 AND status = ?2`
        )
        .bind(row.id, row.status, row.next, now),
      db
        .prepare(
          `INSERT INTO lead_events (id, lead_id, type, from_value, to_value,
           user_id, via, note) SELECT ?1, ?2, 'status', ?3, ?4, 'system',
           'system', ?5 WHERE changes() > 0`
        )
        .bind(
          crypto.randomUUID(),
          row.id,
          row.status,
          row.next,
          row.next === 'claimed'
            ? 'The creator claimed the showcase'
            : 'The showcase ended unclaimed'
        ),
    ]);
    moved += update.meta.changes;
    if (update.meta.changes)
      await tellTeamLeadMoved({
        leadId: row.id,
        name: row.name,
        from: row.status,
        to: row.next,
        actor: SYSTEM_ACTOR,
        note:
          row.next === 'claimed'
            ? 'The creator claimed the showcase'
            : 'The showcase ended unclaimed',
      });
  }
  return moved;
}
