/*
 * Calls and sessions (#369, part of #344): the Booking section sells a
 * `call` item, which Buildbase books by time on the creator's hours. Its
 * times, holds, emails and reminders are Buildbase's; this file reads the
 * item's calendar for the app (its length, zone and the buyer's rules) and
 * holds the defaults a new call starts with.
 *
 * The Booking section is also a plain card with a link (Calendly and the
 * like), which stays free and publishes as before: it sells only once a
 * product is picked (blocks.ts sellsHere).
 *
 * Plain data and functions with no imports, so the app, the sites Worker
 * and node's test runner share them.
 */

/** Buildbase's item type for a call or session (made by the owner). */
export const CALL_TYPE = 'call';

/** The section that sells a call, or links to a booking page. */
export const BOOKING_CARD = 'booking-card';

/** A buyer's cancel or move rule: until how long before the start. */
export interface CallCancel {
  minutesBefore: number;
  /** What a cancel in time gives back. */
  refund: 'full' | 'none';
}
export interface CallMove {
  minutesBefore: number;
  maxTimes: number;
}

/** An item's calendar, trimmed to what the app shows and compares. */
export interface CallTimes {
  /** The creator's zone, an IANA name: the hours are in it. */
  timeZone: string;
  /** One slot, in minutes. */
  slotMinutes: number;
  /** Kept free around each slot, both sides together. */
  gapMinutes: number;
  /** People a time takes: 1 for a call, more for a group session. */
  seats: number;
  /** How far ahead buyers can book, in days. */
  daysAhead: number;
  /** Null when buyers can't cancel, or can't move, themselves. */
  cancel: CallCancel | null;
  move: CallMove | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown, least: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= least;

/** Whether the runtime knows this time zone. */
export function isZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * Zones an engine may still list by an older name, by the name in use now:
 * Chrome and the sites Worker say Asia/Calcutta, never Asia/Kolkata.
 */
const ZONE_NOW: Record<string, string> = {
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Godthab': 'America/Nuuk',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
};

/** A zone by the name in use now, where the runtime knows that name. */
export function zoneNow(zone: string): string {
  const name = Object.hasOwn(ZONE_NOW, zone) ? ZONE_NOW[zone] : zone;
  return isZone(name) ? name : zone;
}

let zoneList: readonly string[] | undefined;

/** Every zone the runtime knows and UTC, each once, by its name now. */
export function allZones(): readonly string[] {
  zoneList ??= [
    ...new Set([...Intl.supportedValuesOf('timeZone').map(zoneNow), 'UTC']),
  ].sort();
  return zoneList;
}

/** An item's `booking` as the app needs it, or null when it has none. */
export function readCallTimes(booking: unknown): CallTimes | null {
  if (!isRecord(booking)) return null;
  const { timeZone, slotMinutes, buyerCancel, buyerReschedule } = booking;
  if (!isZone(timeZone) || !whole(slotMinutes, 1)) return null;
  const gap = [booking.bufferMinutes, booking.bufferBeforeMinutes];
  return {
    timeZone: zoneNow(timeZone),
    slotMinutes,
    gapMinutes: gap.reduce<number>(
      (sum, one) => sum + (whole(one, 0) ? one : 0),
      0
    ),
    seats: whole(booking.seatsPerSlot, 1) ? booking.seatsPerSlot : 1,
    // Buildbase's own when unset.
    daysAhead: whole(booking.maxDaysAhead, 1) ? booking.maxDaysAhead : 60,
    cancel:
      isRecord(buyerCancel) && whole(buyerCancel.minutesBefore, 0)
        ? {
            minutesBefore: buyerCancel.minutesBefore,
            refund: buyerCancel.refund === 'full' ? 'full' : 'none',
          }
        : null,
    move:
      isRecord(buyerReschedule) &&
      whole(buyerReschedule.minutesBefore, 0) &&
      whole(buyerReschedule.maxTimes, 1)
        ? {
            minutesBefore: buyerReschedule.minutesBefore,
            maxTimes: buyerReschedule.maxTimes,
          }
        : null,
  };
}

/** A Buildbase item's times when it is a call, else null. */
export const callOf = (item: Record<string, unknown>): CallTimes | null =>
  item.typeKey === CALL_TYPE ? readCallTimes(item.booking) : null;

/** A Buildbase variant's slots in a row, only when it names them. */
export const slotsOf = (
  variant: Record<string, unknown>
): { bookingSlots?: number } =>
  whole(variant.bookingSlots, 2) ? { bookingSlots: variant.bookingSlots } : {};

/**
 * How long one booking of a variant lasts: its slots in a row (Buildbase's
 * `bookingSlots`, 1 when unset) with the gaps between them, as Buildbase's
 * own runMinutes works it out.
 */
export function callMinutes(
  times: Pick<CallTimes, 'slotMinutes' | 'gapMinutes'>,
  bookingSlots?: unknown
): number {
  const slots = whole(bookingSlots, 1) ? bookingSlots : 1;
  return slots * times.slotMinutes + (slots - 1) * times.gapMinutes;
}

/** The parts of a length of time, in the largest units that fit exactly. */
export type Span = { value: number; unit: 'day' | 'hour' | 'minute' };
export function spanOf(minutes: number): Span {
  if (minutes >= 1440 && minutes % 1440 === 0)
    return { value: minutes / 1440, unit: 'day' };
  if (minutes >= 60 && minutes % 60 === 0)
    return { value: minutes / 60, unit: 'hour' };
  return { value: minutes, unit: 'minute' };
}

/** "24 hours", "2 days", "45 minutes": a notice, in words. */
export function spanWords(minutes: number): string {
  // A day's notice reads as hours, as people say it.
  const { value, unit } =
    minutes === 1440 ? { value: 24, unit: 'hour' } : spanOf(minutes);
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/** A call's length on its card and pages: "30 min", "1 hr", "1 hr 30 min". */
export function lengthWords(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} hr` : '', rest || !hours ? `${rest} min` : '']
    .filter(Boolean)
    .join(' ');
}

/**
 * The hours and rules a new call starts with (#344, open decision 5, as
 * recommended there): half-hour calls, weekdays 9 to 5, 12 hours' notice,
 * 60 days ahead; a buyer cancels until a day before for all their money
 * back, and moves until 2 hours before, twice; reminders a day and an hour
 * before. Every one can be changed in the product's form. The zone is the
 * creator's own choice, never read from the browser without asking.
 */
export function newCallTimes(timeZone: string) {
  const day = [{ from: '09:00', to: '17:00' }];
  return {
    timeZone,
    slotMinutes: 30,
    minNoticeMinutes: 720,
    maxDaysAhead: 60,
    seatsPerSlot: 1,
    weekly: { mon: day, tue: day, wed: day, thu: day, fri: day },
    buyerCancel: { minutesBefore: 1440, refund: 'full' as const },
    buyerReschedule: { minutesBefore: 120, maxTimes: 2 },
    reminders: [{ minutesBefore: 1440 }, { minutesBefore: 60 }],
  };
}

/**
 * A new call's variants with its first price set, in the currency's
 * smallest unit; 0 makes it a free call. Buildbase refuses to save even a
 * draft whose fixed price has no amount above 0, and its empty draft is
 * exactly that, so New call asks for the price before it saves.
 */
export function withCallPrice<
  P extends { mode: string; amount?: number },
  V extends { prices: P[] },
>(variants: readonly V[], amount: number): V[] {
  return variants.map((variant) => ({
    ...variant,
    prices: variant.prices.map((price) => {
      const next: P = { ...price, mode: amount > 0 ? 'fixed' : 'free' };
      if (amount > 0) next.amount = amount;
      else delete next.amount;
      return next;
    }),
  }));
}
