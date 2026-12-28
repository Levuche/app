/**
 * A buyer's memberships on one page (#383, #384), read from Buildbase's
 * answers: what stands, what they may open, and what comes next. Plain
 * data, no fetch and no ui.
 *
 * What someone may open is always the `access` a paid order gives now
 * (`holdings`), never the subscription's status: that access stays through
 * a trial, a failed payment's days of grace and a cancelled period already
 * paid for, and is gone after a refund. A course opens the same way with a
 * resource type of its own.
 */
import {
  MEMBERS_RESOURCE,
  MEMBERSHIP_TYPE,
  readMembersNote,
} from './memberships.ts';
import type { SoldTier, SoldTiers } from './member-tiers.ts';

export type MemberStatus =
  'trial' | 'active' | 'payment-failed' | 'ending' | 'ended';

/** An order to read, with the token that opens it. */
export interface MemberOrder {
  orderId: string;
  token: string;
}

export interface Member extends MemberOrder {
  /** Buildbase's subscription; its changes go by it, on our server only. */
  subscriptionId: string;
  itemId: string;
  /** The membership's name, as bought. */
  title: string;
  variantId: string;
  status: MemberStatus;
  /** Whether it opens the members area now. */
  opens: boolean;
  /** What each period costs, in minor units. */
  price: { amount: number; currency: string };
  /** ISO dates, by day. */
  trialEnds: string | null;
  endsOn: string | null;
  nextCharge: { amount: number; date: string } | null;
  /** Where a failed payment is paid: the payment provider's own page. */
  payUrl: string | null;
  /** It came with a free trial, used by now. */
  trial: boolean;
  /** The variant it moves to when this period ends, and when. */
  moves: { variantId: string; date: string } | null;
  /** For members only: the creator's welcome, and their group's invite. */
  welcome: string | null;
  community: string | null;
}

/** One buyer's memberships read at once: more than anyone has. */
export const MEMBERSHIPS_READ = 12;

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const record = (value: unknown): Fields => (isRecord(value) ? value : {});
const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(isRecord);
const text = (value: unknown, most: number) =>
  typeof value === 'string' && value.length <= most ? value : '';

/** Buildbase's answer without its `{ success, data }`, where it has one. */
const inside = (answer: unknown) =>
  isRecord(answer) && 'success' in answer && 'data' in answer
    ? answer.data
    : answer;

const HEX24 = /^[0-9a-f]{24}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TOKEN = /^[A-Za-z0-9_-]{8,200}$/;

/** The day of an ISO time, as pages show it; null when it isn't one. */
const day = (value: unknown): string | null => {
  const at = text(value, 40);
  return /^\d{4}-\d{2}-\d{2}T/.test(at) && !Number.isNaN(Date.parse(at))
    ? at.slice(0, 10)
    : null;
};
const minor = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;

