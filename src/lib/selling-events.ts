// Selling events (#351): Buildbase's order, payout and seller events, taken
// by the same signed webhook as the billing events (#282,
// /api/webhooks/buildbase). handleBuildbaseWebhook (./billing-events.ts)
// checks the secret, the signature and the body first, then hands a selling
// event here, so nothing is read or written before the signature holds.
//
// Each event is kept once in `selling_events` (migration 0054): its id is the
// primary key, so a retry or a replay changes nothing. What is kept is ids
// and one word of state, never the buyer: a guest buyer's Buildbase id is
// their email, so `data.order.buyer` is not read at all, and neither are
// amounts or Stripe's failure message.
//
// Home reads two notices from it (`sellingNotices`): an open dispute, and a
// payout the bank turned down. A page's sales and refunds can be counted
// from it (`sellingCounts`); Levuche keeps no other sales counts yet.
//
// An order is matched to its page by its seller: Levuche's sellers are
// workspaces (Start selling, #187), and a page is one workspace. Failing
// that, by the seller id kept in `sites.seller_ref`, then by an item a Put
// on sale press named (`sale_confirmations`). seller.status_changed names
// only the seller id, so it matches a page only once `seller_ref` is kept.
//
// No Next.js and relative imports only, so it's tested in plain Node
// (./selling-events.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import { sellingDb, type SellingEnv } from './selling/db.ts';
import { noteFirstOrder } from './selling/first-order.ts';

/**
 * The selling events the app takes; the owner subscribes the webhook to
 * these in the Buildbase console (docs/SELLING.md).
 */
export const SELLING_EVENTS = [
  'order.paid',
  'order.refunded',
  'order.disputed',
  'order.fulfilled',
  'payout.failed',
  'payout.paid',
  'seller.status_changed',
] as const;
export type SellingEventName = (typeof SELLING_EVENTS)[number];

export const isSellingEvent = (name: string): name is SellingEventName =>
  (SELLING_EVENTS as readonly string[]).includes(name);

/**
 * What the app did with a selling event (selling_events.outcome):
 * - `recorded`: kept for the page it is about;
 * - `no-site`: no Levuche page matched it (kept, and logged, for the team).
 */
export const SELLING_OUTCOMES = ['recorded', 'no-site'] as const;
export type SellingOutcome = (typeof SELLING_OUTCOMES)[number];

/** The parts of a selling event the app keeps. */
export interface SellingEvent {
  id: string;
  name: SellingEventName;
  /** When Buildbase fired it; ISO, or null when the body had no time. */
  at: string | null;
  orderId: string | null;
  payoutId: string | null;
  sellerId: string | null;
  /** The seller's workspace, when the seller is one. */
  workspaceId: string | null;
  /** The order's items, to find the page when the seller doesn't. */
  itemIds: string[];
  /** One word: see the `state` column in migration 0054. */
  state: string | null;
}

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const STATE = /^[a-z_]{1,40}$/;
const EVENT_ID = /^evt_[A-Za-z0-9_-]{1,96}$/;

const text = (value: unknown, pattern: RegExp) =>
  typeof value === 'string' && pattern.test(value) ? value : null;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** A seller's workspace id, when its subject is a workspace. */
function workspaceOf(seller: Record<string, unknown>) {
  const subject = record(seller.subject);
  return subject.type === 'workspace' ? text(subject.id, ID) : null;
}

/** order.disputed: open while Buildbase's outcome is null, then won or lost. */
function disputeState(order: Record<string, unknown>) {
  const dispute = record(order.dispute);
  if (dispute.outcome === 'won' || dispute.outcome === 'lost')
    return dispute.outcome;
  return 'open';
}

/**
 * The selling event in a parsed, signed body, or null when it isn't one.
 * Reads only ids and states, defensively: a field missing or of the wrong
 * shape is null, never a throw.
 */
