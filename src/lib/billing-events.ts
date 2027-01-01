// Buildbase's billing events (#282): the signed webhook at
// /api/webhooks/buildbase (src/app/api/webhooks/buildbase/route.ts) hands
// each delivery to handleBuildbaseWebhook. A page's $9 payment and its
// section packs are Buildbase add-ons on the page's workspace (#19, #196);
// when Buildbase takes one back (a refund, a dispute, an admin) or a
// time-boxed one ends, it sends addon.revoked or addon.expired, and a page
// whose `site` add-on went is taken offline here, the way Set offline does
// it, with the reason kept for its creator (sites.billing_hold). Every event
// is logged once for the Levuche team (table billing_events, /staff), and an
// event id seen before changes nothing. A page taken offline here is handed
// to `onTakenOffline` after the batch, which emails its creator
// (./billing-email.ts).
//
// No Next.js and relative imports only, so it's tested in plain Node
// (src/lib/billing-events.test.ts). The buyer receipt (#199) will act on
// order.paid too: in ./selling-events.ts, where order.paid now arrives.
//
// It also takes two account events for guests (#1113): user.deleted, when
// Buildbase removes a guest left idle, and workspace.deleted; both free the
// guest's pages that never went live (./guest-cleanup.ts).
//
// Selling events (#351: order.paid, order.refunded, order.disputed,
// order.fulfilled, payout.failed, payout.paid, seller.status_changed) come
// to the same endpoint: once the signature and body are checked here, they
// go to ./selling-events.ts and its own log, `selling_events`.
// affiliate.joined comes here too, for the email to a page's owner when a
// fan waits for their yes (./selling/fan-waiting.ts); it isn't logged. So
// do a membership's events (./selling/member-notices.ts). buyer.erased
// (app#1572) makes the app forget that buyer's orders, before the answer
// (./selling/erase-orders.ts).
import {
  type IAddOn,
  verifyStandardWebhook,
  verifyWebhookSignature,
} from '@buildbase/sdk';
import type { D1Database } from '@cloudflare/workers-types';
import { NO_BADGE_FEATURE, PAGES_FEATURE, SITE_FEATURE } from './billing.ts';
import { HOLD_WAS_CANCELLED, settleRefunded } from './cancel-store.ts';
import { lapseDomain } from './domain-store.ts';
import { DOMAIN_FEATURE } from './domains.ts';
import {
  freeableGuestPages,
  freeGuestPages,
  type GuestPages,
} from './guest-cleanup.ts';
import { isAddOnFeature, packOfFeature } from './packs.ts';
import type { FileBucket } from './files.ts';
import type { CoursesEnv } from './courses/erase.ts';
import {
  BUYER_ERASED,
  eraseOrders,
  readErasure,
} from './selling/erase-orders.ts';
import {
  FAN_JOINED,
  type FanWaiting,
  fanWaitingFrom,
} from './selling/fan-waiting.ts';
import { isMemberEvent } from './selling/member-notices.ts';
import {
  isSellingEvent,
  readSellingEvent,
  type SellingEvent,
  takeSellingEvent,
} from './selling-events.ts';

/** The events that do something here; any other is logged as `ignored`. */
export const BILLING_EVENTS = [
  'addon.revoked',
  'addon.expired',
  'payment.refunded',
  'user.deleted',
  'workspace.deleted',
] as const;
export type BillingEventName = (typeof BILLING_EVENTS)[number];

/**
 * What the app did with an event (billing_events.outcome):
 * - `offline`: a live page was taken offline;
 * - `held`: the page wasn't live (offline, paused or deleted), so it stays
 *   down and can't come back until it's bought again; unpublished pages
 *   can't publish unpaid anyway, so they get no hold;
 * - `badge-back`: the no-badge add-on went (#8), so the page shows the
 *   "Get your own page" badge again, at once;
 * - `pack-locked`: a section pack went, bought while packs were sold; its
 *   sections are free now, so nothing on the page changes;
 * - `domain-lapsed`: the page's own-domain year was refunded or ended
 *   (#590): its domain now sends visitors to the levuche.page address;
 * - `freed`: Buildbase removed an idle guest (#1113): their pages that
 *   never went live are removed for good, addresses freed;
 * - `kept`: Buildbase ended the rows but the workspace keeps the feature (a
 *   duplicate purchase past its cap, an upgrade or version move, the plan
 *   now includes it, or a refunded upgrade gave the older one back);
 * - `no-site`: no workspace named, or no Levuche page for it (for
 *   user.deleted: the guest left no page to free);
 * - `unmatched`: the add-on couldn't be told apart (not in the catalog);
 * - `logged`: kept for the team only: payment.refunded (see `decide`), an
 *   account deleted by its owner or an admin, or a deleted workspace whose
 *   page isn't an idle guest's;
 * - `ignored`: an event this endpoint doesn't handle.
 */
