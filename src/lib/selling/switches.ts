/**
 * The three switches selling sits behind (#186, plan D11):
 *
 * 1. `SELLING`, the deploy's setting: "on" where selling is built in.
 * 2. `ops_flags.selling`, the team's kill switch, flipped on the staff
 *    screen with no deploy: off, no page takes orders.
 * 3. `sites.selling_allowed`, the page's own switch: on for every page
 *    unless staff turned selling off for it (the pilot ended with
 *    migration 0050; new pages start with it on).
 *
 * sellingOpen needs all three: only then does a page take orders.
 * sellingVisible needs the first and third: the page shows selling
 * sections in Add a section and the agent catalog. The kill switch stops
 * orders, not editing, so turning it off and on again changes no draft.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** The deploy's settings, as process.env or a Worker's env holds them. */
export interface SellingEnv {
  SELLING?: string;
  [name: string]: unknown;
}

/** The deploy's setting. */
export const sellingBuilt = (env: SellingEnv) => env.SELLING === 'on';

/** Whether a page shows selling sections in the editor and the agent catalog. */
export function sellingVisible(
  site: { sellingAllowed: boolean },
  env: SellingEnv
): boolean {
  return sellingBuilt(env) && site.sellingAllowed;
}

/**
 * Whether page owners may run their own affiliate programs (app#1018): the
 * deploy's `OWNER_AFFILIATES`, "on" only where Buildbase's sellers' programs
 * are on with their limits set (docs/DEPLOY.md). Off, the screen isn't in
 * the menu, its address leads to Selling, and a `?ref=` on a page does
 * nothing (sites/src/owner-affiliates.ts reads the same setting).
 */
export const ownerAffiliatesOn = (env: SellingEnv): boolean =>
  sellingBuilt(env) && env.OWNER_AFFILIATES === 'on';

/**
 * Whether creators may make discount codes and buyers use them (#263): the
 * deploy's `DISCOUNT_CODES`, the same on both Workers (docs/DEPLOY.md).
 * Off, the screen isn't in the menu, its address leads to Selling, and the
 * buy page asks for no code and takes none.
 */
export const discountCodesOn = (env: SellingEnv): boolean =>
  sellingBuilt(env) && env.DISCOUNT_CODES === 'on';

/**
 * Whether creators are offered memberships (#346): the deploy's
 * `MEMBERSHIPS`, "on" only where Buildbase has the membership type
 * (docs/DEPLOY.md). Off, no one is offered the section, so no live page can
 * promise what it can't sell. One that has it keeps it.
 */
export const membershipsOn = (env: SellingEnv): boolean =>
  sellingBuilt(env) && env.MEMBERSHIPS === 'on';

/**
 * Whether creators are offered courses: the deploy's `COURSES`, "on" only
 * where Buildbase has the course type, the learners' database is there and
 * videos have a home (docs/DEPLOY.md). Off, there is no course screen, no
 * course section and nothing of one is sold. Nobody loses a course they
 * have: learners' pages never ask this, nor `coursesOpen`.
 */
export const coursesOn = (env: SellingEnv): boolean =>
  sellingBuilt(env) && env.COURSES === 'on';

/** Production's app address: the dev-only skip below never applies there. */
const PRODUCTION_APP_URL = 'https://app.levuche.com';

/**
 * Dev only, for trying a sale before the real Seller terms exist:
 * `SELLING_SKIP_AGREEMENTS=on` (a Worker secret, like SELLING) counts a
 * page's Seller terms as agreed, with its account holder in place, and its
 * Terms, Refund and Privacy policies as added. Off unless set, and only in
 * a build for a Buildbase environment other than production, at an address
 * other than production's (both inlined at build), so production always
 * asks for all four whatever its secrets say.
 */
export function agreementsSkipped(env: SellingEnv): boolean {
  if (env.SELLING_SKIP_AGREEMENTS !== 'on') return false;
  const buildbaseEnvironment =
    process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT?.trim() ?? '';
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? '')
    .trim()
    .replace(/\/+$/, '');
  return (
    buildbaseEnvironment !== '' &&
    appUrl !== '' &&
    appUrl !== PRODUCTION_APP_URL
  );
}

