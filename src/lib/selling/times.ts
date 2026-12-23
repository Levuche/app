/*
 * Picking a time on the buy page (#370): which dates to read, the zone to
 * show, the addresses of each choice and Buildbase's free times as the page
 * needs them. The page runs no script, so every choice is a link: `?day=`,
 * `?slot=` (a start in UTC), `?from=` (the first date shown) and `?tz=`.
 *
 * Nothing here is trusted from the address: a zone the runtime doesn't
 * know, a date that isn't one and a time that isn't free all fall back.
 * Plain data and functions, so the app, the sites Worker and the tests
 * share them; the Buildbase read is in sites/src/buy.ts.
 */
import { type CallCancel, type CallMove, isZone, zoneNow } from './calls.ts';

/** A free time as Buildbase gives it, in UTC. */
export interface FreeTime {
  start: string;
  end: string;
  /** Places left on it. */
  remaining: number;
}

/** How many days of times one page shows. */
export const DAYS_SHOWN = 14;
/** The most days one read of Buildbase covers. */
export const DAYS_READ_MAX = 31;
/** The furthest ahead an item takes bookings: Buildbase's own most. */
export const DAYS_AHEAD_MAX = 365;

const DAY = 86_400_000;

/** The form field ui's BuySummary posts a picked time in. */
export const SLOT_FIELD = 'slot';

/**
 * The zone a buyer sees times in (#344, B-S5): the one they chose
 * (`?tz=`), else where they are, else the creator's.
 */
export function buyerZone(
  chosen: string | null,
  located: unknown,
  creator: string
): string {
  if (isZone(chosen)) return zoneNow(chosen);
  return zoneNow(isZone(located) ? located : creator);
}

/** A moment as its date in a zone, "2026-03-10". */
export function dateIn(at: number, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** "2026-03-10" as a date, or null when it isn't a real one. */
function readDate(date: string | null): number | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = Date.parse(`${date}T00:00:00.000Z`);
  return Number.isFinite(at) && new Date(at).toISOString().startsWith(date)
    ? at
    : null;
}

/** `date` moved by whole days. */
export const plusDays = (date: string, days: number): string =>
  new Date(readDate(date)! + days * DAY).toISOString().slice(0, 10);

/**
 * When a date starts in a zone, in ms. Found from the zone's own clock, so
 * a day that starts at 1:00 because the clocks changed is still found.
 */
export function startOfDate(date: string, zone: string): number {
  const utc = readDate(date)!;
  // No zone is more than a day from UTC: walk back from a day later to the
  // first quarter hour that still reads as this date.
  let low = utc - DAY;
  let high = utc + DAY;
  const reached = (at: number) => dateIn(at, zone) >= date;
  while (high - low > 60_000) {
    const middle = Math.floor((low + high) / 2 / 60_000) * 60_000;
    if (middle <= low) break;
    if (reached(middle)) high = middle;
    else low = middle;
  }
  return high;
}

/** The dates one page of times covers. */
export interface TimesRange {
  /** The first date shown, in the zone shown. */
  from: string;
  /** Whether it starts today, so there's nothing earlier. */
  first: boolean;
  /** The first moment shown, and the first one after the page. */
  start: number;
  end: number;
}

/**
 * The dates to show from `?from=`: DAYS_SHOWN days from it, never before
 * today and never past the last day the creator takes bookings for; from
 * today when it isn't a date.
 */
export function timesRange(
  from: string | null,
  zone: string,
  now: number,
  daysAhead: number
): TimesRange {
  const today = dateIn(now, zone);
  const last = plusDays(today, Math.min(daysAhead, DAYS_AHEAD_MAX));
  const asked = readDate(from) === null ? today : from!;
  const shown = asked < today ? today : asked > last ? last : asked;
  return {
    from: shown,
    first: shown === today,
    start: startOfDate(shown, zone),
    end: startOfDate(plusDays(shown, DAYS_SHOWN), zone),
  };
}