export const OUTCOMES = [
  'offline',
  'held',
  'pack-locked',
  'badge-back',
  'domain-lapsed',
  'freed',
  'kept',
  'no-site',
  'unmatched',
  'logged',
  'ignored',
] as const;
export type BillingOutcome = (typeof OUTCOMES)[number];

/** The largest body taken; Buildbase's events are a few kilobytes. */
export const WEBHOOK_MAX_BYTES = 64 * 1024;

/**
 * Revoke reasons that leave the workspace holding the feature: these never
 * take a page down. Any other reason, a new one included, does (failing
 * closed is safe: "Put back online" asks Buildbase again, so a page that is
 * still bought comes straight back).
 */
const KEEPS = new Set([
  'max_per_subject',
  'upgraded',
  'version_moved',
  'included_in_plan',
]);

/** An add-on in Buildbase's public catalog, as far as matching needs. */
export type CatalogAddOn = Pick<IAddOn, 'id' | 'slug' | 'items'>;

export interface WebhookInput {
  /** The raw body, exactly as received: the signature covers its bytes. */
  body: string;
  headers: Headers;
  /** The endpoint's signing secret (BUILDBASE_WEBHOOK_SECRET). */
  secret: string | undefined;
  env: CoursesEnv;
  /**
   * Buildbase's public add-on catalog, read only when an event names an
   * add-on by its slug alone. Null when it couldn't be read: the event is
   * then refused with 503, so Buildbase sends it again.
   */
  catalog: () => Promise<readonly CatalogAddOn[] | null>;
  /**
   * Called once when this event took a live page offline (outcome
   * `offline`), after the batch is written: never for a replay, a page that
   * wasn't live, or a kept or ignored event. The route emails the creator
   * from here (./billing-email.ts), after the answer. Best-effort: a throw
   * is logged and the answer stays 200.
   */
  onTakenOffline?: (takedown: Takedown) => Promise<unknown>;
  /**
   * Called once when this event freed an idle guest's pages (outcome
   * `freed`), after the batch is written: the route removes them for good
   * from here, after the answer (./delete-site.ts). Best-effort, like
   * `onTakenOffline`; what it misses goes with the next purge.
   */
  onFreed?: () => Promise<unknown>;
  /**
   * Called for each order.paid of a page's order, repeats included: custom
   * work's delivery time starts and its creator is told (#395,
   * ./selling/service-paid.ts, which does each once). Best-effort: the order
   * page and the daily job do the same.
   */
  onOrderPaid?: (paid: {
    orderId: string;
    at: string | null;
  }) => Promise<unknown>;
  /**
   * Called with the whole body for each event of a membership, and for an
   * order's refund or dispute, repeats included: the member's email goes,
   * or they stop paying (#385, ./selling/member-notices.ts, which does each
   * once). Best-effort: the daily job does what didn't go through.
   */
  onMemberEvent?: (parsed: unknown) => Promise<unknown>;
  /**
   * Called once for each sale, refund, dispute, delivery, payout or seller
   * change kept for a page, with the page's id. Best-effort.
   */
  onSellingEvent?: (siteId: string, event: SellingEvent) => Promise<unknown>;
  /**
   * Called for each affiliate.joined whose fan waits for a page's owner to
   * say yes (app#1022, ./selling/fan-waiting.ts), repeats included: its
   * email is sent once. Best-effort: the fan shows on Selling > Affiliates.
   */
  onFanWaiting?: (waiting: FanWaiting) => Promise<unknown>;
  /**
   * The bucket with the files delivered for custom work, asked for only
   * when a buyer was erased (app#1572).
   */
  files?: () => Promise<Pick<FileBucket, 'delete'>>;
}

