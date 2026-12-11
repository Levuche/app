// Reports from visitors and the Levuche team's pauses (#33), in D1
// (migrations/0004_reports_and_pauses.sql). Unlike siteStore, the team's
// reads cross every site, so only the staff screens and the public report
// form call these, and the staff screens check isStaff first
// (src/lib/staff.ts). Creators read their own site's pause through
// pauseNotice and appeal through appeal, both kept to their workspace.
import type { D1Database } from '@cloudflare/workers-types';
import { readDraft, type SiteSnapshot, type SiteStatus } from './db.ts';
import { leftOutOfShowcase } from './showcase.ts';

export const REPORT_REASONS = {
  spam: 'Spam or a scam',
  impersonation: 'Pretending to be someone else',
  hate: 'Hate or harassment',
  adult: 'Adult content',
  copyright: 'Someone else’s copyrighted work',
  other: 'Something else',
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

export const isReportReason = (value: unknown): value is ReportReason =>
  typeof value === 'string' && Object.hasOwn(REPORT_REASONS, value);

/** How many reports one visitor can send in a day, across every site. */
export const REPORTS_PER_DAY = 10;
export const MAX_DETAILS = 1000;
export const MAX_NOTE = 2000;

const now = () => new Date().toISOString();
const dayAgo = () => new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

/**
 * The key a report keeps for its visitor: a hash of the day and their
 * address, so the address itself is never stored and keys from different
 * days can't be matched up.
 */
export async function visitorKey(address: string, day = now().slice(0, 10)) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`levuche-report:${day}:${address}`)
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/**
 * The version number a report keeps when the page had none: a permanent
 * showcase, whose draft's home page shows at its own address (app#828).
 */
export const EXAMPLE_VERSION = 0;

/**
 * A site visitors can see now, which is the only kind they can report: a
 * live site, or a permanent showcase shown as an example (app#828).
 */
export async function reportableSite(db: D1Database, handle: string) {
  return db
    .prepare(
      `SELECT s.id, h.handle, s.live_version AS liveVersion FROM handles h
       JOIN sites s ON s.id = h.site_id
       WHERE h.handle = ?1 AND h.kind = 'site' AND (
         (s.status = 'live' AND s.live_version IS NOT NULL)
         OR (s.status = 'unpublished' AND s.showcase_for IS NOT NULL
             AND s.showcase_permanent = 1 AND s.showcase_removed_at IS NULL))`
    )
    .bind(handle)
    .first<{ id: string; handle: string; liveVersion: number | null }>();
}

/**
 * What a visitor sees of a permanent showcase: its draft's home page with
 * the sections a showcase leaves out taken out, as the sites Worker draws
 * it (sites/src/serve.ts, drawExample).
 */
async function exampleCopy(db: D1Database, siteId: string) {
  const draft = await readDraft(db, siteId);
  const home = draft?.pages.find((one) => one.path === '');
  if (!draft || !home) return null;
  return {
    ...draft,
    pages: [
      {
        ...home,
        blocks: home.blocks.filter((block) => !leftOutOfShowcase(block.type)),
      },
    ],
  };
}

export type ReportResult = 'sent' | 'again' | 'limited' | 'not-found';

/**
 * Files a visitor's report with a copy of the live version. One report per
 * site per visitor a day, and REPORTS_PER_DAY in all.
 */
export async function fileReport(
  db: D1Database,
  input: {
    handle: string;
    path: string;
    reason: ReportReason;
    details: string | null;
    visitor: string;
  }
): Promise<ReportResult> {
  const site = await reportableSite(db, input.handle);
  if (!site) return 'not-found';
  const since = dayAgo();
  const counts = await db
    .prepare(
      `SELECT count(*) AS total, sum(site_id = ?3) AS here FROM reports
       WHERE visitor = ?1 AND created_at > ?2`
    )
    .bind(input.visitor, since, site.id)
    .first<{ total: number; here: number | null }>();
  if ((counts?.here ?? 0) > 0) return 'again';
  if ((counts?.total ?? 0) >= REPORTS_PER_DAY) return 'limited';

  const row = [
    crypto.randomUUID(),
    site.id,
    site.handle,
    input.path.slice(0, 200),
    input.reason,
    input.details?.slice(0, MAX_DETAILS) || null,
    input.visitor,
  ];
  if (site.liveVersion === null) {
    // A permanent showcase: keep what the visitor saw, the example.
    const copy = await exampleCopy(db, site.id);
    if (!copy) return 'not-found';
    await db
      .prepare(
        `INSERT INTO reports (id, site_id, handle, path, reason, details, visitor, version, snapshot)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`
      )
      .bind(...row, EXAMPLE_VERSION, JSON.stringify(copy))
      .run();
    return 'sent';
  }
  const { meta } = await db
    .prepare(
      `INSERT INTO reports (id, site_id, handle, path, reason, details, visitor, version, snapshot)
       SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, v.number, v.snapshot FROM versions v
       WHERE v.site_id = ?2 AND v.number = ?8`
    )
    .bind(...row, site.liveVersion)
    .run();
  return meta.changes > 0 ? 'sent' : 'not-found';
}