export function readSellingEvent(parsed: unknown): SellingEvent | null {
  const body = record(parsed);
  const id = text(body.id, EVENT_ID);
  const name = typeof body.event === 'string' ? body.event : '';
  if (!id || !isSellingEvent(name)) return null;
  const data = record(body.data);
  const at =
    typeof body.timestamp === 'number' && Number.isFinite(body.timestamp)
      ? new Date(body.timestamp * 1000).toISOString()
      : null;
  const event: SellingEvent = {
    id,
    name,
    at,
    orderId: null,
    payoutId: null,
    sellerId: null,
    workspaceId: null,
    itemIds: [],
    state: null,
  };
  if (name.startsWith('order.')) {
    // Never `order.buyer`: a guest's id there is their email.
    const order = record(data.order);
    const seller = record(order.seller);
    event.orderId = text(order._id, ID);
    event.sellerId = text(seller.id, ID);
    event.workspaceId = workspaceOf(seller);
    event.itemIds = (Array.isArray(order.lines) ? order.lines : [])
      .map((line) => text(record(line).itemId, ID))
      .filter((one): one is string => one !== null)
      .slice(0, 10);
    if (name === 'order.disputed') event.state = disputeState(order);
    if (name === 'order.refunded')
      event.state = order.paymentStatus === 'refunded' ? 'full' : 'partial';
  } else if (name.startsWith('payout.')) {
    const payout = record(data.payout);
    event.payoutId = text(payout.id, ID);
    event.sellerId = text(payout.sellerId, ID);
    event.workspaceId = workspaceOf(record(payout.seller));
    event.state = name === 'payout.failed' ? 'failed' : 'paid';
  } else {
    // seller.status_changed: the seller id, the new status and why.
    event.sellerId = text(data.sellerId, ID);
    event.state = text(data.status, STATE);
  }
  return event;
}

/** The page an event is about: by workspace, kept seller, then item. */
async function siteFor(
  db: D1Database,
  event: SellingEvent
): Promise<string | null> {
  if (event.workspaceId) {
    const row = await db
      .prepare('SELECT id FROM sites WHERE workspace_id = ?1')
      .bind(event.workspaceId)
      .first<{ id: string }>();
    if (row) return row.id;
  }
  if (event.sellerId) {
    const row = await db
      .prepare(
        `SELECT site_id AS id FROM site_sellers WHERE seller_id = ?1
         UNION ALL SELECT id FROM sites WHERE seller_ref = ?1 LIMIT 1`
      )
      .bind(event.sellerId)
      .first<{ id: string }>();
    if (row) return row.id;
  }
  if (event.itemIds.length) {
    const marks = event.itemIds.map((_, i) => `?${i + 1}`).join(', ');
    const row = await db
      .prepare(
        `SELECT site_id AS id FROM sale_confirmations
         WHERE item_id IN (${marks}) ORDER BY confirmed_at DESC LIMIT 1`
      )
      .bind(...event.itemIds)
      .first<{ id: string }>();
    if (row) return row.id;
  }
  return null;
}

/** An event's own time; now when it gives none that can be read. */
const timeOf = (at: string | null) => {
  const time = new Date(at ?? Number.NaN);
  return Number.isNaN(time.getTime()) ? new Date() : time;
};

const isDuplicate = (error: unknown) =>
  /UNIQUE constraint failed|PRIMARY KEY/i.test(
    error instanceof Error ? error.message : String(error)
  );

export interface SellingAnswer {
  status: number;
  body: Record<string, unknown>;
}

/**
 * One selling event, after handleBuildbaseWebhook checked its signature and
 * body. An id seen before answers 200 with `duplicate` and changes nothing;
 * an event for no Levuche page is kept as `no-site`, logged, and answers
 * 200, so Buildbase doesn't retry it.
 */
export async function takeSellingEvent(
  env: SellingEnv,
  parsed: unknown,
  /** Told of each event kept for a page, once. Never stops the answer. */
  onKept?: (siteId: string, event: SellingEvent) => Promise<unknown>
): Promise<SellingAnswer> {
  const selling = sellingDb(env);
  const event = readSellingEvent(parsed);
  if (!event) return { status: 400, body: { error: 'not-an-event' } };
  const seen = await selling
    .prepare('SELECT 1 AS seen FROM selling_events WHERE event_id = ?1')
    .bind(event.id)
    .first();
  if (seen) return { status: 200, body: { received: true, duplicate: true } };

  const siteId = await siteFor(env.DB, event);
  const outcome: SellingOutcome = siteId ? 'recorded' : 'no-site';
  // Before the event's own row: when this fails, Buildbase sends it again.
  if (siteId && event.name === 'order.paid')
    await noteFirstOrder(env.DB, siteId, timeOf(event.at));
  let fresh = true;
  try {
    await selling
      .prepare(
        `INSERT INTO selling_events
         (event_id, event, event_at, site_id, order_id, payout_id, seller_id, state, outcome)
         VALUES (?1, ?2, COALESCE(?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                 ?4, ?5, ?6, ?7, ?8, ?9)`
      )
      .bind(
        event.id,
        event.name,
        event.at,
        siteId,
        event.orderId,
        event.payoutId,
        event.sellerId,
        event.state,
        outcome
      )
      .run();
  } catch (error) {
    // The same id at the same moment: the first one stands.
    if (!isDuplicate(error)) throw error;
    fresh = false;
  }
  // Ids and one word only: never the buyer, amounts or Stripe's message.
  console.log(
    JSON.stringify({
      message: 'Buildbase selling event',
      event: event.name,
      id: event.id,
      outcome,
      state: event.state,
      order: event.orderId,
      site: siteId,
      duplicate: !fresh,
    })
  );
  if (fresh && siteId)
    try {
      await onKept?.(siteId, event);
    } catch {
      console.error('selling-event-hook-failed', event.name);
    }
  return fresh
    ? { status: 200, body: { received: true, outcome } }
    : { status: 200, body: { received: true, duplicate: true } };
}