/** A live page this event took offline, for the creator's email. */
export interface Takedown {
  eventId: string;
  workspaceId: string;
  siteId: string;
  /** Buildbase's reason, as kept in sites.billing_hold. */
  reason: string;
}

export interface WebhookAnswer {
  status: number;
  body: Record<string, unknown>;
}

const EVENT_ID = /^evt_[A-Za-z0-9_-]{1,96}$/;
const SLUG = /^[a-z0-9][a-z0-9_.-]{0,99}$/i;
const REASON = /^[a-z][a-z0-9_]{0,63}$/;
const ID = /^[A-Za-z0-9_-]{1,100}$/;

const text = (value: unknown, pattern: RegExp) =>
  typeof value === 'string' && pattern.test(value) ? value : null;

/** Checks the signature: Buildbase's own headers, or Standard Webhooks'. */
export function signedByBuildbase(
  body: string,
  headers: Headers,
  secret: string
) {
  const signature = headers.get('x-buildbase-signature');
  if (signature)
    return verifyWebhookSignature({
      body,
      signature,
      timestamp: headers.get('x-buildbase-timestamp'),
      secret,
    });
  const standard = headers.get('webhook-signature');
  if (standard)
    return verifyStandardWebhook({
      body,
      id: headers.get('webhook-id'),
      timestamp: headers.get('webhook-timestamp'),
      signature: standard,
      secret,
    });
  return false;
}

/** The event's parts the app keeps, read defensively from `data`. */
export interface BillingEvent {
  id: string;
  name: string;
  at: string | null;
  workspaceId: string | null;
  /** user.deleted: the Buildbase user removed. */
  userId: string | null;
  offerSlug: string | null;
  offerId: string | null;
  itemSlug: string | null;
  reason: string | null;
  /** addon.revoked: a refunded upgrade gave the older rows back. */
  restored: boolean;
  /** addon.revoked: every grant the purchase wrote. */
  grantIds: string[];
}

/** The event in a parsed body, or null when it isn't one. */
export function readEvent(parsed: unknown): BillingEvent | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const { id, event, timestamp, data } = parsed as Record<string, unknown>;
  const eventId = text(id, EVENT_ID);
  const name = text(event, /^[a-z][a-z0-9_.]{0,99}$/);
  if (!eventId || !name) return null;
  const d = (data && typeof data === 'object' ? data : {}) as Record<
    string,
    unknown
  >;
  const subject = (
    d.subject && typeof d.subject === 'object' ? d.subject : {}
  ) as Record<string, unknown>;
  const workspaceId =
    text(d.workspaceId, ID) ??
    (subject.type === 'workspace' ? text(subject.id, ID) : null);
  let reason: string | null = null;
  if (name === 'addon.expired') reason = 'expired';
  else if (name === 'addon.revoked')
    reason = text(d.reason, REASON) ?? 'unknown';
  else if (name === 'payment.refunded')
    reason = d.fullyRefunded === true ? 'full' : 'partial';
  // Who removed the account: self, admin or guest_expired.
  else if (name === 'user.deleted') reason = text(d.by, REASON) ?? 'unknown';
  return {
    id: eventId,
    name,
    at:
      typeof timestamp === 'number' && Number.isFinite(timestamp)
        ? new Date(timestamp * 1000).toISOString()
        : null,
    workspaceId,
    userId: name.startsWith('user.') ? text(d.userId, ID) : null,
    offerSlug: text(d.offerSlug, SLUG),
    offerId: text(d.offerId, ID),
    itemSlug: text(d.itemSlug, SLUG),
    reason,
    restored:
      Array.isArray(d.restoredGrantIds) && d.restoredGrantIds.length > 0,
    grantIds: (Array.isArray(d.grantIds) ? d.grantIds : [])
      .slice(0, 50)
      .filter((one): one is string => text(one, ID) !== null),
  };
}

/** The Levuche feature an add-on grants (site or pack-<name>), or null. */
export function featureOf(
  offer: Pick<CatalogAddOn, 'items'> | undefined
): string | null {
  const sold = (offer?.items ?? [])
    .filter((one) => one.itemKind === 'feature' && isAddOnFeature(one.itemSlug))
    .map((one) => one.itemSlug);
  // A site sold with several pages (#6) is about the page first: without it
  // nothing may be live.
  return sold.includes(SITE_FEATURE) ? SITE_FEATURE : (sold[0] ?? null);
}