/** The pages of dates before and after one, when there are any. */
export function timesAround(
  from: string,
  zone: string,
  now: number,
  daysAhead: number
): { earlier?: string; later?: string } {
  const today = dateIn(now, zone);
  const back = plusDays(from, -DAYS_SHOWN);
  const next = plusDays(from, DAYS_SHOWN);
  return {
    ...(from > today ? { earlier: back < today ? today : back } : {}),
    ...(next <= plusDays(today, Math.min(daysAhead, DAYS_AHEAD_MAX))
      ? { later: next }
      : {}),
  };
}

/** The page of dates a date is on: today's when it's among those. */
export function pageOf(date: string, zone: string, now: number) {
  return date < plusDays(dateIn(now, zone), DAYS_SHOWN) ? undefined : date;
}

/** The start of a moment's day in UTC: what a read of times starts at. */
export const utcDay = (at: number): number => Math.floor(at / DAY) * DAY;

/** What a time picked or a date moved to keeps in the address. */
export interface TimesChoice {
  tz?: string;
  from?: string;
  day?: string;
  slot?: string;
}

/**
 * The buy page, or a booking's move page (#371, whose address already has
 * the order in its query), with these choices: a path on this same site.
 */
export function timesHref(action: string, choice: TimesChoice): string {
  const query = new URLSearchParams();
  for (const key of ['tz', 'from', 'day', 'slot'] as const)
    if (choice[key]) query.set(key, choice[key]);
  const text = query.toString();
  if (!text) return action;
  return `${action}${action.includes('?') ? '&' : '?'}${text}`;
}

/** The affiliate's code on a buy page's own address (app#1024), if any. */
export const refIn = (action: string): string | undefined =>
  new URLSearchParams(action.split('?')[1] ?? '').get('ref') ?? undefined;

/**
 * A start from the address or the form, as Buildbase writes it, or null
 * when it isn't a full moment in UTC. Whether it's free is Buildbase's to
 * say.
 */
export function readSlot(value: unknown): string | null {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/.test(value)
  )
    return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Buildbase's free times (items.slots.list), in order, or null when the
 * answer isn't one. A time with no place left, or that isn't a time, is
 * left out.
 */
export function readFreeTimes(body: unknown): FreeTime[] | null {
  if (!isRecord(body) || !Array.isArray(body.slots)) return null;
  return body.slots
    .flatMap((one): FreeTime[] => {
      if (!isRecord(one)) return [];
      const start = Date.parse(String(one.start));
      const end = Date.parse(String(one.end));
      const { remaining } = one;
      return Number.isFinite(start) &&
        end > start &&
        typeof remaining === 'number' &&
        remaining > 0
        ? [
            {
              start: new Date(start).toISOString(),
              end: new Date(end).toISOString(),
              remaining,
            },
          ]
        : [];
    })
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/** The most places one buyer takes at once: Buildbase's own most. */
const PLACES_MAX = 100;

/**
 * How many places a posted group session asks for: 1 when it asks for
 * none, null when it isn't a number the time has room for.
 */
export function readPlaces(value: unknown, most: number): number | null {
  if (value === null || value === undefined || value === '') return 1;
  if (typeof value !== 'string' || !/^\d{1,3}$/.test(value.trim())) return null;
  const places = Number(value);
  return places >= 1 && places <= Math.min(most, PLACES_MAX) ? places : null;
}

/** The picker, or the picked time, as the buy page draws a call. */
export interface CallView {
  /** The zone the buyer sees, and the creator's. */
  zone: string;
  creatorZone: string;
  /** One booking, in minutes. */
  minutes: number;
  /** The creator's rules for a buyer who cancels or moves it. */
  cancel: CallCancel | null;
  move: CallMove | null;
  /** Times to pick from: drawn in place of the form. */
  pick?: {
    slots: FreeTime[];
    /** The first date shown. */
    from: string;
    /** The day asked for. */
    day?: string;
    /** The first date of the page before and after, when there is one. */
    earlier?: string;
    later?: string;
    /** The time asked for isn't free any more. */
    taken?: true;
  };
  /** The time picked: the form shows it and sends it. */
  booking?: { start: string; end: string; changeHref: string };
  /** A group session: how many places, up to what the time has left. */
  places?: { max: number; value?: number };
}
