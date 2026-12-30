// A page's own domain in D1 (site_domains, migration 0027; #591). The
// dashboard reaches it only with a site id that getSite() already checked
// against the person's workspace, so it can't touch another page's domain.
// The sites Worker reads it by hostname (byHostname). Relative imports
// only, so the Worker and node's test runner load it (domain-store.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import type { DomainRow } from './domains.ts';
import { toolsColumns } from './page-tools.ts';

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;

/** The row's columns, named as DomainRow, from table alias `t`. */
const columns = (t = 'site_domains') =>
  `${t}.site_id AS siteId, ${t}.hostname AS hostname,
  ${t}.verify_code AS verifyCode, ${t}.verified_at AS verifiedAt,
  ${t}.cloudflare_id AS cloudflareId, ${t}.hostname_status AS hostnameStatus,
  ${t}.ssl_status AS sslStatus, ${t}.problem AS problem,
  ${t}.checked_at AS checkedAt, ${t}.live_at AS liveAt,
  ${t}.paid_until AS paidUntil, ${t}.created_at AS createdAt`;

/**
 * The domain serving `hostname`, with its page's handle and status. Its
 * tools come with it, and a page never waits on them: when they can't be
 * read, it shows without any.
 */
export async function byHostname(db: D1Database, hostname: string) {
  try {
    return await readHostname(db, hostname, toolsColumns('d.site_id'));
  } catch (error) {
    if (!/page_tool/.test(String(error))) throw error;
    return readHostname(db, hostname, 'NULL AS tools, NULL AS toolStops');
  }
}

const readHostname = (db: D1Database, hostname: string, tools: string) =>
  db
    .prepare(
      `SELECT ${columns('d')}, s.status AS siteStatus,
         (SELECT h.handle FROM handles h WHERE h.site_id = d.site_id
          AND h.kind = 'site') AS handle,
         ${tools}
       FROM site_domains d JOIN sites s ON s.id = d.site_id
       WHERE d.hostname = ?1`
    )
    .bind(hostname)
    .first<
      DomainRow & {
        handle: string;
        siteStatus: string;
        /** The page's tools and the team's stops (toolsOn reads them). */
        tools: string | null;
        toolStops: string | null;
      }
    >();

/** Every domain the Worker's daily job looks at: not ready, or with a year. */
export async function allDomains(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT ${columns()}, (SELECT workspace_id FROM sites WHERE sites.id = site_domains.site_id) AS workspaceId
       FROM site_domains ORDER BY created_at`
    )
    .all<DomainRow & { workspaceId: string }>();
  return results;
}

/** Many sites' domains in one read, by site id; one without any isn't in it. */
export async function domainsOf(db: D1Database, siteIds: readonly string[]) {
  if (siteIds.length === 0) return new Map<string, DomainRow>();
  const { results } = await db
    .prepare(
      `SELECT ${columns()} FROM site_domains
       WHERE site_id IN (SELECT value FROM json_each(?1))`
    )
    .bind(JSON.stringify(siteIds))
    .all<DomainRow>();
  return new Map(results.map((row) => [row.siteId, row]));
}

/** How many hostnames are in use, for the staff view (100 are included). */
export async function domainCount(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS total,
         SUM(CASE WHEN cloudflare_id IS NOT NULL THEN 1 ELSE 0 END) AS atCloudflare
       FROM site_domains`
    )
    .first<{ total: number; atCloudflare: number | null }>();
  return { total: row?.total ?? 0, atCloudflare: row?.atCloudflare ?? 0 };
}

export function domainStore(db: D1Database, siteId: string) {
  return {
    async get() {
      return db
        .prepare(`SELECT ${columns()} FROM site_domains WHERE site_id = ?1`)
        .bind(siteId)
        .first<DomainRow>();
    },

    /**
     * Connects `hostname` to the page with a new TXT code. 'taken' when
     * another page has it; 'has-one' when this page has a domain already.
     */
    async connect(
      hostname: string,
      verifyCode: string,
      paidUntil: string | null
    ): Promise<true | 'taken' | 'has-one'> {
      const taken = await db
        .prepare(
          'SELECT site_id AS siteId FROM site_domains WHERE hostname = ?1'
        )
        .bind(hostname)
        .first<{ siteId: string }>();
      if (taken) return taken.siteId === siteId ? 'has-one' : 'taken';
      try {
        await db
          .prepare(
            `INSERT INTO site_domains (site_id, hostname, verify_code, paid_until)
             VALUES (?1, ?2, ?3, ?4)`
          )
          .bind(siteId, hostname, verifyCode, paidUntil)
          .run();
        return true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/site_domains\.site_id|PRIMARY KEY/i.test(message))
          return 'has-one';
        if (/UNIQUE/i.test(message)) return 'taken';
        throw error;
      }
    },

    async verified() {
      await db
        .prepare(
          `UPDATE site_domains SET verified_at = COALESCE(verified_at, ${NOW}),
             updated_at = ${NOW} WHERE site_id = ?1`
        )
        .bind(siteId)
        .run();
    },

    /** What Cloudflare said now. Sets live_at the first time both are active. */
    async cloudflare(state: {
      id: string | null;
      status: string;
      sslStatus: string;
      problem: string | null;
    }) {
      await db
        .prepare(
          `UPDATE site_domains SET cloudflare_id = ?2, hostname_status = ?3,
             ssl_status = ?4, problem = ?5, checked_at = ${NOW},
             live_at = CASE WHEN live_at IS NULL AND ?3 = 'active' AND ?4 = 'active'
               THEN ${NOW} ELSE live_at END,
             updated_at = ${NOW}
           WHERE site_id = ?1`
        )
        .bind(siteId, state.id, state.status, state.sslStatus, state.problem)
        .run();
    },

    /**
     * When the paid year ends, as Buildbase lists it now. Null (none held)
     * leaves a past date as it is, so the lapse keeps its day.
     */
    async paidUntil(until: string | null) {
      await db
        .prepare(
          `UPDATE site_domains SET
             paid_until = CASE WHEN ?2 IS NULL AND paid_until IS NOT NULL
               AND paid_until < ${NOW} THEN paid_until ELSE ?2 END,
             updated_at = ${NOW}
           WHERE site_id = ?1 AND paid_until IS NOT ?2`
        )
        .bind(siteId, until)
        .run();
    },

    async remove() {
      await db
        .prepare('DELETE FROM site_domains WHERE site_id = ?1')
        .bind(siteId)
        .run();
    },
  };
}

/**
 * Ends the paid year now, for a refund or an expiry Buildbase reported
 * (the webhook). The statement, so the webhook batches it with its log row.
 */
export const lapseDomain = (db: D1Database, siteId: string) =>
  db
    .prepare(
      `UPDATE site_domains SET
         paid_until = CASE WHEN paid_until IS NULL OR paid_until > ${NOW}
           THEN ${NOW} ELSE paid_until END,
         updated_at = ${NOW}
       WHERE site_id = ?1`
    )
    .bind(siteId);