/**
 * The feature an add-on event is about: addon.expired names its item;
 * addon.revoked names the offer only, so its feature is looked up in the
 * catalog by slug or id (an add-on is found by what it grants, never by a
 * slug in the code). `undefined` when the catalog couldn't be read.
 */
async function featureFor(
  event: BillingEvent,
  catalog: WebhookInput['catalog']
): Promise<string | null | undefined> {
  const named =
    event.itemSlug && isAddOnFeature(event.itemSlug) ? event.itemSlug : null;
  // `pages` may come with the page itself in one add-on: ask which it was.
  if (named && named !== PAGES_FEATURE) return named;
  if (!event.offerSlug && !event.offerId) return named;
  const offers = await catalog();
  if (!offers) return undefined;
  return featureOf(
    offers.find(
      (offer) =>
        (event.offerSlug !== null && offer.slug === event.offerSlug) ||
        (event.offerId !== null && offer.id === event.offerId)
    )
  );
}

interface SiteRow {
  id: string;
  status: string;
}

const siteOf = (db: D1Database, workspaceId: string | null) =>
  workspaceId
    ? db
        .prepare('SELECT id, status FROM sites WHERE workspace_id = ?1')
        .bind(workspaceId)
        .first<SiteRow>()
    : Promise.resolve(null);

interface Decision {
  outcome: BillingOutcome;
  feature: string | null;
  site: SiteRow | null;
  /** Take the page down and keep the reason for its creator. */
  takeDown: boolean;
  /** Show the "Get your own page" badge again (#8). */
  badgeBack?: boolean;
  /** Free an idle guest's pages that never went live (#1113). */
  free?: GuestPages;
}

/**
 * What an event does. `undefined` when it can't be decided now (the
 * catalog couldn't be read): nothing is written and Buildbase retries.
 */
async function decide(
  event: BillingEvent,
  db: D1Database,
  catalog: WebhookInput['catalog']
): Promise<Decision | undefined> {
  const site = await siteOf(db, event.workspaceId);
  const none = { feature: null, site, takeDown: false };
  if (!(BILLING_EVENTS as readonly string[]).includes(event.name))
    return { ...none, outcome: 'ignored' };
  // A refund names a charge, not an add-on, and a charge can be a pack's.
  // When Buildbase takes an add-on back for a refund or a dispute it also
  // sends addon.revoked (reason refunded) naming the offer, and that is what
  // takes a page down; this one is kept for the team to see.
  if (event.name === 'payment.refunded') return { ...none, outcome: 'logged' };
  if (event.name === 'user.deleted' || event.name === 'workspace.deleted')
    return decideGuest(event, db, site);

  const feature = await featureFor(event, catalog);
  if (feature === undefined) return undefined;
  if (!feature) return { ...none, outcome: 'unmatched' };
  if (!site) return { ...none, feature, outcome: 'no-site' };
  const keeps =
    event.restored || (event.reason !== null && KEEPS.has(event.reason));
  if (keeps) return { feature, site, takeDown: false, outcome: 'kept' };
  if (packOfFeature(feature))
    return { feature, site, takeDown: false, outcome: 'pack-locked' };
  if (feature === NO_BADGE_FEATURE)
    return {
      feature,
      site,
      takeDown: false,
      badgeBack: true,
      outcome: 'badge-back',
    };
  // A domain year that simply ended needs nothing: the Worker reads
  // site_domains.paid_until, the end of the latest year held, so a renewed
  // page keeps its domain. A refund cuts the year short now; the next read
  // of Buildbase's held rows puts back any later year it still holds.
  if (feature === DOMAIN_FEATURE)
    return event.name === 'addon.revoked'
      ? { feature, site, takeDown: false, outcome: 'domain-lapsed' }
      : { feature, site, takeDown: false, outcome: 'logged' };
  // Several pages alone (#6): what's live stays, and the next publish asks
  // to buy them again.
  if (feature === PAGES_FEATURE)
    return { feature, site, takeDown: false, outcome: 'logged' };
  if (feature !== SITE_FEATURE)
    return { feature, site, takeDown: false, outcome: 'unmatched' };
  if (site.status === 'live')
    return { feature, site, takeDown: true, outcome: 'offline' };
  if (['offline', 'paused', 'deleted'].includes(site.status))
    return { feature, site, takeDown: true, outcome: 'held' };
  return { feature, site, takeDown: false, outcome: 'held' };
}