/**
 * At most this many alert emails go to the team in a day, in all, so a
 * wave of reports can't flood the inbox; the staff screen still lists every
 * report.
 */
export const ALERTS_PER_DAY = 20;

/**
 * Whether to email the team about a report just filed against `handle`:
 * the site's open-report count for the first report on that site each UTC
 * day, while fewer than ALERTS_PER_DAY sites were alerted that day; null
 * otherwise. Claimed in one INSERT OR IGNORE that also checks the cap, so
 * two reports at once still make one alert and the cap holds. Clears alert
 * rows older than a week. If the email then fails, releaseReportAlert gives
 * the claim back so the next report tries again.
 */
export async function claimReportAlert(
  db: D1Database,
  handle: string,
  day = now().slice(0, 10),
  perDay = ALERTS_PER_DAY
): Promise<{ siteId: string; openReports: number } | null> {
  const site = await db
    .prepare(
      `SELECT h.site_id AS siteId FROM handles h
       WHERE h.handle = ?1 AND h.kind = 'site'`
    )
    .bind(handle)
    .first<{ siteId: string }>();
  if (!site) return null;
  await db
    .prepare(`DELETE FROM report_alerts WHERE day < date(?1, '-7 days')`)
    .bind(day)
    .run();
  const { meta } = await db
    .prepare(
      `INSERT OR IGNORE INTO report_alerts (site_id, day)
       SELECT ?1, ?2
       WHERE (SELECT count(*) FROM report_alerts WHERE day = ?2) < ?3`
    )
    .bind(site.siteId, day, perDay)
    .run();
  if (meta.changes === 0) return null;
  const open = await db
    .prepare(
      `SELECT count(*) AS total FROM reports
       WHERE site_id = ?1 AND status = 'open'`
    )
    .bind(site.siteId)
    .first<{ total: number }>();
  return { siteId: site.siteId, openReports: open?.total ?? 0 };
}

/** Gives back a claim whose email didn't go, so a later report tries again. */
export async function releaseReportAlert(
  db: D1Database,
  siteId: string,
  day: string
) {
  await db
    .prepare('DELETE FROM report_alerts WHERE site_id = ?1 AND day = ?2')
    .bind(siteId, day)
    .run();
}

