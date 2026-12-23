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

/** The kill switch, as stored; off when its row is missing (fail closed). */
export async function readKillSwitch(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare(`SELECT value FROM ops_flags WHERE name = 'selling'`)
    .first<{ value: 0 | 1 }>();
  return row?.value === 1;
}

/**
 * Flips the kill switch (staff only: the caller checks isStaff) and keeps
 * who did it in selling_switches.
 */
export async function setKillSwitch(
  db: D1Database,
  on: boolean,
  actor: string
) {
  const value = on ? 1 : 0;
  await db.batch([
    db
      .prepare(
        `UPDATE ops_flags SET value = ?1, updated_by = ?2,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE name = 'selling'`
      )
      .bind(value, actor),
    db
      .prepare(
        `INSERT INTO selling_switches (id, site_id, switch, value, actor)
         VALUES (?1, NULL, 'ops_flags.selling', ?2, ?3)`
      )
      .bind(crypto.randomUUID(), value, actor),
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
        switch: 'ops_flags.selling' | 'sites.selling_allowed';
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
 * Keeps the seller Buildbase has for the page's workspace (#771), once:
 * a ref already kept is never replaced here. True when it was written.
 */
export async function keepSellerRef(
  db: D1Database,
  siteId: string,
  sellerRef: string
) {
  const result = await db
    .prepare(
      `UPDATE sites SET seller_ref = ?2 WHERE id = ?1 AND seller_ref IS NULL`
    )
    .bind(siteId, sellerRef)
    .run();
  return (result.meta.changes ?? 0) > 0;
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