/**
 * An account event (#1113). Only Buildbase removing an idle guest frees
 * anything: an account its owner or an admin deleted is logged and its
 * pages are left as they are. A deleted workspace frees its page only when
 * a guest made it and it never went live, so a real account's page never
 * goes this way.
 */
async function decideGuest(
  event: BillingEvent,
  db: D1Database,
  site: SiteRow | null
): Promise<Decision> {
  const none = { feature: null, site, takeDown: false };
  if (event.name === 'user.deleted') {
    if (event.reason !== 'guest_expired' || !event.userId)
      return { ...none, outcome: 'logged' };
    const free = { guestId: event.userId };
    const ids = await freeableGuestPages(db, free);
    if (!ids.length) return { ...none, outcome: 'no-site' };
    return {
      ...none,
      // The log names a page when there is one; a guest rarely has more.
      site: ids.length === 1 ? { id: ids[0], status: 'unpublished' } : null,
      outcome: 'freed',
      free,
    };
  }
  if (!site || !event.workspaceId) return { ...none, outcome: 'no-site' };
  const free = { workspaceId: event.workspaceId };
  const ids = await freeableGuestPages(db, free);
  if (!ids.length) return { ...none, outcome: 'logged' };
  return { ...none, outcome: 'freed', free };
}

const isDuplicate = (error: unknown) =>
  /UNIQUE constraint failed|PRIMARY KEY/i.test(
    error instanceof Error ? error.message : String(error)
  );

/**
 * Logs the event and does what was decided, in one batch: the log row
 * first, so a second delivery of the same id fails on its primary key and
 * changes nothing. A live page goes offline as Set offline does it (only
 * live ↔ offline, the live version kept); a deleted one is brought back
 * offline, not live; a paused one stays paused and unpausing gives back
 * offline (src/lib/moderation.ts). False when the id was already logged.
 */
async function record(
  db: D1Database,
  event: BillingEvent,
  decision: Decision
): Promise<boolean> {
  const log = db
    .prepare(
      `INSERT INTO billing_events
       (event_id, event, event_at, workspace_id, site_id, feature, offer_slug, reason, outcome, user_id)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`
    )
    .bind(
      event.id,
      event.name,
      event.at,
      event.workspaceId,
      decision.site?.id ?? null,
      decision.feature,
      event.offerSlug,
      event.reason,
      decision.outcome,
      event.userId
    );
  const statements = [log];
  if (decision.free) statements.push(freeGuestPages(db, decision.free));
  if (decision.outcome === 'domain-lapsed' && decision.site)
    statements.push(lapseDomain(db, decision.site.id));
  if (decision.takeDown && decision.site)
    statements.push(
      db
        .prepare(
          `UPDATE sites SET
             status = CASE WHEN status = 'live' THEN 'offline' ELSE status END,
             status_before_delete = CASE
               WHEN status = 'deleted' AND status_before_delete = 'live' THEN 'offline'
               ELSE status_before_delete END,
             billing_hold = ?3,
             billing_hold_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?1 AND workspace_id = ?2
           AND status IN ('live', 'offline', 'paused', 'deleted')`
        )
        .bind(decision.site.id, event.workspaceId, event.reason ?? 'unknown')
    );
  if (decision.badgeBack && decision.site)
    statements.push(
      db
        .prepare(
          `UPDATE sites SET show_badge = 1,
             updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
           WHERE id = ?1 AND workspace_id = ?2 AND show_badge = 0`
        )
        .bind(decision.site.id, event.workspaceId)
    );
  // Something its creator cancelled (./cancel.ts) is paid back now.
  if (
    event.name === 'addon.revoked' &&
    event.reason === 'refunded' &&
    event.workspaceId &&
    event.grantIds.length
  )
    statements.push(settleRefunded(db, event.workspaceId, event.grantIds));
  try {
    await db.batch(statements);
    return true;
  } catch (error) {
    if (isDuplicate(error)) return false;
    throw error;
  }
}