/** How many reports are open across every site, for the staff link. */
export async function openReportCount(db: D1Database) {
  const row = await db
    .prepare(`SELECT count(*) AS total FROM reports WHERE status = 'open'`)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

export interface Report {
  id: string;
  siteId: string;
  handle: string;
  path: string;
  reason: ReportReason;
  details: string | null;
  version: number;
  createdAt: string;
}

export interface ReportedSite {
  siteId: string;
  workspaceId: string;
  handle: string;
  status: SiteStatus;
  reports: Report[];
}

/** Sites with open reports, the most reported first, for the staff screen. */
export async function openReports(db: D1Database): Promise<ReportedSite[]> {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.site_id AS siteId, r.handle, r.path, r.reason, r.details,
       r.version, r.created_at AS createdAt, s.workspace_id AS workspaceId,
       s.status FROM reports r JOIN sites s ON s.id = r.site_id
       WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 500`
    )
    .all<Report & { workspaceId: string; status: SiteStatus }>();
  const bySite = new Map<string, ReportedSite>();
  for (const { workspaceId, status, ...report } of results) {
    const site = bySite.get(report.siteId) ?? {
      siteId: report.siteId,
      workspaceId,
      handle: report.handle,
      status,
      reports: [],
    };
    site.reports.push(report);
    bySite.set(report.siteId, site);
  }
  return [...bySite.values()].sort(
    (a, b) => b.reports.length - a.reports.length
  );
}

/** A policy version a reported page version showed (#10). */
export interface ReportedPolicy {
  title: string;
  description: string;
  slug: string;
  number: number;
  body: string;
}

/**
 * The copy of the site a report was made against, with the policy versions
 * that page version showed (#10), in footer order.
 */
export async function reportCopy(db: D1Database, id: string) {
  const row = await db
    .prepare(
      `SELECT site_id AS siteId, handle, path, reason, version,
       created_at AS createdAt, snapshot
       FROM reports WHERE id = ?1`
    )
    .bind(id)
    .first<{
      siteId: string;
      handle: string;
      path: string;
      reason: ReportReason;
      version: number;
      createdAt: string;
      snapshot: string;
    }>();
  if (!row) return null;
  const { results: policies } = await db
    .prepare(
      `SELECT pv.title, pv.description, pv.slug, pv.number, pv.body
       FROM version_policies vp
       JOIN policies p ON p.id = vp.policy_id
       JOIN policy_versions pv ON pv.id = vp.policy_version_id
       WHERE vp.site_id = ?1 AND vp.version = ?2
       ORDER BY p.position, p.created_at`
    )
    .bind(row.siteId, row.version)
    .all<ReportedPolicy>();
  return {
    handle: row.handle,
    path: row.path,
    reason: row.reason,
    version: row.version,
    createdAt: row.createdAt,
    snapshot: JSON.parse(row.snapshot) as SiteSnapshot,
    policies,
  };
}

const PAUSABLE = `('unpublished', 'live', 'offline')`;

/**
 * Pauses a site: visitors see that it isn't available and its creator sees
 * why. Closes its open reports and logs the pause, with the status that
 * unpausing gives back. False when the site is already paused or deleted.
 */
export async function pauseSite(
  db: D1Database,
  input: {
    siteId: string;
    reason: ReportReason;
    note: string | null;
    actor: string;
  }
) {
  const site = await db
    .prepare('SELECT status FROM sites WHERE id = ?1')
    .bind(input.siteId)
    .first<{ status: SiteStatus }>();
  if (!site || !['unpublished', 'live', 'offline'].includes(site.status))
    return false;
  const [paused] = await db.batch([
    db
      .prepare(
        `UPDATE sites SET status = 'paused',
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND status = ?2 AND status IN ${PAUSABLE}`
      )
      .bind(input.siteId, site.status),
    db
      .prepare(
        `INSERT INTO moderation_log (id, site_id, action, reason, note, from_status, actor)
         SELECT ?1, ?2, 'pause', ?3, ?4, ?5, ?6 WHERE changes() > 0`
      )
      .bind(
        crypto.randomUUID(),
        input.siteId,
        input.reason,
        input.note?.slice(0, MAX_NOTE) || null,
        site.status,
        input.actor
      ),
    db
      .prepare(
        `UPDATE reports SET status = 'closed' WHERE site_id = ?1 AND status = 'open'
         AND EXISTS (SELECT 1 FROM sites WHERE id = ?1 AND status = 'paused')`
      )
      .bind(input.siteId),
  ]);
  return paused.meta.changes > 0;
}

/**
 * Unpauses a site, back to the status it had when it was paused, and logs
 * it. A page Buildbase took the payment back for while it was paused
 * (`billing_hold`, #282) comes back offline, not live. False when the site
 * isn't paused.
 */
export async function unpauseSite(
  db: D1Database,
  input: { siteId: string; note: string | null; actor: string }
) {
  const last = await db
    .prepare(
      `SELECT from_status AS fromStatus FROM moderation_log
       WHERE site_id = ?1 AND action = 'pause' ORDER BY at DESC, rowid DESC LIMIT 1`
    )
    .bind(input.siteId)
    .first<{ fromStatus: SiteStatus | null }>();
  const back =
    last?.fromStatus &&
    ['unpublished', 'live', 'offline'].includes(last.fromStatus)
      ? last.fromStatus
      : 'unpublished';
  const [unpaused] = await db.batch([
    db
      .prepare(
        `UPDATE sites SET status = CASE
           WHEN ?2 IN ('live', 'offline') AND live_version IS NULL THEN 'unpublished'
           WHEN ?2 = 'live' AND billing_hold IS NOT NULL THEN 'offline'
           ELSE ?2 END,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND status = 'paused'`
      )
      .bind(input.siteId, back),
    db
      .prepare(
        `INSERT INTO moderation_log (id, site_id, action, note, actor)
         SELECT ?1, ?2, 'unpause', ?3, ?4 WHERE changes() > 0`
      )
      .bind(
        crypto.randomUUID(),
        input.siteId,
        input.note?.slice(0, MAX_NOTE) || null,
        input.actor
      ),
  ]);
  return unpaused.meta.changes > 0;
}

/** Closes a site's open reports without pausing it, and logs that. */
export async function closeReports(
  db: D1Database,
  input: { siteId: string; note: string | null; actor: string }
) {
  const [closed] = await db.batch([
    db
      .prepare(
        `UPDATE reports SET status = 'closed' WHERE site_id = ?1 AND status = 'open'`
      )
      .bind(input.siteId),
    db
      .prepare(
        `INSERT INTO moderation_log (id, site_id, action, note, actor)
         SELECT ?1, ?2, 'close', ?3, ?4 WHERE changes() > 0`
      )
      .bind(
        crypto.randomUUID(),
        input.siteId,
        input.note?.slice(0, MAX_NOTE) || null,
        input.actor
      ),
  ]);
  return closed.meta.changes;
}

export interface PausedSite {
  siteId: string;
  workspaceId: string;
  handle: string;
  reason: ReportReason | null;
  note: string | null;
  pausedAt: string | null;
  appeal: { note: string; at: string } | null;
}

/** Every paused site, with why and any appeal since, for the staff screen. */
export async function pausedSites(db: D1Database): Promise<PausedSite[]> {
  const { results } = await db
    .prepare(
      `SELECT s.id AS siteId, s.workspace_id AS workspaceId, h.handle,
       p.reason, p.note, p.at AS pausedAt, a.note AS appealNote, a.at AS appealAt
       FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       LEFT JOIN moderation_log p ON p.rowid = (SELECT rowid FROM moderation_log
         WHERE site_id = s.id AND action = 'pause' ORDER BY at DESC, rowid DESC LIMIT 1)
       LEFT JOIN moderation_log a ON a.rowid = (SELECT rowid FROM moderation_log
         WHERE site_id = s.id AND action = 'appeal' AND at >= p.at
         ORDER BY at DESC, rowid DESC LIMIT 1)
       WHERE s.status = 'paused' ORDER BY p.at DESC`
    )
    .all<
      Omit<PausedSite, 'appeal'> & {
        appealNote: string | null;
        appealAt: string | null;
      }
    >();
  return results.map(({ appealNote, appealAt, ...site }) => ({
    ...site,
    appeal: appealNote && appealAt ? { note: appealNote, at: appealAt } : null,
  }));
}

export interface LogEntry {
  id: string;
  handle: string;
  action: 'pause' | 'unpause' | 'close' | 'appeal';
  reason: ReportReason | null;
  note: string | null;
  actor: string;
  at: string;
}

/** The latest moderation actions across every site, newest first. */
export async function moderationLog(db: D1Database, limit = 50) {
  const { results } = await db
    .prepare(
      `SELECT m.id, coalesce(h.handle, '') AS handle, m.action, m.reason, m.note,
       m.actor, m.at FROM moderation_log m
       LEFT JOIN handles h ON h.site_id = m.site_id AND h.kind = 'site'
       ORDER BY m.at DESC, m.rowid DESC LIMIT ?1`
    )
    .bind(limit)
    .all<LogEntry>();
  return results;
}

/**
 * Why a workspace's site is paused, for its creator: the reason, the
 * team's note, when, and their own appeal since, if any. Null when the site
 * isn't paused or isn't this workspace's.
 */
export async function pauseNotice(
  db: D1Database,
  workspaceId: string,
  siteId: string
) {
  const site = await db
    .prepare(
      `SELECT 1 AS ok FROM sites WHERE id = ?1 AND workspace_id = ?2 AND status = 'paused'`
    )
    .bind(siteId, workspaceId)
    .first();
  if (!site) return null;
  const [paused] = (await pausedSites(db)).filter(
    (one) => one.siteId === siteId
  );
  return paused
    ? {
        reason: paused.reason,
        note: paused.note,
        pausedAt: paused.pausedAt,
        appealedAt: paused.appeal?.at ?? null,
      }
    : { reason: null, note: null, pausedAt: null, appealedAt: null };
}

/**
 * A creator's request to look at a paused site again. One open appeal per
 * pause. False when the site isn't paused, isn't this workspace's, or was
 * already appealed since its pause.
 */
export async function appeal(
  db: D1Database,
  input: { workspaceId: string; siteId: string; note: string; actor: string }
) {
  const notice = await pauseNotice(db, input.workspaceId, input.siteId);
  if (!notice || notice.appealedAt) return false;
  const note = input.note.trim().slice(0, MAX_NOTE);
  if (!note) return false;
  await db
    .prepare(
      `INSERT INTO moderation_log (id, site_id, action, note, actor)
       VALUES (?1, ?2, 'appeal', ?3, ?4)`
    )
    .bind(crypto.randomUUID(), input.siteId, note, input.actor)
    .run();
  return true;
}
