/**
 * What a membership's events do (#385). Buildbase charges, tries a card
 * again and emails about a payment that failed; it says nothing of a free
 * trial, a renewal, a cancel or an end, and it goes on charging someone
 * whose money went back. So:
 *
 * - each `item_subscription.*` event taken here is one email to the member;
 * - a payment given back in full, or a dispute, ends what they pay;
 * - a creator or the team ends many at once (`endTogether`);
 * - the daily job (`runMemberNight`) says a trial or a year is about to be
 *   charged, ends the memberships of a page that's gone, and does again
 *   what didn't go through.
 *
 * Each is one row of `member_notices`, written first, so an event that
 * comes twice does nothing. The member's address is read from Buildbase's
 * event or answer and never kept or logged. Never throws. Relative imports
 * only: the app, the sites Worker and node's test runner all load it.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { formatPrice } from '../billing.ts';
import { readSellerContact } from '../seller-contact.ts';
import { MEMBER_EMAIL_WORDS } from '../selling-copy.ts';
import { askToSend, emailTaken } from '../transactional-email.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { senderName } from './mail-from.ts';
import { memberExtrasOn, type MemberExtrasEnv } from './member-extras.ts';
import {
  itemStop,
  membershipItems,
  readStops,
  type StopKind,
  stopOf,
  writeStop,
} from './member-stops.ts';
import { type MailSettings, mailDay } from './service-mails.ts';

/**
 * The membership events the app takes, and the email each one is. Not
 * `recovered`: Buildbase sends `renewed` too once a refused payment went
 * through, and `recovered` also when nothing was paid.
 */
const EVENT_KINDS = {
  'item_subscription.created': 'trial',
  'item_subscription.renewed': 'renewed',
  'item_subscription.canceled': 'cancelled',
  'item_subscription.resumed': 'kept',
  'item_subscription.ended': 'ended',
  'item_subscription.changed': 'moved',
} as const;
export type MemberEventName = keyof typeof EVENT_KINDS;
/** The owner subscribes the webhook to these (docs/SELLING.md). */
export const MEMBER_EVENTS = Object.keys(EVENT_KINDS) as MemberEventName[];
export const isMemberEvent = (name: string): name is MemberEventName =>
  Object.hasOwn(EVENT_KINDS, name);

export type MailKind =
  | (typeof EVENT_KINDS)[MemberEventName]
  | 'trial-ends'
  | 'year-ends'
  | 'each-year';
/** `money-back`: end it when its money went back. `page-gone`: since when. */
export type NoticeKind =
  MailKind | 'money-back' | 'page-gone' | 'second' | StopKind;

const DAY = 86_400_000;
/** Before a free trial is charged: a week for a long one. */
export const TRIAL_DAYS = 3;
export const LONG_TRIAL_DAYS = 7;
const LONG_TRIAL = 14;
/** Before a yearly membership renews. */
export const YEAR_DAYS = 30;
/**
 * How long after the day the yearly note to a monthly member may still go:
 * a refused card or a change of mind that week doesn't cost them the note.
 */
const YEAR_NOTE_DAYS = 30;
/** How long a page may be off before its members stop paying. */
export const PAGE_GONE_DAYS = 7;
/** An email later than this says something that's over. */
const LATE_DAYS = 5;
const TRIES = 8;
/** Kept this long, so an old event sent again still does nothing. */
const KEPT_DAYS = 90;
/** Pages of 100 memberships looked through for each status in a night. */
const NIGHT_PAGES = 200;
const NIGHT_EMAILS = 200;
const TIMEOUT_MS = 10_000;
/** Ended while the person who pressed waits; the daily job does the rest. */
const PRESS_ENDS = 200;
const PRESS_MS = 20_000;
const ENDS_AT_ONCE = 5;

type Fields = Record<string, unknown>;
const record = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Fields)
    : {};