const answer = (status: number, body: Record<string, unknown>) => ({
  status,
  body,
});

async function toldMember(input: WebhookInput, parsed: unknown) {
  try {
    await input.onMemberEvent?.(parsed);
  } catch {
    console.error('member-event-failed', 'hook');
  }
}

/**
 * A buyer Buildbase erased (app#1572). Done before the answer, unlike the
 * rest: anything but a 200 makes Buildbase send it again, and what it still
 * misses the nightly look does (sites/src/erased-buyers.ts).
 */
async function forgetBuyer(
  input: WebhookInput,
  parsed: unknown
): Promise<WebhookAnswer> {
  const erasure = readErasure((parsed as { data?: unknown }).data);
  if (!erasure) return answer(400, { error: 'not-an-erasure' });
  try {
    if (!input.files) throw new Error('No bucket');
    const done = await eraseOrders(
      input.env,
      await input.files(),
      erasure,
      'event'
    );
    // Counts only: never which orders.
    console.log(
      JSON.stringify({
        message: 'Erased buyer',
        orders: erasure.orderIds.length,
        done,
      })
    );
    return answer(
      200,
      done === 'duplicate'
        ? { received: true, duplicate: true }
        : { received: true }
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not forget an erased buyer',
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
    return answer(500, { error: 'not-erased' });
  }
}

/**
 * One delivery, start to end. The secret is checked first (none set: 503
 * and nothing read), then the signature over the raw body (401), then the
 * body. An id seen before answers 200 and changes nothing; an event this
 * endpoint doesn't handle is logged and answers 200, so Buildbase doesn't
 * retry it.
 */
export async function handleBuildbaseWebhook(
  input: WebhookInput
): Promise<WebhookAnswer> {
  const secret = input.secret?.trim();
  if (!secret) return answer(503, { error: 'not-configured' });
  if (input.body.length > WEBHOOK_MAX_BYTES)
    return answer(413, { error: 'too-large' });
  if (!signedByBuildbase(input.body, input.headers, secret))
    return answer(401, { error: 'invalid-signature' });

  let parsed: unknown;
  try {
    parsed = JSON.parse(input.body);
  } catch {
    return answer(400, { error: 'not-json' });
  }
  const event = readEvent(parsed);
  if (!event) return answer(400, { error: 'not-an-event' });
  const headerId = input.headers.get('x-buildbase-event-id');
  if (headerId && headerId !== event.id)
    return answer(400, { error: 'id-mismatch' });
  // A sale, refund, dispute, delivery, payout or seller change (#351): its
  // own log and replay check, after the same signature and body checks.
  if (isSellingEvent(event.name)) {
    const taken = await takeSellingEvent(
      input.env,
      parsed,
      input.onSellingEvent
    );
    const paid = event.name === 'order.paid' ? readSellingEvent(parsed) : null;
    if (paid?.orderId && taken.status === 200 && input.onOrderPaid)
      try {
        await input.onOrderPaid({ orderId: paid.orderId, at: paid.at });
      } catch {
        console.error('service-paid-failed', 'hook');
      }
    if (
      taken.status === 200 &&
      (event.name === 'order.refunded' || event.name === 'order.disputed')
    )
      await toldMember(input, parsed);
    return taken;
  }
  if (event.name === BUYER_ERASED) return forgetBuyer(input, parsed);
  // What a member pays changed (#385): its own row and replay check.
  if (isMemberEvent(event.name)) {
    await toldMember(input, parsed);
    return answer(200, { received: true });
  }
  // Someone joined an affiliate program: nothing of theirs is kept or logged.
  if (event.name === FAN_JOINED) {
    const waiting = fanWaitingFrom(parsed);
    if (waiting && input.onFanWaiting)
      try {
        await input.onFanWaiting(waiting);
      } catch {
        console.error('fan-waiting-failed', 'hook');
      }
    return answer(200, { received: true });
  }

  const { DB: db } = input.env;
  const seen = await db
    .prepare('SELECT 1 AS seen FROM billing_events WHERE event_id = ?1')
    .bind(event.id)
    .first();
  if (seen) return answer(200, { received: true, duplicate: true });

  const decision = await decide(event, db, input.catalog);
  if (!decision) return answer(503, { error: 'catalog-unavailable' });
  const fresh = await record(db, event, decision);
  // Ids and slugs only: the event's actor, workspace name and amounts stay
  // out of the logs.
  console.log(
    JSON.stringify({
      message: 'Buildbase billing event',
      event: event.name,
      id: event.id,
      outcome: decision.outcome,
      feature: decision.feature,
      reason: event.reason,
      duplicate: !fresh,
    })
  );
  if (
    fresh &&
    decision.outcome === 'offline' &&
    decision.site &&
    event.workspaceId &&
    input.onTakenOffline
  ) {
    try {
      await input.onTakenOffline({
        eventId: event.id,
        workspaceId: event.workspaceId,
        siteId: decision.site.id,
        reason: event.reason ?? 'unknown',
      });
    } catch {
      console.error('billing-email-failed', 'hook');
    }
  }
  if (fresh && decision.outcome === 'freed' && input.onFreed) {
    try {
      await input.onFreed();
    } catch {
      console.error('guest-purge-failed', 'hook');
    }
  }
  return fresh
    ? answer(200, { received: true, outcome: decision.outcome })
    : answer(200, { received: true, duplicate: true });
}

export interface BillingLogEntry {
  eventId: string;
  event: string;
  handle: string | null;
  feature: string | null;
  reason: string | null;
  outcome: BillingOutcome;
  receivedAt: string;
}

/** The latest billing events across every page, newest first, for /staff. */
export async function billingEventLog(db: D1Database, limit = 50) {
  const { results } = await db
    .prepare(
      `SELECT b.event_id AS eventId, b.event, h.handle, b.feature, b.reason,
       b.outcome, b.received_at AS receivedAt FROM billing_events b
       LEFT JOIN handles h ON h.site_id = b.site_id AND h.kind = 'site'
       ORDER BY b.received_at DESC, b.rowid DESC LIMIT ?1`
    )
    .bind(limit)
    .all<BillingLogEntry>();
  return results;
}

export interface BillingHold {
  reason: string;
  at: string | null;
  /** Whether the page's own people cancelled it, and it was paid back. */
  cancelled: boolean;
}

/**
 * Why Levuche took this workspace's page offline, for its creator: the
 * reason Buildbase gave and when. Null unless the page is offline with a
 * hold, or when it isn't this workspace's.
 */
export async function billingHold(
  db: D1Database,
  workspaceId: string,
  siteId: string
): Promise<BillingHold | null> {
  const row = await db
    .prepare(
      `SELECT s.billing_hold AS reason, s.billing_hold_at AS at,
         ${HOLD_WAS_CANCELLED} AS cancelled
       FROM sites s
       WHERE s.id = ?1 AND s.workspace_id = ?2 AND s.status = 'offline'
       AND s.billing_hold IS NOT NULL`
    )
    .bind(siteId, workspaceId)
    .first<Omit<BillingHold, 'cancelled'> & { cancelled: number }>();
  return row ? { ...row, cancelled: row.cancelled === 1 } : null;
}

/** Why the page was taken down, in the creator's words. */
export function holdWords(reason: string, cancelled = false) {
  if (cancelled)
    return 'It was cancelled, and we’ve sent the money back, so it’s no longer bought.';
  if (reason === 'refunded')
    return 'Its payment was refunded or disputed, so it’s no longer bought.';
  if (reason === 'expired')
    return 'The time it was bought for has ended, so it’s no longer bought.';
  if (reason === 'payment_not_completed')
    return 'Its payment didn’t go through, so it isn’t bought.';
  return 'Its purchase was taken back, so it’s no longer bought.';
}

/** What each outcome means on the staff screen. */
export const OUTCOME_WORDS: Record<BillingOutcome, string> = {
  offline: 'Page taken offline',
  held: 'Page wasn’t live; kept down until bought again',
  'pack-locked': 'Pack sections need a fix before the next publish',
  'badge-back': 'The page shows the badge again',
  'domain-lapsed': 'Own domain now sends visitors to the levuche.page address',
  freed: 'Idle guest removed: their unpublished pages are removed for good',
  kept: 'Nothing to do: the page still holds it',
  'no-site': 'No Levuche page for this workspace',
  unmatched: 'Add-on not recognised: check it in Buildbase',
  logged: 'Logged only (the add-on event does the rest)',
  ignored: 'Not an event Levuche handles',
};