/** Whether the site is this workspace's. */
const ownsSite = async (db: D1Database, workspaceId: string, siteId: string) =>
  (await db
    .prepare('SELECT 1 AS yes FROM sites WHERE id = ?1 AND workspace_id = ?2')
    .bind(siteId, workspaceId)
    .first()) !== null;

/** What Home tells the owner and admins about a page's selling. */
export interface SellingNotices {
  /** Orders whose dispute is open, newest first, at most 20. */
  disputes: { orderId: string; at: string }[];
  /** The latest payout the bank turned down, while no later one was paid. */
  payoutFailed: { at: string } | null;
}

/**
 * Home's selling notices for this workspace's page; nothing for another
 * workspace's. A dispute counts as open until its order's closing event
 * (won or lost) is kept, whichever came first. A failed payout counts
 * until a later payout reaches the bank (Buildbase's time in seconds, then
 * the order they came in).
 */
export async function sellingNotices(
  env: SellingEnv,
  workspaceId: string,
  siteId: string
): Promise<SellingNotices> {
  const selling = sellingDb(env);
  // Whose page it is is asked beside the rest, so Home waits for one trip.
  const [own, disputes, payout] = await Promise.all([
    ownsSite(env.DB, workspaceId, siteId),
    selling
      .prepare(
        `SELECT e.order_id AS orderId, MAX(e.event_at) AS at
         FROM selling_events e
         WHERE e.site_id = ?1 AND e.event = 'order.disputed'
         AND e.state = 'open' AND e.order_id IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM selling_events c
           WHERE c.site_id = e.site_id AND c.event = 'order.disputed'
           AND c.order_id = e.order_id AND c.state IN ('won', 'lost')
         )
         GROUP BY e.order_id ORDER BY at DESC LIMIT 20`
      )
      .bind(siteId)
      .all<{ orderId: string; at: string }>(),
    selling
      .prepare(
        `SELECT f.event_at AS at FROM selling_events f
         WHERE f.site_id = ?1 AND f.event = 'payout.failed'
         AND NOT EXISTS (
           SELECT 1 FROM selling_events p
           WHERE p.site_id = f.site_id AND p.event = 'payout.paid'
           AND (p.event_at > f.event_at
             OR (p.event_at = f.event_at AND p.received_at > f.received_at))
         )
         ORDER BY f.event_at DESC, f.received_at DESC LIMIT 1`
      )
      .bind(siteId)
      .first<{ at: string }>(),
  ]);
  if (!own) return { disputes: [], payoutFailed: null };
  return { disputes: disputes.results, payoutFailed: payout ?? null };
}

/** A page's orders paid and refunded in full, counted from the events. */
export interface SellingCounts {
  paid: number;
  refunded: number;
}

/**
 * How many of this workspace's page's orders were paid, and how many of
 * those refunded in full, counted once per order however often Buildbase
 * sent the event. Levuche keeps no other sales counts yet.
 */
export async function sellingCounts(
  env: SellingEnv,
  workspaceId: string,
  siteId: string
): Promise<SellingCounts> {
  const selling = sellingDb(env);
  const counted = selling
    .prepare(
      `SELECT
         COUNT(DISTINCT CASE WHEN e.event = 'order.paid' THEN e.order_id END) AS paid,
         COUNT(DISTINCT CASE WHEN e.event = 'order.refunded' AND e.state = 'full'
           THEN e.order_id END) AS refunded
       FROM selling_events e
       WHERE e.site_id = ?1`
    )
    .bind(siteId)
    .first<SellingCounts>();
  const [own, row] = await Promise.all([
    ownsSite(env.DB, workspaceId, siteId),
    counted,
  ]);
  if (!own) return { paid: 0, refunded: 0 };
  return { paid: row?.paid ?? 0, refunded: row?.refunded ?? 0 };
}