/** Whether a page takes orders now: every switch on. */
export function sellingOpen(
  site: { sellingAllowed: boolean },
  { env, killSwitchOn }: { env: SellingEnv; killSwitchOn: boolean }
): boolean {
  return sellingBuilt(env) && killSwitchOn && site.sellingAllowed;
}

/**
 * Whether a page sells courses now: all that selling needs, the deploy's
 * `COURSES`, and `ops_flags.courses`, which the team flips with no deploy.
 */
export function coursesOpen(
  site: { sellingAllowed: boolean },
  {
    env,
    killSwitchOn,
    coursesSwitchOn,
  }: { env: SellingEnv; killSwitchOn: boolean; coursesSwitchOn: boolean }
): boolean {
  return (
    coursesOn(env) &&
    coursesSwitchOn &&
    sellingOpen(site, { env, killSwitchOn })
  );
}

/** A switch of the whole of Levuche: a row of ops_flags. */
export type OpsFlag = 'selling' | 'courses';

/** One switch, as stored; off when its row is missing (fail closed). */
async function readFlag(db: D1Database, name: OpsFlag): Promise<boolean> {
  const row = await db
    .prepare('SELECT value FROM ops_flags WHERE name = ?1')
    .bind(name)
    .first<{ value: 0 | 1 }>();
  return row?.value === 1;
}

/** The kill switch of all selling. */
export const readKillSwitch = (db: D1Database) => readFlag(db, 'selling');
/** The courses' own switch: off, no course is sold. */
export const readCoursesSwitch = (db: D1Database) => readFlag(db, 'courses');

/**
 * Flips the kill switch (staff only: the caller checks isStaff) and keeps
 * who did it in selling_switches.
 */
export const setKillSwitch = (db: D1Database, on: boolean, actor: string) =>
  setFlag(db, 'selling', on, actor);
/** The same for courses. */
export const setCoursesSwitch = (db: D1Database, on: boolean, actor: string) =>
  setFlag(db, 'courses', on, actor);

async function setFlag(
  db: D1Database,
  name: OpsFlag,
  on: boolean,
  actor: string
) {
  const value = on ? 1 : 0;
  await db.batch([
    db
      .prepare(
        `UPDATE ops_flags SET value = ?1, updated_by = ?2,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE name = ?3`
      )
      .bind(value, actor, name),
    db
      .prepare(
        `INSERT INTO selling_switches (id, site_id, switch, value, actor)
         VALUES (?1, NULL, 'ops_flags.' || ?4, ?2, ?3)`
      )
      .bind(crypto.randomUUID(), value, actor, name),
  ]);
}

/**
 * Turns selling off for a page or back on (staff only), keeping who did
 * it. False for a site that doesn't exist or is deleted.
 */
export async function setSellingAllowed(
  db: D1Database,
  siteId: string,
  allowed: boolean,
  actor: string
): Promise<boolean> {
  const value = allowed ? 1 : 0;
  const [update] = await db.batch([
    db
      .prepare(
        `UPDATE sites SET selling_allowed = ?2,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?1 AND status != 'deleted'`
      )
      .bind(siteId, value),
    db
      .prepare(
        `INSERT INTO selling_switches (id, site_id, switch, value, actor)
         SELECT ?1, id, 'sites.selling_allowed', ?3, ?4 FROM sites
         WHERE id = ?2 AND status != 'deleted'`
      )
      .bind(crypto.randomUUID(), siteId, value, actor),
  ]);
  return update.meta.changes > 0;
}

export interface SellingPage {
  id: string;
  handle: string;
  status: string;
  sellerRef: string | null;
}

/** The pages staff turned selling off for, for the staff screen. */
export async function sellingOffPages(db: D1Database): Promise<SellingPage[]> {
  return (
    await db
      .prepare(
        `SELECT s.id, h.handle, s.status, s.seller_ref AS sellerRef
         FROM sites s JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.selling_allowed = 0 AND s.status != 'deleted'
         ORDER BY h.handle`
      )
      .all<SellingPage>()
  ).results;
}

