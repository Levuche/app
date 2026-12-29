/**
 * Memberships ended together (#386): everyone's of one membership, when its
 * creator takes it off sale and asks for that, or a whole page's, when the
 * Levuche team takes the page down for abuse. Each is one row of
 * `member_notices`, written first and kept, so the daily job ends what the
 * press couldn't reach: a payment page still open at that moment, or a
 * Buildbase that didn't answer. Plain data and rows; the asking is in
 * member-notices.ts. Relative imports only: the sites Worker loads it too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { sellingDb, type SellingEnv } from './db.ts';

/** `item-gone`: with their period. `taken-down`: at once. */
export type StopKind = 'item-gone' | 'taken-down';

/**
 * What an `item-gone` is about: the membership in the workspace of whoever
 * pressed, so nobody's press reaches another creator's members.
 */
export const itemStop = (workspaceId: string, itemId: string) =>
  `${workspaceId} ${itemId}`;

const stopId = (kind: StopKind, about: string) =>
  `${kind === 'item-gone' ? 'item' : 'takedown'}:${about}`;

/**
 * Buildbase's clock and ours can differ by a little: someone who opened the
 * payment page in this time after the press counts as before it.
 */
const CLOCKS = 60_000;

/** Writes one, or writes it anew: a second press counts from then. */
export async function writeStop(
  env: SellingEnv,
  { kind, about, by }: { kind: StopKind; about: string; by: string },
  now: Date
) {
  await sellingDb(env)
    .prepare(
      `INSERT INTO member_notices (id, kind, about, made_at, tries, made_by)
       VALUES (?1, ?2, ?3, ?4, 1, ?5)
       ON CONFLICT (id) DO UPDATE SET made_at = ?4, made_by = ?5`
    )
    .bind(stopId(kind, about), kind, about, now.toISOString(), by)
    .run();
}

/** The membership is on sale again, or the page is back. */
export async function dropStop(env: SellingEnv, kind: StopKind, about: string) {
  await sellingDb(env)
    .prepare('DELETE FROM member_notices WHERE id = ?1')
    .bind(stopId(kind, about))
    .run();
}

/** Which of these pages had their memberships ended, and when. */
export async function takenDownAt(
  env: SellingEnv,
  siteIds: readonly string[]
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (let at = 0; at < siteIds.length; at += 50) {
    const some = siteIds.slice(at, at + 50);
    const { results } = await sellingDb(env)
      .prepare(
        `SELECT about, made_at AS at FROM member_notices
         WHERE id IN (${some.map((_, n) => `?${n + 1}`).join(', ')})`
      )
      .bind(...some.map((id) => stopId('taken-down', id)))
      .all<{ about: string; at: string }>();
    for (const one of results) found.set(one.about, one.at);
  }
  return found;
}

export interface Stops {
  /** The memberships taken off sale (`itemStop`), and when. */
  items: Map<string, string>;
  /** The workspaces of the pages taken down. */
  workspaces: Set<string>;
}

/**
 * Every one that still holds. A page that isn't paused or deleted any more
 * is back, so what was said of it goes.
 */
export async function readStops(env: SellingEnv): Promise<Stops> {
  const { results } = await sellingDb(env)
    .prepare(
      `SELECT kind, about, made_at AS at FROM member_notices
       WHERE kind IN ('item-gone', 'taken-down')`
    )
    .all<{ kind: StopKind; about: string; at: string }>();
  const stops: Stops = { items: new Map(), workspaces: new Set() };
  for (const { kind, about, at } of results) {
    if (kind === 'item-gone') {
      stops.items.set(about, at);
      continue;
    }
    const site = await env.DB.prepare(
      'SELECT status, workspace_id AS workspaceId FROM sites WHERE id = ?1'
    )
      .bind(about)
      .first<{ status: string; workspaceId: string }>();
    if (site?.status === 'paused' || site?.status === 'deleted')
      stops.workspaces.add(site.workspaceId);
    else await dropStop(env, 'taken-down', about);
  }
  return stops;
}

/** The parts of a membership that say whether it's one of them. */
export interface Stoppable {
  itemId: string | null;
  workspaceId: string;
  status: string;
  /** When its payment page was opened. */
  startedAt: string | null;
  ending: boolean;
}

/** How this membership has to end, if it has to. */
export function stopOf(
  one: Stoppable,
  stops: Stops
): 'now' | 'at_period_end' | null {
  if (one.status === 'ended') return null;
  if (stops.workspaces.has(one.workspaceId)) return 'now';
  const since = one.itemId
    ? stops.items.get(itemStop(one.workspaceId, one.itemId))
    : undefined;
  if (!since || one.ending) return null;
  // Someone who joined since it's back on sale has nothing to do with it.
  return !one.startedAt ||
    Date.parse(one.startedAt) <= Date.parse(since) + CLOCKS
    ? 'at_period_end'
    : null;
}

const HEX24 = /^[0-9a-f]{24}$/;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * How many people would go on paying for a membership: of Buildbase's list
 * of the subscriptions a workspace sells, those of this item not ended and
 * not set to end.
 */
export const goingOn = (members: readonly unknown[], itemId: string) =>
  members
    .map(record)
    .filter(
      (one) =>
        one.itemId === itemId &&
        (one.status === 'active' ||
          one.status === 'trialing' ||
          one.status === 'past_due') &&
        one.cancelAtPeriodEnd !== true &&
        !one.endsAt
    ).length;

/** The items a page ever sold as a membership, as its presses kept them. */
export async function membershipItems(
  db: D1Database,
  siteId: string
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT item_id AS id FROM sale_confirmations
       WHERE site_id = ?1 AND membership IS NOT NULL LIMIT 200`
    )
    .bind(siteId)
    .all<{ id: string }>();
  return results.map(({ id }) => id).filter((id) => HEX24.test(id));
}

/** Which of these pages ever sold a membership. */
export async function pagesWithMembers(
  db: D1Database,
  siteIds: readonly string[]
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let at = 0; at < siteIds.length; at += 50) {
    const some = siteIds.slice(at, at + 50);
    const { results } = await db
      .prepare(
        `SELECT DISTINCT site_id AS id FROM sale_confirmations
         WHERE membership IS NOT NULL
         AND site_id IN (${some.map((_, n) => `?${n + 1}`).join(', ')})`
      )
      .bind(...some)
      .all<{ id: string }>();
    for (const { id } of results) found.add(id);
  }
  return found;
}
