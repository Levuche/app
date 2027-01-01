/*
 * Days and hours in a course's own time zone: "seven days after buying, at
 * 09:00", "the first Monday after that", "through March 31". Told by the
 * zone's own clock, so a change of the clocks and zones half an hour off
 * come out right. Plain functions with relative imports: the sites Worker
 * shares them.
 */
import { isDay, type Unit, type Weekday, WEEKDAYS } from './words.ts';

const DAY = 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();

/** The zone's clock, or null for a zone the runtime doesn't know. */
function clockOf(zone: string): Intl.DateTimeFormat | null {
  const known = formats.get(zone);
  if (known) return known;
  try {
    const made = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formats.set(zone, made);
    return made;
  } catch {
    return null;
  }
}

/** Whether the runtime knows a zone, such as Asia/Kolkata. */
export const isZone = (zone: unknown): zone is string =>
  typeof zone === 'string' &&
  zone.length > 0 &&
  zone.length <= 64 &&
  clockOf(zone) !== null;

/** What a clock on the wall there shows at a moment, as if it were UTC. */
function wall(at: number, clock: Intl.DateTimeFormat): number {
  const part: Record<string, number> = {};
  for (const { type, value } of clock.formatToParts(at))
    part[type] = Number(value);
  const whole = Math.floor(at / 1000) * 1000;
  return (
    Date.UTC(
      part.year,
      part.month - 1,
      part.day,
      part.hour,
      part.minute,
      part.second
    ) +
    (at - whole)
  );
}

/**
 * The moment a wall clock there shows `shown` (as if UTC). An hour the
 * clocks skip is told as if they hadn't changed yet, so 02:30 becomes 03:30;
 * one they show twice is the first of the two.
 */
function moment(shown: number, clock: Intl.DateTimeFormat): number {
  // No zone is further than a day from UTC, so one side of any change is a
  // day before and the other a day after.
  const before = wall(shown - DAY, clock) - (shown - DAY);
  const after = wall(shown + DAY, clock) - (shown + DAY);
  const first = shown - before;
  if (wall(first, clock) === shown) return first;
  const second = shown - after;
  if (wall(second, clock) === shown) return second;
  return first;
}

const iso = (at: number) => new Date(at).toISOString();
const midnight = (day: string) => Date.parse(`${day}T00:00:00.000Z`);
const ofHour = (hour: string) => {
  const [hours, minutes] = hour.split(':').map(Number);
  return (hours * 60 + minutes) * 60_000;
};

/** The day it is there at a moment: `2027-03-28`. Null for a bad zone. */
export function dayIn(at: string, zone: string): string | null {
  const clock = clockOf(zone);
  return clock && iso(wall(Date.parse(at), clock)).slice(0, 10);
}

/** The moment it is `hour` on a day there. Null for a bad day or zone. */
export function momentOf(
  day: string,
  zone: string,
  hour = '00:00'
): string | null {
  const clock = clockOf(zone);
  return clock && isDay(day)
    ? iso(moment(midnight(day) + ofHour(hour), clock))
    : null;
}

/** The first moment after a day there: when "through March 31" is over. */
export function endOfDay(day: string, zone: string): string | null {
  return isDay(day)
    ? momentOf(iso(midnight(day) + DAY).slice(0, 10), zone)
    : null;
}

/**
 * `days` days after a moment, counted on the calendar there. At the same
 * time of day, or at `hour`. With `weekday`, the first such day after that
 * day (never that day itself), from its start or at `hour`.
 */
export function daysAfter(
  from: string,
  days: number,
  zone: string,
  { hour, weekday }: { hour?: string; weekday?: Weekday } = {}
): string | null {
  const clock = clockOf(zone);
  const start = Date.parse(from);
  if (!clock || Number.isNaN(start)) return null;
  const shown = wall(start, clock) + days * DAY;
  if (!hour && !weekday)
    // The moment itself, also in the hour the clocks show twice.
    return days === 0 ? iso(start) : iso(moment(shown, clock));
  let day = midnight(iso(shown).slice(0, 10));
  if (weekday) {
    // WEEKDAYS starts on Monday, getUTCDay on Sunday.
    const today = (new Date(day).getUTCDay() + 6) % 7;
    day += ((WEEKDAYS.indexOf(weekday) - today + 7) % 7 || 7) * DAY;
  }
  return iso(moment(day + ofHour(hour ?? '00:00'), clock));
}

/**
 * A length of time after a moment: "6 months". A month that has no such day
 * ends on its last one. On the calendar there, so a year ends at the hour it
 * began.
 */
export function lengthAfter(
  from: string,
  n: number,
  unit: Unit,
  zone: string
): string | null {
  if (unit === 'day') return daysAfter(from, n, zone);
  const clock = clockOf(zone);
  const start = Date.parse(from);
  if (!clock || Number.isNaN(start)) return null;
  const shown = new Date(wall(start, clock));
  const months = n * (unit === 'year' ? 12 : 1);
  const day = shown.getUTCDate();
  const then = new Date(shown);
  then.setUTCDate(1);
  then.setUTCMonth(then.getUTCMonth() + months);
  const last = new Date(
    Date.UTC(then.getUTCFullYear(), then.getUTCMonth() + 1, 0)
  ).getUTCDate();
  then.setUTCDate(Math.min(day, last));
  return iso(moment(then.getTime(), clock));
}