/** The latest flips, newest first, for the staff screen. */
export async function sellingSwitchLog(db: D1Database, limit = 20) {
  return (
    await db
      .prepare(
        `SELECT w.switch, w.value, w.actor, w.at, h.handle FROM selling_switches w
         LEFT JOIN handles h ON h.site_id = w.site_id AND h.kind = 'site'
         ORDER BY w.at DESC, w.rowid DESC LIMIT ?1`
      )
      .bind(limit)
      .all<{
        switch: `ops_flags.${OpsFlag}` | 'sites.selling_allowed';
        value: 0 | 1;
        actor: string;
        at: string;
        handle: string | null;
      }>()
  ).results;
}

/** A page's status, workspace and seller, for the staff screen's pause. */
export async function siteSeller(db: D1Database, siteId: string) {
  return db
    .prepare(
      `SELECT status, workspace_id AS workspaceId, seller_ref AS sellerRef,
       selling_allowed AS sellingAllowed FROM sites WHERE id = ?1`
    )
    .bind(siteId)
    .first<{
      status: string;
      workspaceId: string;
      sellerRef: string | null;
      sellingAllowed: 0 | 1;
    }>();
}

/**
 * Makes a Buildbase seller the one who sells on this site now: its row in
 * `site_sellers`, the end of another seller's, and `sites.seller_ref`, all
 * in one batch, and the same when run again. The last seller's courses close
 * to new buyers in the same step: a course never changes its seller, and
 * those who have one keep it (docs/COURSES.md, "A new owner"). False, with nothing changed,
 * when that seller stands at another site: an error for staff.
 */
export async function setSeller(
  db: D1Database,
  siteId: string,
  sellerId: string,
  at = new Date()
): Promise<boolean> {
  const now = at.toISOString();
  const others = `SELECT c.id FROM courses c WHERE c.site_id = ?2
    AND c.seller_id != ?1 AND EXISTS (SELECT 1 FROM site_sellers
      WHERE seller_id = ?1 AND site_id = ?2 AND to_at IS NULL)`;
  const [, , kept] = await db.batch([
    db
      .prepare(
        `UPDATE site_sellers SET to_at = ?3
         WHERE site_id = ?2 AND seller_id != ?1 AND to_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM site_sellers
           WHERE seller_id = ?1 AND site_id != ?2)`
      )
      .bind(sellerId, siteId, now),
    db
      .prepare(
        `INSERT INTO site_sellers (seller_id, site_id, from_at)
         VALUES (?1, ?2, ?3)
         ON CONFLICT (seller_id) DO UPDATE SET to_at = NULL
         WHERE site_id = excluded.site_id`
      )
      .bind(sellerId, siteId, now),
    db
      .prepare(
        `UPDATE sites SET seller_ref = ?1 WHERE id = ?2
         AND EXISTS (SELECT 1 FROM site_sellers
           WHERE seller_id = ?1 AND site_id = ?2 AND to_at IS NULL)`
      )
      .bind(sellerId, siteId),
    ...[
      `UPDATE course_prices SET state = 'closed', updated_at = ?3
       WHERE state = 'on_sale' AND course_id IN (${others})`,
      `UPDATE course_offers SET state = 'closed', updated_at = ?3
       WHERE state = 'on_sale' AND course_id IN (${others})`,
      `UPDATE courses SET state = 'closed_to_new', updated_at = ?3
       WHERE state = 'published' AND id IN (${others})`,
    ].map((sql) => db.prepare(sql).bind(sellerId, siteId, now)),
  ]);
  if (kept.meta.changes > 0) return true;
  console.error(
    JSON.stringify({ message: 'A seller stands at another site', siteId })
  );
  return false;
}

/**
 * Keeps the seller Buildbase has for the page's workspace (#771), once:
 * a ref already kept is never replaced here. True when it was written.
 */
export async function keepSellerRef(
  db: D1Database,
  siteId: string,
  sellerRef: string,
  at = new Date()
) {
  const site = await db
    .prepare('SELECT 1 AS yes FROM sites WHERE id = ?1 AND seller_ref IS NULL')
    .bind(siteId)
    .first();
  return site !== null && setSeller(db, siteId, sellerRef, at);
}

/** The site at a handle (its own, not a held one), for the staff screen. */
export async function siteIdByHandle(db: D1Database, handle: string) {
  const row = await db
    .prepare(
      `SELECT site_id AS siteId FROM handles WHERE handle = ?1 AND kind = 'site'`
    )
    .bind(handle.trim().toLowerCase())
    .first<{ siteId: string }>();
  return row?.siteId ?? null;
}
