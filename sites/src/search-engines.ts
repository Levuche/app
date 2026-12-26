/*
 * Tells the search engines that take IndexNow (indexnow.org: Bing, Yandex,
 * Seznam, Naver and others) that a creator's page is new, changed, moved or
 * gone, so they fetch it soon rather than at their next visit. Google
 * doesn't take these notices: it reads the sitemaps.
 *
 * Every 15 minutes (worker.ts) it looks for sites whose state isn't the one
 * last told (`sites.search_told`), so whatever changed a page, a publish, a
 * rollback, a new address, an own domain, hiding it from search or taking
 * it down, is told the same way, and several publishes close together are
 * told once. Only public addresses are sent. On only where INDEXNOW is "on",
 * which is production.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { pinnedPolicies } from '../../src/lib/policy-pins.ts';

const ENDPOINT = 'https://api.indexnow.org/indexnow';

/**
 * The key that says a notice comes from the site itself. It is public by
 * design: every page's address serves it at /<key>.txt (serve.ts).
 */
export const INDEXNOW_KEY = '658cb2f11416b409eb44bd929656fd4c';

/** The most sites told in one run; the rest wait for the next. */
const PER_RUN = 20;

export interface SearchEnginesEnv {
  DB: D1Database;
  SITES_DOMAIN?: string;
  /** "on" where search engines are told: production only. */
  INDEXNOW?: string;
}

interface Row {
  siteId: string;
  /** Where the site is now; null when it has no address. */
  host: string | null;
  version: number | null;
  /** Search engines may list it now: live, and not hidden from search. */
  listed: 0 | 1;
  told: string | null;
}

/** The sites whose state isn't the one last told, longest waiting first. */
async function untold(db: D1Database, domain: string): Promise<Row[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM (
         SELECT s.id AS siteId, s.live_version AS version,
           s.search_told AS told, s.updated_at AS at,
           coalesce((SELECT d.hostname FROM site_domains d
             WHERE d.site_id = s.id AND d.hostname_status = 'active'
             AND d.ssl_status = 'active'
             AND d.paid_until > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
             h.handle || '.' || ?1) AS host,
           (s.status = 'live' AND s.live_version IS NOT NULL
             AND s.hide_from_search = 0 AND s.showcase_for IS NULL
             AND h.handle IS NOT NULL) AS listed
         FROM sites s
         LEFT JOIN handles h ON h.site_id = s.id AND h.kind = 'site')
       WHERE (listed = 1 AND told IS NOT host || '#' || version)
         OR (listed = 0 AND told IS NOT NULL AND told NOT LIKE '%#off')
       ORDER BY at LIMIT ${PER_RUN}`
    )
    .bind(domain)
    .all<Row>();
  return results;
}

/** Every address of a live site that search engines may list. */
async function addresses(db: D1Database, site: Row): Promise<string[]> {
  const [row, policies] = await Promise.all([
    db
      .prepare(
        'SELECT snapshot FROM versions WHERE site_id = ?1 AND number = ?2'
      )
      .bind(site.siteId, site.version)
      .first<{ snapshot: string }>(),
    pinnedPolicies(db, site.siteId, site.version!),
  ]);
  const pages = row ? (JSON.parse(row.snapshot) as SiteSnapshot).pages : [];
  return [
    ...pages.filter((page) => !page.hidden).map((page) => page.path),
    ...policies.map((policy) => policy.slug),
  ].map((path) => `https://${site.host}/${path}`);
}

/**
 * Tells of one host's addresses. True once there's nothing more to do for
 * them: taken, or refused in a way that asking again won't change. False
 * when the service is busy or out of reach, so the run stops there.
 */
async function tell(host: string, urlList: string[]): Promise<boolean> {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host,
      key: INDEXNOW_KEY,
      keyLocation: `https://${host}/${INDEXNOW_KEY}.txt`,
      urlList,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!response || response.status === 429 || response.status >= 500)
    return false;
  if (!response.ok)
    console.warn(
      JSON.stringify({ message: 'IndexNow refused', status: response.status })
    );
  return true;
}

export async function tellSearchEngines(
  env: SearchEnginesEnv
): Promise<{ told: number; stopped: boolean }> {
  if (env.INDEXNOW !== 'on') return { told: 0, stopped: false };
  const domain = (env.SITES_DOMAIN || 'levuche.page').toLowerCase();
  let told = 0;
  for (const site of await untold(env.DB, domain)) {
    const before = site.told?.split('#')[0];
    // The address it left, or the one it's gone from: fetched again, it
    // sends them on, or says it isn't there or isn't to be listed.
    const left =
      before && (!site.listed || before !== site.host) ? before : null;
    if (left && !(await tell(left, [`https://${left}/`])))
      return { told, stopped: true };
    if (site.listed && !(await tell(site.host!, await addresses(env.DB, site))))
      return { told, stopped: true };
    await env.DB.prepare('UPDATE sites SET search_told = ?2 WHERE id = ?1')
      .bind(
        site.siteId,
        site.listed ? `${site.host}#${site.version}` : `${before}#off`
      )
      .run();
    told += 1;
  }
  return { told, stopped: false };
}