const inside = (answer: unknown) => {
  const body = record(answer);
  return 'success' in body && 'data' in body ? body.data : answer;
};
const HEX24 = /^[0-9a-f]{24}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const EVENT_ID = /^evt_[A-Za-z0-9_-]{1,96}$/;
const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const idOf = (value: unknown, pattern = HEX24) =>
  typeof value === 'string' && pattern.test(value) ? value : null;
const timeOf = (value: unknown) => {
  const at = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? null : new Date(at).toISOString();
};
const minor = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
/** One line of someone else's words: no line breaks, no merge tags. */
const line = (value: unknown, max: number) => {
  const text = (typeof value === 'string' ? value : '')
    .replace(/\s+/g, ' ')
    .replace(/\{(?=\{)/g, '{ ')
    .replace(/\}(?=\})/g, '} ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

/** The parts of a membership the emails and the daily job use. */
export interface Paying {
  id: string;
  orderId: string;
  workspaceId: string;
  itemId: string | null;
  status: 'trialing' | 'active' | 'past_due' | 'ended';
  email: string | null;
  seller: string;
  /** "Fan club, Gold, monthly", as bought. */
  title: string;
  yearly: boolean;
  price: { amount: number; currency: string };
  /** What the next payment is, once a move that waits has happened. */
  next: number;
  startedAt: string | null;
  periodEnd: string | null;
  trialEnd: string | null;
  trialDays: number | null;
  /** Set to end, and when. */
  ending: boolean;
  endsAt: string | null;
  endReason: string | null;
}

/** A membership from Buildbase's own shape; null when it can't be one. */
export function readPaying(value: unknown): Paying | null {
  const sub = record(value);
  const id = idOf(sub._id);
  const orderId = idOf(sub.orderId);
  const subject = record(record(sub.seller).subject);
  const workspaceId =
    subject.type === 'workspace' ? idOf(subject.id, ID) : null;
  const amount = minor(sub.amount);
  const currency = String(sub.currency ?? '').toLowerCase();
  const { status } = sub;
  if (
    !id ||
    !orderId ||
    !workspaceId ||
    amount === null ||
    !/^[a-z]{3}$/.test(currency) ||
    (status !== 'trialing' &&
      status !== 'active' &&
      status !== 'past_due' &&
      status !== 'ended')
  )
    return null;
  const buyer = record(sub.buyer);
  const email = typeof buyer.email === 'string' ? buyer.email.trim() : '';
  const recurring = record(sub.recurring);
  const pending = record(record(sub.pendingChange).to);
  const label = line(sub.variantLabel, 80);
  return {
    id,
    orderId,
    workspaceId,
    itemId: idOf(sub.itemId),
    status,
    email: email.length <= 254 && EMAIL.test(email) ? email : null,
    seller: line(record(sub.seller).displayName, 60),
    title: [line(sub.itemTitle, 80), label].filter(Boolean).join(', '),
    yearly: recurring.interval === 'year',
    price: { amount, currency },
    next: minor(pending.amount) ?? minor(sub.nextPeriodAmount) ?? amount,
    startedAt: timeOf(sub.createdAt),
    periodEnd: timeOf(sub.currentPeriodEnd),
    trialEnd: timeOf(sub.trialEnd),
    trialDays: minor(recurring.trialDays),
    ending: sub.cancelAtPeriodEnd === true || timeOf(sub.endsAt) !== null,
    endsAt: timeOf(sub.endsAt) ?? timeOf(sub.currentPeriodEnd),
    endReason: typeof sub.endReason === 'string' ? sub.endReason : null,
  };
}

/** Whether an email still says something true of the membership now. */
function applies(kind: MailKind, one: Paying): boolean {
  const live = one.status === 'trialing' || one.status === 'active';
  switch (kind) {
    case 'trial':
      return one.status === 'trialing' && !!one.trialEnd && !one.ending;
    case 'trial-ends':
      return one.status === 'trialing' && !!one.trialEnd && !one.ending;
    case 'renewed':
      return one.status === 'active' && !!one.periodEnd;
    case 'year-ends':
    case 'each-year':
      return one.status === 'active' && !!one.periodEnd && !one.ending;
    // Ended at once instead: its own email says so. While a payment is
    // refused, the card may still be charged for this period.
    case 'cancelled':
      return live && one.ending && !!one.endsAt && !one.endReason;
    case 'kept':
      return live && !one.ending && !!one.periodEnd;
    // Never paid for, or Buildbase's own email about the card said it.
    case 'ended':
      return (
        one.status === 'ended' &&
        one.endReason !== 'payment_failed' &&
        one.endReason !== 'not_started'
      );
    case 'moved':
      return live && !!one.periodEnd;
  }
}

/** One email's subject and words. `link` is the page's "Your purchases". */
export function memberEmail(kind: MailKind, one: Paying, link: string | null) {
  const words = MEMBER_EMAIL_WORDS;
  const seller = one.seller || words.someone;
  const price = words.each(formatPrice(one.price), one.yearly);
  const next = words.each(
    formatPrice({ amount: one.next, currency: one.price.currency }),
    one.yearly
  );
  const day = mailDay(
    (kind === 'cancelled'
      ? one.endsAt
      : kind === 'trial' || kind === 'trial-ends'
        ? one.trialEnd
        : one.periodEnd) ?? new Date(0).toISOString()
  );
  const said: Record<MailKind, () => string> = {
    trial: () => words.trial.body(one.title, day, next),
    'trial-ends': () => words['trial-ends'].body(one.title, day, next),
    renewed: () => words.renewed.body(one.title, day),
    'year-ends': () => words['year-ends'].body(one.title, day, next),
    'each-year': () => words['each-year'].body(one.title, day, next),
    cancelled: () => words.cancelled.body(one.title, day),
    kept: () => words.kept.body(one.title, day, next),
    ended: () => words.ended.body(one.title),
    moved: () => words.moved.body(one.title, price),
  };
  return {
    subject: words[kind].subject(seller),
    text: [
      said[kind](),
      ...(link
        ? [`${kind === 'ended' ? words.look : words.manage} ${link}`]
        : []),
      words.soldBy(seller),
    ].join('\n\n'),
  };
}

/** `refused`: this address gets nothing from Buildbase, today or tomorrow. */
type Result = 'done' | 'again' | 'refused';

type MemberEnv = SellingEnv & MemberExtrasEnv;

interface Work {
  env: MemberEnv;
  settings: MailSettings;
}

const bearer = ({ settings }: Work) => ({
  authorization: `Bearer ${settings.config!.token}`,
  accept: 'application/json',
});

/** One of Buildbase's server routes; status 0 when it didn't answer. */
async function ask(
  work: Work,
  path: string,
  post?: { body: Fields; key: string }
): Promise<{ status: number; body: unknown }> {
  try {
    const answer = await (work.settings.fetchFn ?? fetch)(
      `${work.settings.config!.serverUrl}/api/v1/server/commerce/${path}`,
      {
        method: post ? 'POST' : 'GET',
        headers: {
          ...bearer(work),
          ...(post
            ? {
                'content-type': 'application/json',
                'idempotency-key': post.key,
              }
            : {}),
        },
        ...(post ? { body: JSON.stringify(post.body) } : {}),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    return {
      status: answer.status,
      body: inside(await answer.json().catch(() => null)),
    };
  } catch {
    return { status: 0, body: null };
  }
}

const readNow = async (work: Work, id: string) => {
  const { status, body } = await ask(work, `subscriptions/${id}`);
  return status === 200
    ? readPaying(body)
    : status === 404
      ? ('gone' as const)
      : null;
};

async function pageOf(db: D1Database, workspaceId: string) {
  return db
    .prepare(
      `SELECT h.handle AS handle, s.legal AS legal
       FROM sites s LEFT JOIN handles h
         ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.workspace_id = ?1 AND s.status != 'deleted'`
    )
    .bind(workspaceId)
    .first<{ handle: string | null; legal: string }>();
}

function replyTo(legal: string | undefined) {
  try {
    return readSellerContact(JSON.parse(legal ?? '{}'))?.email;
  } catch {
    return undefined;
  }
}

async function tell(
  work: Work,
  id: string,
  kind: MailKind,
  one: Paying
): Promise<Result> {
  if (!applies(kind, one) || !one.email) return 'done';
  const page = await pageOf(work.env.DB, one.workspaceId);
  const link = page?.handle
    ? `https://${work.settings.pageAddress(page.handle)}/account`
    : null;
  const contact = replyTo(page?.legal);
  const answer = await askToSend(
    work.settings.config!,
    {
      to: one.email,
      ...memberEmail(kind, one, link),
      fromName: senderName(one.seller || MEMBER_EMAIL_WORDS.someone),
      ...(contact ? { replyTo: contact } : {}),
      ...(memberExtrasOn(work.env) ? { mandatory: true as const } : {}),
    },
    `member-${id}`,
    work.settings.fetchFn
  );
  if (emailTaken(answer)) return 'done';
  console.error(`member-mail-failed ${kind}`, answer.status || 'network');
  // A sender, key or limit problem passes; a refused address doesn't.
  return answer.status === 422 ? 'refused' : 'again';
}

/**
 * Ends a membership at once, or when what's paid for runs out. Nothing is
 * paid for while a payment is refused, and waiting would charge the card
 * again: that one ends at once.
 */
async function end(
  work: Work,
  { id, status: stands }: Paying,
  when: 'now' | 'at_period_end'
): Promise<Result> {
  const mode = stands === 'past_due' ? 'now' : when;
  const { status } = await ask(work, `subscriptions/${id}/cancel`, {
    body: { mode },
    key: `member-end-${mode}-${id}`,
  });
  if (status >= 200 && status < 300) return 'done';
  // It may have ended meanwhile: the next look says so.
  console.error('member-end-failed', status || 'network');
  return 'again';
}

/**
 * Stops the payments of a member whose money went back: at once when their
 * latest payment was given back in full or lost in a dispute, and at the
 * end of the period while a dispute is open. A part of it given back, an
 * older renewal or the price of a move changes nothing. The first payment
 * is the order itself: Buildbase takes the access back with it, for good, so
 * nobody goes on paying after that.
 */
async function moneyBack(work: Work, one: Paying): Promise<Result> {
  if (one.status === 'ended') return 'done';
  const { status, body } = await ask(work, `orders/${one.orderId}`);
  if (status === 404) return 'done';
  const order = record(body);
  if (status !== 200 || !Array.isArray(order.payments)) return 'again';
  const latest = order.payments
    .map(record)
    .filter(({ kind }) => kind === 'full' || kind === 'renewal')
    .sort((a, b) => String(a.paidAt).localeCompare(String(b.paidAt)))
    .at(-1);
  const [paid, refunded] = [minor(latest?.amount), minor(latest?.refunded)];
  const dispute = record(order.dispute);
  if (dispute.outcome === 'lost') return end(work, one, 'now');
  const whole = order.paymentStatus === 'refunded';
  if (whole || (paid && refunded && refunded >= paid)) {
    // A refund still on its way can fail: until it's settled, only the
    // next payment is stopped.
    const waits =
      Array.isArray(order.refunds) &&
      order.refunds.some((each) => record(each).status === 'pending');
    if (!waits) return end(work, one, 'now');
    if (!one.ending) await end(work, one, 'at_period_end');
    return 'again';
  }
  if (order.dispute && dispute.outcome !== 'won' && !one.ending)
    return end(work, one, 'at_period_end');
  return 'done';
}

/** A refund that isn't settled yet, or that the daily job has still to end. */
const refundUnderWay = async (env: SellingEnv, about: string) =>
  !!(await sellingDb(env)
    .prepare(
      `SELECT 1 FROM member_notices
       WHERE about = ?1 AND kind = 'money-back' AND done_at IS NULL LIMIT 1`
    )
    .bind(about)
    .first());

/**
 * "It won't renew, and ends on that day" is wrong for someone being
 * refunded: they lose it as soon as the refund settles, and hear that then.
 */
const tellCancelled = async (work: Work, id: string, one: Paying) =>
  (await refundUnderWay(work.env, one.id))
    ? ('again' as const)
    : tell(work, id, 'cancelled', one);

const act = (work: Work, id: string, kind: NoticeKind, one: Paying) =>
  kind === 'money-back'
    ? moneyBack(work, one)
    : kind === 'page-gone' || kind === 'item-gone' || kind === 'taken-down'
      ? Promise.resolve<Result>('done')
      : kind === 'second'
        ? one.ending || one.status === 'ended'
          ? Promise.resolve<Result>('done')
          : end(work, one, 'at_period_end')
        : kind === 'cancelled'
          ? tellCancelled(work, id, one)
          : tell(work, id, kind, one);

/** Writes the row first; false when it's there already. */
async function claim(
  env: SellingEnv,
  id: string,
  kind: NoticeKind,
  about: string,
  now: Date
) {
  const { meta } = await sellingDb(env)
    .prepare(
      `INSERT INTO member_notices (id, kind, about, made_at, tries)
       VALUES (?1, ?2, ?3, ?4, 1) ON CONFLICT (id) DO NOTHING`
    )
    .bind(id, kind, about, now.toISOString())
    .run();
  return meta.changes > 0;
}

const finish = (env: SellingEnv, id: string, now: Date) =>
  sellingDb(env)
    .prepare('UPDATE member_notices SET done_at = ?2 WHERE id = ?1')
    .bind(id, now.toISOString())
    .run();

const isLate = (at: number, now: Date) => now.getTime() - at > LATE_DAYS * DAY;

export type Taken = 'done' | 'later' | 'duplicate' | 'ignored' | 'off';

/** The event in a signed body, as work on one membership; null for none. */
export function readMemberEvent(
  parsed: unknown
): { id: string; kind: NoticeKind; about: string; at: number } | null {
  const body = record(parsed);
  const id = idOf(body.id, EVENT_ID);
  const name = String(body.event ?? '');
  const data = record(body.data);
  if (!id) return null;
  const at = typeof body.timestamp === 'number' ? body.timestamp * 1000 : 0;
  if (name === 'order.refunded' || name === 'order.disputed') {
    const order = record(data.order);
    const about = idOf(order.subscriptionId);
    // Buildbase ends what it refused for the buyer's country by itself.
    return about && data.reason !== 'buyer_country'
      ? { id, kind: 'money-back', about, at }
      : null;
  }
  if (!isMemberEvent(name)) return null;
  const one = readPaying(data.subscription);
  if (!one || data.reason === 'buyer_country') return null;
  const kind = EVENT_KINDS[name];
  return applies(kind, one) ? { id, kind, about: one.id, at } : null;
}

/**
 * One event, after its signature was checked: its email goes, or a member
 * whose money went back stops paying. What doesn't go through stays for
 * the daily job, so Buildbase never has to send the event again.
 */
export async function takeMemberEvent(
  env: MemberEnv,
  settings: MailSettings,
  parsed: unknown,
  now = new Date()
): Promise<Taken> {
  const event = readMemberEvent(parsed);
  // An email about something long past; money that went back never is.
  if (!event || (event.kind !== 'money-back' && isLate(event.at, now)))
    return 'ignored';
  const work = { env, settings };
  if (!(await claim(env, event.id, event.kind, event.about, now)))
    return 'duplicate';
  if (!settings.config) return 'off';
  try {
    // As it stands now: events can come late, or in another order.
    const one = await readNow(work, event.about);
    const result: Result =
      one === 'gone'
        ? 'done'
        : one
          ? await act(work, event.id, event.kind, one)
          : 'again';
    if (result === 'again') return 'later';
    await finish(env, event.id, now);
    return 'done';
  } catch (error) {
    console.error(
      `member-event-failed ${event.kind}`,
      error instanceof Error ? error.name : 'unknown'
    );
    return 'later';
  }
}

export interface MemberNight {
  off?: 'no-key';
  failed?: string;
  /** Memberships looked at. */
  seen: number;
  /** Reminders of a payment to come that went. */
  reminded: number;
  /** Reminders Buildbase doesn't send to that address. */
  refused: number;
  /** Set to end: their page is gone, or it's a person's older one of two. */
  ended: number;
  /** Left over from events, and done now. */
  finished: number;
  /** Lists that couldn't be read, or not to their end. */
  unread: number;
}

const inDays = (at: string | null, days: number, now: Date) => {
  const left = at ? Date.parse(at) - now.getTime() : -1;
  // A day's grace: the job runs once a day, and never later than said.
  return left > 0 && left <= (days + 1) * DAY;
};

/** The day a membership turned a year or more old, for some days after. */
function yearDay(one: Paying, now: Date): string | null {
  if (!one.startedAt) return null;
  const began = new Date(one.startedAt);
  for (const year of [now.getUTCFullYear(), now.getUTCFullYear() - 1]) {
    if (year <= began.getUTCFullYear()) return null;
    const day = new Date(began);
    day.setUTCFullYear(year);
    if (day <= now && now.getTime() - day.getTime() <= YEAR_NOTE_DAYS * DAY)
      return day.toISOString();
  }
  return null;
}

/** The reminder a membership is due now, if any. */
export function reminderOf(one: Paying, now: Date): MailKind | null {
  if (one.ending) return null;
  if (one.status === 'trialing')
    return inDays(
      one.trialEnd,
      (one.trialDays ?? 0) > LONG_TRIAL ? LONG_TRIAL_DAYS : TRIAL_DAYS,
      now
    )
      ? 'trial-ends'
      : null;
  if (one.status !== 'active' || !one.periodEnd) return null;
  if (one.yearly)
    return inDays(one.periodEnd, YEAR_DAYS, now) ? 'year-ends' : null;
  return yearDay(one, now) ? 'each-year' : null;
}

/** The days off counted for a page that's live again start over. */
async function clearBack(env: SellingEnv) {
  const selling = sellingDb(env);
  const { results } = await selling
    .prepare(`SELECT id, about FROM member_notices WHERE kind = 'page-gone'`)
    .all<{ id: string; about: string }>();
  for (const { id, about } of results) {
    const site = await env.DB.prepare('SELECT status FROM sites WHERE id = ?1')
      .bind(about)
      .first<{ status: string }>();
    if (!site || site.status === 'live')
      await selling
        .prepare('DELETE FROM member_notices WHERE id = ?1')
        .bind(id)
        .run();
  }
}

/**
 * Which of these workspaces' pages members can't open any more. A few days
 * off is a break; longer, and nobody goes on paying for it. A deleted page
 * counts at once.
 */
async function gonePages(
  env: SellingEnv,
  workspaceIds: readonly string[],
  now: Date
): Promise<Set<string>> {
  const gone = new Set<string>();
  const selling = sellingDb(env);
  for (let at = 0; at < workspaceIds.length; at += 50) {
    const some = workspaceIds.slice(at, at + 50);
    const { results } = await env.DB.prepare(
      `SELECT id, workspace_id AS workspaceId, status FROM sites
       WHERE status != 'live'
       AND workspace_id IN (${some.map((_, i) => `?${i + 1}`).join(', ')})`
    )
      .bind(...some)
      .all<{ id: string; workspaceId: string; status: string }>();
    for (const site of results) {
      // Nobody can open their membership on a deleted page to cancel it.
      if (site.status === 'deleted') {
        gone.add(site.workspaceId);
        continue;
      }
      const id = `page:${site.id}`;
      await claim(env, id, 'page-gone', site.id, now);
      const since = await selling
        .prepare('SELECT made_at AS at FROM member_notices WHERE id = ?1')
        .bind(id)
        .first<{ at: string }>();
      if (since && now.getTime() - Date.parse(since.at) >= PAGE_GONE_DAYS * DAY)
        gone.add(site.workspaceId);
    }
  }
  return gone;
}

/**
 * People who pay twice on one page, by finishing two checkouts opened side
 * by side: all but the membership they joined last.
 */
export function secondOnes(all: readonly Paying[]): Set<string> {
  const last = new Map<string, Paying>();
  const older = new Set<string>();
  for (const one of all) {
    if (one.ending || !one.email || !one.startedAt) continue;
    const who = `${one.workspaceId} ${one.email.toLowerCase()}`;
    const other = last.get(who);
    if (!other) last.set(who, one);
    else if (other.startedAt! > one.startedAt) older.add(one.id);
    else {
      older.add(other.id);
      last.set(who, one);
    }
  }
  return older;
}

/** Ends one of them when its paid time does, once: they may keep both. */
async function endSecond(work: Work, one: Paying, now: Date) {
  const id = `second:${one.id}`;
  if (!(await claim(work.env, id, 'second', one.id, now))) return false;
  if ((await end(work, one, 'at_period_end')) !== 'done') return false;
  await finish(work.env, id, now);
  return true;
}

/** The memberships of one status; `whole` is false when some are missing. */
async function paying(work: Work, status: Paying['status'], itemId?: string) {
  const found: Paying[] = [];
  for (let page = 1; page <= NIGHT_PAGES; page++) {
    const { status: said, body } = await ask(
      work,
      `subscriptions?${new URLSearchParams({ status, ...(itemId ? { itemId } : {}), page: String(page), limit: '100' })}`
    );
    const { docs } = record(body);
    if (said !== 200 || !Array.isArray(docs)) return { found, whole: false };
    found.push(
      ...docs.map(readPaying).filter((one): one is Paying => one !== null)
    );
    if (docs.length < 100) return { found, whole: true };
  }
  return { found, whole: false };
}

export interface EndedTogether {
  ended: number;
  /** Not ended yet, or nobody could say: the daily job goes on with them. */
  left: boolean;
}

/**
 * Ends everyone's memberships of one item with their period, or a page's at
 * once. Kept first, so the daily job finishes what this can't, and catches
 * someone who pays on a page they opened before. Money already paid stays
 * where it is: refunding is the creator's.
 */
export async function endTogether(
  env: MemberEnv,
  settings: MailSettings,
  what: { workspaceId: string; by: string } & (
    { itemId: string } | { siteId: string }
  ),
  now = new Date()
): Promise<EndedTogether> {
  const work = { env, settings };
  const until = Date.now() + PRESS_MS;
  const [kind, about]: [StopKind, string] =
    'itemId' in what
      ? ['item-gone', itemStop(what.workspaceId, what.itemId)]
      : ['taken-down', what.siteId];
  await writeStop(env, { kind, about, by: what.by }, now);
  if (!settings.config) return { ended: 0, left: true };
  const items =
    'itemId' in what
      ? [what.itemId]
      : await membershipItems(env.DB, what.siteId);
  const read = await Promise.all(
    items.flatMap((id) =>
      (['trialing', 'active', 'past_due'] as const).map((status) =>
        paying(work, status, id)
      )
    )
  );
  const mine = read
    .flatMap(({ found }) => found)
    .filter(
      (one) =>
        one.workspaceId === what.workspaceId &&
        (kind === 'taken-down' || !one.ending)
    );
  let left = read.some(({ whole }) => !whole) || mine.length > PRESS_ENDS;
  let ended = 0;
  for (let at = 0; at < Math.min(mine.length, PRESS_ENDS); at += ENDS_AT_ONCE) {
    if (Date.now() > until) return { ended, left: true };
    const results = await Promise.all(
      mine
        .slice(at, at + ENDS_AT_ONCE)
        .map((one) =>
          end(work, one, kind === 'taken-down' ? 'now' : 'at_period_end')
        )
    );
    ended += results.filter((one) => one === 'done').length;
    left ||= results.some((one) => one !== 'done');
  }
  return { ended, left };
}

const failed = (what: string, error: unknown) =>
  console.error(what, error instanceof Error ? error.name : 'unknown');

/** What events left undone: read again, so nothing old is said. */
async function leftovers(work: Work, now: Date, night: MemberNight) {
  const selling = sellingDb(work.env);
  // Money that went back is never given up on.
  const { results } = await selling
    .prepare(
      `SELECT id, kind, about, made_at AS at FROM member_notices
       WHERE done_at IS NULL
       AND kind NOT IN ('page-gone', 'item-gone', 'taken-down')
       AND (tries < ?1 OR kind = 'money-back')
       ORDER BY tries, made_at LIMIT 100`
    )
    .bind(TRIES)
    .all<{ id: string; kind: NoticeKind; about: string; at: string }>();
  for (const { id, kind, about, at } of results)
    try {
      await selling
        .prepare('UPDATE member_notices SET tries = tries + 1 WHERE id = ?1')
        .bind(id)
        .run();
      const late = kind !== 'money-back' && isLate(Date.parse(at), now);
      const one = late ? 'gone' : await readNow(work, about);
      if (!one) continue;
      if (one !== 'gone' && (await act(work, id, kind, one)) === 'again')
        continue;
      await finish(work.env, id, now);
      if (one !== 'gone') night.finished += 1;
    } catch (error) {
      failed(`member-event-failed ${kind}`, error);
    }
}

/** One membership's reminder, once. */
async function remind(work: Work, one: Paying, now: Date, night: MemberNight) {
  const kind = reminderOf(one, now);
  if (!kind || night.reminded >= NIGHT_EMAILS) return;
  const day = (
    kind === 'trial-ends'
      ? one.trialEnd
      : kind === 'each-year'
        ? yearDay(one, now)
        : one.periodEnd
  )!;
  const id = `${kind}:${one.id}:${day.slice(0, 10)}`;
  if (!(await claim(work.env, id, kind, one.id, now))) return;
  const result = await tell(work, id, kind, one);
  if (result === 'again') return;
  await finish(work.env, id, now);
  night[result === 'done' ? 'reminded' : 'refused'] += 1;
}

/** The daily job's part. Counts only in what it answers. */
export async function runMemberNight(
  env: MemberEnv,
  settings: MailSettings,
  now = new Date()
): Promise<MemberNight> {
  const night: MemberNight = {
    seen: 0,
    reminded: 0,
    refused: 0,
    ended: 0,
    finished: 0,
    unread: 0,
  };
  const work = { env, settings };
  try {
    await sellingDb(env)
      .prepare(
        `DELETE FROM member_notices WHERE made_at < ?1
         AND kind NOT IN ('page-gone', 'item-gone', 'taken-down')
         AND (done_at IS NOT NULL OR kind != 'money-back')`
      )
      .bind(new Date(now.getTime() - KEPT_DAYS * DAY).toISOString())
      .run();
    if (!settings.config) return { ...night, off: 'no-key' };
    await leftovers(work, now, night);
    // Read whole before anything changes: an end would move the list.
    const all: Paying[] = [];
    for (const status of ['trialing', 'active', 'past_due'] as const) {
      const { found, whole } = await paying(work, status);
      all.push(...found);
      if (!whole) night.unread += 1;
    }
    night.seen = all.length;
    await clearBack(env);
    const gone = await gonePages(
      env,
      [...new Set(all.map((one) => one.workspaceId))],
      now
    );
    const twice = secondOnes(all);
    const stops = await readStops(env);
    for (const one of all)
      try {
        const stop = stopOf(one, stops);
        if (stop) {
          if ((await end(work, one, stop)) === 'done') night.ended += 1;
        } else if (twice.has(one.id) && (await endSecond(work, one, now)))
          night.ended += 1;
        else if (!gone.has(one.workspaceId))
          await remind(work, one, now, night);
        else if (
          !one.ending &&
          (await end(work, one, 'at_period_end')) === 'done'
        )
          night.ended += 1;
      } catch (error) {
        failed('member-night-failed', error);
      }
    return night;
  } catch (error) {
    return {
      ...night,
      failed: error instanceof Error ? error.name : 'unknown',
    };
  }
}
