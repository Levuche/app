/**
 * Selling > Members (#386): who pays for the page's memberships, as
 * Buildbase's list of the subscriptions a workspace sells has them. Plain
 * data: no fetch, nothing kept.
 */
import type { SoldTiers } from './member-tiers.ts';
import type { MembershipPeriod } from './memberships.ts';

/** How a member stands, in the order the screen's filters show them. */
export const MEMBER_GROUPS = [
  'active',
  'trial',
  'payment-failed',
  'ending',
  'ended',
] as const;
export type MemberGroup = (typeof MEMBER_GROUPS)[number];

export interface MemberRow {
  /** Buildbase's subscription. */
  id: string;
  orderId: string;
  name: string | null;
  email: string | null;
  /** The membership's name and the tier they have. */
  title: string;
  tier: string | null;
  period: MembershipPeriod;
  /** What each period costs them, in minor units. */
  amount: number;
  currency: string;
  group: MemberGroup;
  /** ISO times. */
  since: string | null;
  /** When the next payment comes, a trial's first one included. */
  next: string | null;
  /** When it ends or ended. */
  ends: string | null;
  /** The tier it moves to when this period ends. */
  movesTo: string | null;
}

type Fields = Record<string, unknown>;
const record = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : {};
const text = (value: unknown, most = 200) =>
  typeof value === 'string' && value.trim()
    ? value.trim().slice(0, most)
    : null;
const time = (value: unknown) => {
  const at = text(value, 40);
  return at && !Number.isNaN(Date.parse(at)) ? at : null;
};

const HEX24 = /^[0-9a-f]{24}$/;

/** One row; null for a checkout never finished, or one that can't be read. */
export function memberRow(value: unknown, sold: SoldTiers): MemberRow | null {
  const sub = record(value);
  const buyer = record(sub.buyer);
  const { status, amount } = sub;
  const id = text(sub._id, 24) ?? '';
  const orderId = text(sub.orderId, 24) ?? '';
  const currency = (text(sub.currency, 3) ?? '').toLowerCase();
  if (
    !HEX24.test(id) ||
    !HEX24.test(orderId) ||
    !/^[a-z]{3}$/.test(currency) ||
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount < 0
  )
    return null;
  const live =
    status === 'active' || status === 'trialing' || status === 'past_due';
  if (!live && status !== 'ended') return null;
  const ending = sub.cancelAtPeriodEnd === true || time(sub.endsAt) !== null;
  const group: MemberGroup = !live
    ? 'ended'
    : ending
      ? 'ending'
      : status === 'past_due'
        ? 'payment-failed'
        : status === 'trialing'
          ? 'trial'
          : 'active';
  const itemId = text(sub.itemId, 64) ?? '';
  const tierOf = (variantId: unknown) =>
    sold.variant(itemId, text(variantId, 64) ?? '');
  const has = tierOf(sub.variantId);
  const to = record(record(sub.pendingChange).to);
  return {
    id,
    orderId,
    name: text(buyer.name),
    // A guest's id is their email until they have an account.
    email:
      text(buyer.email, 254) ??
      (buyer.type === 'guest' && String(buyer.id).includes('@')
        ? text(buyer.id, 254)
        : null),
    title: text(sub.itemTitle) ?? '',
    tier: has?.tier.name ?? text(sub.variantLabel),
    period:
      has?.period ??
      (record(sub.recurring).interval === 'year' ? 'year' : 'month'),
    amount,
    currency,
    group,
    since: time(sub.createdAt),
    next:
      group === 'active' || group === 'trial'
        ? time(sub.currentPeriodEnd)
        : null,
    ends:
      group === 'ending'
        ? (time(sub.endsAt) ?? time(sub.currentPeriodEnd))
        : group === 'ended'
          ? time(sub.endedAt)
          : null,
    movesTo:
      live && !ending && to.variantId
        ? (tierOf(to.variantId)?.tier.name ?? text(to.variantLabel))
        : null,
  };
}

/** The rows of one group, or all but the ended ones first. */
export function membersShown(
  rows: readonly MemberRow[],
  asked: string | undefined
): {
  rows: MemberRow[];
  group: MemberGroup | '';
  counts: Record<MemberGroup, number>;
} {
  const group = MEMBER_GROUPS.find((one) => one === asked) ?? '';
  const counts = Object.fromEntries(
    MEMBER_GROUPS.map((one) => [
      one,
      rows.filter((row) => row.group === one).length,
    ])
  ) as Record<MemberGroup, number>;
  const over = (row: MemberRow) => Number(row.group === 'ended');
  return {
    group,
    counts,
    rows: rows
      .filter((row) => !group || row.group === group)
      // Buildbase lists the newest first; the ones that ended go last.
      .toSorted((a, b) => over(a) - over(b)),
  };
}
