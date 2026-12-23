/*
 * A booked call on the order page (#371): Buildbase's booking as its buyer
 * reads it, what they may do with it now, and why a move or cancel was
 * refused. Plain data and functions, for the sites Worker and node's test
 * runner; the reads are in sites/src/order.ts.
 *
 * What a buyer may do is Buildbase's to say (`actions`), by the creator's
 * rules: nothing here works a rule out again.
 */
import { isZone } from './calls.ts';
import type { OrderLink } from './order.ts';

export type BookingStatus = 'held' | 'confirmed' | 'cancelled' | 'expired';

/** What the order page needs of a booking. */
export interface OrderCall {
  status: BookingStatus;
  start: string;
  end: string;
  /** The creator's zone. */
  timeZone: string;
  /** Places it takes. */
  places: number;
  moved: boolean;
  /** Its time has passed. */
  over: boolean;
  /** Where to join, when Buildbase has a link of its own for it. */
  joinUrl: string | null;
  /** What the buyer may do now, as Buildbase answers it. */
  canCancel: boolean;
  canMove: boolean;
  /** What a cancel now gives back. */
  refund: 'full' | 'none' | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const moment = (value: unknown) => {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
};
const STATUSES: readonly string[] = [
  'held',
  'confirmed',
  'cancelled',
  'expired',
];

/**
 * A booking from storefront.orders.booking.list, or the shorter one an
 * order's line carries, which says nothing a buyer may do; null when it
 * isn't one.
 */
export function readOrderCall(
  body: unknown,
  now = Date.now()
): OrderCall | null {
  if (!isRecord(body)) return null;
  const start = moment(body.start);
  const end = moment(body.end);
  if (
    !start ||
    !end ||
    end <= start ||
    !isZone(body.timeZone) ||
    !STATUSES.includes(String(body.status))
  )
    return null;
  const actions = isRecord(body.actions) ? body.actions : {};
  const meeting = isRecord(body.meeting) ? body.meeting : {};
  const url = typeof meeting.url === 'string' ? URL.parse(meeting.url) : null;
  return {
    status: body.status as BookingStatus,
    start,
    end,
    timeZone: body.timeZone,
    places:
      typeof body.seats === 'number' &&
      Number.isInteger(body.seats) &&
      body.seats > 0
        ? body.seats
        : 1,
    moved: typeof body.rescheduled === 'number' && body.rescheduled > 0,
    over: Date.parse(end) <= now,
    joinUrl: url?.protocol === 'https:' ? url.href : null,
    canCancel: actions.cancel === true,
    canMove: actions.reschedule === true,
    refund:
      actions.refund === 'full' || actions.refund === 'none'
        ? actions.refund
        : null,
  };
}

/** A change of a booking: its page and its press. */
export type CallChange = 'move' | 'cancel';

/** Why a change wasn't made, or what else to know, said on the order page. */
export type CallNote =
  /** The creator's rules don't let the buyer, or not any more. */
  | 'cancel-closed'
  | 'move-closed'
  /** It was moved as many times as the creator allows. */
  | 'move-limit'
  /** It has started, or was cancelled already. */
  | 'started'
  | 'not-active'
  /** Something changed meanwhile: look again. */
  | 'changed'
  /** Cancelled, but the money didn't go back by itself. */
  | 'refund-failed';

/** What Buildbase's refusal of a change means for the buyer. */
export type ChangeRefusal =
  | CallNote
  /** The new time isn't free, or no longer is: pick another. */
  | 'slot-taken'
  /** The new time is too close to now for this creator's rules. */
  | 'too-soon'
  | 'failed';

const REFUSALS: Readonly<Record<string, ChangeRefusal>> = {
  booking_not_active: 'not-active',
  booking_past: 'started',
  cancel_not_allowed: 'cancel-closed',
  cancel_window_closed: 'cancel-closed',
  cancel_needs_app_owner: 'cancel-closed',
  reschedule_not_allowed: 'move-closed',
  reschedule_window_closed: 'move-closed',
  reschedule_limit: 'move-limit',
  reschedule_into_cancel_window: 'too-soon',
  slot_required: 'slot-taken',
  slot_invalid: 'slot-taken',
  slot_too_soon: 'slot-taken',
  slot_too_far: 'slot-taken',
};

export function changeRefusal(
  code: string | null,
  problems: readonly { code?: string }[] = []
): ChangeRefusal {
  if (code === 'SLOT_UNAVAILABLE') return 'slot-taken';
  if (code === 'BOOKING_NOT_FOUND') return 'not-active';
  if (code === 'ORDER_STATE_CONFLICT' || code === 'BOOKING_CALENDAR_MOVING')
    return 'changed';
  for (const one of problems)
    if (one.code && Object.hasOwn(REFUSALS, one.code))
      return REFUSALS[one.code];
  return 'failed';
}

/** The order page, or its move or cancel page: a path that opens the order. */
export function orderChangePath(
  orderPath: string,
  link: OrderLink,
  change: CallChange | null,
  tz?: string
) {
  const query = new URLSearchParams({ order: link.orderId, token: link.token });
  if (tz) query.set('tz', tz);
  return `${orderPath}${change ? `/${change}` : ''}?${query}`;
}