/** An https address, or null. */
const https = (value: unknown): string | null => {
  try {
    const url = new URL(text(value, 2000));
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
};

/**
 * The orders on one page of an email's list that sold a membership of this
 * workspace, and whether there are more pages; null when the answer isn't
 * a list, so the page says to try again rather than "not a member".
 */
export function memberOrders(
  answer: unknown,
  workspaceId: string
): { orders: MemberOrder[]; more: boolean } | null {
  const page = inside(answer);
  if (!isRecord(page) || !Array.isArray(page.docs)) return null;
  const orders = list(page.docs).flatMap((doc): MemberOrder[] => {
    const subject = record(record(doc.seller).subject);
    const orderId = text(doc._id, 24);
    const token = text(doc.token, 200);
    return subject.type === 'workspace' &&
      subject.id === workspaceId &&
      list(doc.lines).some((line) => line.typeKey === MEMBERSHIP_TYPE) &&
      HEX24.test(orderId) &&
      TOKEN.test(token)
      ? [{ orderId, token }]
      : [];
  });
  const [total, at, limit] = [page.total, page.page, page.limit].map(Number);
  return { orders, more: total > at * limit };
}

/** Whether an order gives one of the page's own resources now. */
export const givesAccess = (
  holdings: readonly Fields[],
  resource: { type: string; id: string }
) =>
  holdings.some((one) => {
    const given = record(one.resource);
    return (
      one.kind === 'access' &&
      one.state === 'available' &&
      given.type === resource.type &&
      given.id === resource.id
    );
  });

/**
 * The membership an order bought, from the order read by its token; null
 * when it isn't this workspace's or holds none.
 */
export function readMember(
  answer: unknown,
  { orderId, token }: MemberOrder,
  workspaceId: string
): Member | null {
  const body = record(inside(answer));
  const order = record(body.order);
  const subject = record(record(order.seller).subject);
  const sub = record(body.subscription);
  const id = text(sub._id, 24);
  const itemId = text(sub.itemId, 64);
  const variantId = text(sub.variantId, 64);
  const currency = text(sub.currency, 3).toLowerCase();
  const amount = minor(sub.amount);
  if (
    order._id !== orderId ||
    subject.type !== 'workspace' ||
    subject.id !== workspaceId ||
    !HEX24.test(id) ||
    !ID.test(itemId) ||
    !ID.test(variantId) ||
    !/^[a-z]{3}$/.test(currency) ||
    amount === null
  )
    return null;
  const ending = sub.cancelAtPeriodEnd === true || day(sub.endsAt) !== null;
  const status: MemberStatus | null =
    sub.status === 'ended'
      ? 'ended'
      : sub.status === 'trialing' ||
          sub.status === 'active' ||
          sub.status === 'past_due'
        ? ending
          ? 'ending'
          : sub.status === 'past_due'
            ? 'payment-failed'
            : sub.status === 'trialing'
              ? 'trial'
              : 'active'
        : null;
  // Its checkout was never finished.
  if (!status) return null;
  const holdings = list(body.holdings);
  const opens = givesAccess(holdings, {
    type: MEMBERS_RESOURCE,
    id: workspaceId,
  });
  const note = readMembersNote(
    opens
      ? record(
          holdings.find(
            (one) => one.kind === 'message' && one.state === 'available'
          )?.content
        ).text
      : null
  );
  const periodEnd = day(sub.currentPeriodEnd);
  const pending = record(sub.pendingChange);
  const to = text(record(pending.to).variantId, 64);
  const moveDate = day(pending.effectiveAt);
  const moves =
    ID.test(to) && moveDate ? { variantId: to, date: moveDate } : null;
  // While a move waits, Buildbase still counts the next payment at the old
  // tier's price: what is charged then is the new one's.
  const next = moves
    ? minor(record(pending.to).amount)
    : minor(sub.nextPeriodAmount);
  return {
    orderId,
    token,
    subscriptionId: id,
    itemId,
    title: text(sub.itemTitle, 200),
    variantId,
    status,
    opens,
    price: { amount, currency },
    trialEnds: status === 'trial' ? (day(sub.trialEnd) ?? periodEnd) : null,
    endsOn:
      status === 'ending'
        ? (day(sub.endsAt) ?? periodEnd)
        : status === 'ended'
          ? day(sub.endedAt)
          : null,
    nextCharge:
      next !== null && periodEnd && (status === 'trial' || status === 'active')
        ? { amount: next, date: periodEnd }
        : null,
    trial: (minor(record(sub.recurring).trialDays) ?? 0) > 0,
    payUrl: status === 'payment-failed' ? https(sub.latestInvoiceUrl) : null,
    moves: status !== 'ending' && status !== 'ended' ? moves : null,
    ...note,
  };
}

/** The tiers that open sections for this buyer, the highest price first. */
export const heldTiers = (
  members: readonly Member[],
  sold: SoldTiers
): SoldTier[] =>
  members
    .filter((one) => one.opens)
    .flatMap((one) => sold.variant(one.itemId, one.variantId)?.tier ?? [])
    .sort((a, b) => b.amount - a.amount);

/** Another tier a member can move to, for the same period. */
export interface MoveTo {
  variantId: string;
  name: string;
  amount: number;
  currency: string;
}

/**
 * The tiers a member can move to now: those the page still sells, for the
 * period they pay by, but not while a payment failed or it's set to end,
 * when Buildbase refuses it. From monthly to yearly isn't a move: they
 * cancel and join again.
 */
export function movesFor(member: Member, sold: SoldTiers): MoveTo[] {
  if (member.status !== 'active' && member.status !== 'trial') return [];
  // One move at a time: the one that waits is taken back first.
  if (member.moves) return [];
  const period = sold.variant(member.itemId, member.variantId)?.period;
  const now = sold.now(member.itemId);
  if (!period || !now) return [];
  return now.terms.tiers.flatMap((tier): MoveTo[] => {
    const price = tier[period];
    return price && price.variantId !== member.variantId
      ? [
          {
            variantId: price.variantId,
            name: tier.name,
            amount: price.amount,
            currency: now.currency,
          },
        ]
      : [];
  });
}

/** What moving charges, from Buildbase's preview; null when it isn't one. */
export function readMovePreview(
  answer: unknown,
  variantId: string
): {
  dueNow: number;
  currency: string;
  amount: number;
  from: string | null;
} | null {
  const said = record(inside(answer));
  const to = record(said.to);
  const dueNow = minor(said.dueNow);
  const amount = minor(to.amount);
  const currency = text(said.currency, 3).toLowerCase();
  if (
    to.variantId !== variantId ||
    dueNow === null ||
    amount === null ||
    !/^[a-z]{3}$/.test(currency)
  )
    return null;
  return { dueNow, currency, amount, from: day(said.effectiveAt) };
}
