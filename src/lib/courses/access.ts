/*
 * May this person open this course, and this lesson, now? And if not, why,
 * and when? (docs/COURSES.md, "Who may open what".) Only from what it's
 * given: the caller reads the rows, and no fetch or database is here. Pure,
 * with relative imports: the app, the sites Worker and the player's page
 * all ask it, so there is one answer.
 *
 * Whatever this code can't read is shut.
 */
import { dayIn, daysAfter, endOfDay, lengthAfter, momentOf } from './clocks.ts';
import { type Held, holds, type Places } from './opens.ts';
import { type DoneItems, itemDone, itemPassed } from './progress.ts';
import type {
  AccessSource,
  AccessTerm,
  Availability,
  Clock,
  CourseState,
  HoldReason,
  QuizSettings,
  ReleaseItem,
} from './words.ts';

/* ----------------------------------------------------- the course itself */

export interface CourseNow {
  state: CourseState;
  /** The last day it's open, in its time zone, while it's ending. */
  endsOn: string | null;
  timezone: string;
  publishedReleaseId: string | null;
  deletedAt: string | null;
}

export type CourseShut = 'not-published' | 'ended' | 'taken-down' | 'gone';

/**
 * Why nobody may open a course, or null. Not selling it any more
 * (`closed_to_new`) shuts nobody out.
 */
export function courseShut(course: CourseNow, now: string): CourseShut | null {
  if (course.deletedAt) return 'gone';
  switch (course.state) {
    case 'taken_down':
      return 'taken-down';
    case 'published':
    case 'closed_to_new':
      return course.publishedReleaseId ? null : 'not-published';
    case 'ending': {
      if (!course.publishedReleaseId) return 'not-published';
      const over = course.endsOn && endOfDay(course.endsOn, course.timezone);
      // A day nobody can read is no reason to go on for ever.
      return over && now < over ? null : 'ended';
    }
    case 'ended':
      return 'ended';
    default:
      return 'not-published';
  }
}

/* ------------------------------------------------------- one way in */

/** A row of course_access, as access is worked out from it. */
export interface Way {
  id: string;
  source: AccessSource | 'unknown';
  offerId: string | null;
  startsAt: string;
  endsAt: string | null;
  revokedAt: string | null;
  revokedReason: string | null;
  /** Its length as bought: terms_json.access. Null: none was given. */
  access: AccessTerm | null;
  /** The holds that are open now. */
  holds: readonly { reason: HoldReason | 'unknown'; from: string }[];
}

export type WayShut =
  | { why: 'not-started'; at: string }
  | { why: 'ended'; at: string }
  | { why: 'revoked'; at: string; reason: string | null }
  | { why: 'held'; reason: HoldReason | 'unknown' }
  | { why: 'unknown' };

/**
 * When a length of access ends. `null`: no end, or not yet known, since it
 * counts from a first visit that hasn't been. `undefined`: can't be read.
 */
export function endOfAccess(
  term: AccessTerm | null,
  boughtAt: string,
  firstOpenedAt: string | null,
  timezone: string
): string | null | undefined {
  switch (term?.t) {
    case undefined:
    case 'no_end':
      return null;
    case 'length_from_purchase':
      return lengthAfter(boughtAt, term.n, term.unit, timezone) ?? undefined;
    case 'length_from_first_open':
      if (firstOpenedAt === null) return null;
      // Bought again long after a first visit: from the new purchase, or it
      // would be over before it began.
      return (
        lengthAfter(
          firstOpenedAt > boughtAt ? firstOpenedAt : boughtAt,
          term.n,
          term.unit,
          timezone
        ) ?? undefined
      );
    case 'until_date':
      return endOfDay(term.date, timezone) ?? undefined;
    default:
      return undefined;
  }
}

/** Until when a way in lasts, by its row, else by its terms. */
const endOf = (way: Way, firstOpenedAt: string | null, timezone: string) =>
  // The terms count too when the row has no end: a write that failed must
  // not turn 90 days into for ever.
  way.endsAt ?? endOfAccess(way.access, way.startsAt, firstOpenedAt, timezone);

/** Why one way in doesn't count now, or null when it does. */
export function wayShut(
  way: Way,
  now: string,
  {
    firstOpenedAt,
    timezone,
  }: { firstOpenedAt: string | null; timezone: string }
): WayShut | null {
  if (way.source === 'unknown') return { why: 'unknown' };
  if (way.revokedAt)
    return { why: 'revoked', at: way.revokedAt, reason: way.revokedReason };
  if (way.holds.length) return { why: 'held', reason: way.holds[0].reason };
  if (way.startsAt > now) return { why: 'not-started', at: way.startsAt };
  const end = endOf(way, firstOpenedAt, timezone);
  if (end === undefined) return { why: 'unknown' };
  return end !== null && end <= now ? { why: 'ended', at: end } : null;
}

export type CourseOpen =
  | {
      open: true;
      /** Every way in that counts now. One is enough. */
      ways: Way[];
      /** When the last of them ends; null for no end, or none known yet. */
      until: string | null;
    }
  | { open: false; why: CourseShut }
  /** They have no way in at all. */
  | { open: false; why: 'none' }
  | ({ open: false } & WayShut);

/** The most useful reason first: what they can still do something about. */
const TELL: readonly WayShut['why'][] = [
  'held',
  'not-started',
  'ended',
  'revoked',
  'unknown',
];

/** May someone with these ways in open the course now? */
export function courseOpen(
  course: CourseNow,
  ways: readonly Way[],
  firstOpenedAt: string | null,
  now: string
): CourseOpen {
  const shut = courseShut(course, now);
  if (shut) return { open: false, why: shut };
  const { timezone } = course;
  const read = ways.map((way) => ({
    way,
    shut: wayShut(way, now, { firstOpenedAt, timezone }),
  }));
  const open = read.filter((one) => !one.shut).map((one) => one.way);
  if (open.length) {
    const ends = open.map((way) => endOf(way, firstOpenedAt, timezone));
    return {
      open: true,
      ways: open,
      until: ends.some((end) => !end)
        ? null
        : (ends as string[]).sort().at(-1)!,
    };
  }
  const reasons = read.flatMap((one) => one.shut ?? []);
  reasons.sort(
    (a, b) =>
      TELL.indexOf(a.why) - TELL.indexOf(b.why) ||
      // Of two that ended, the one that ended last.
      ('at' in a && 'at' in b ? b.at.localeCompare(a.at) : 0)
  );
  return reasons.length
    ? { open: false, ...reasons[0] }
    : { open: false, why: 'none' };
}

/* -------------------------------------------------------- one lesson */

/** One learner's own rules (course_exceptions). */
export interface Exception {
  /** Null: the whole course. A section stands for all in it. */
  itemId: string | null;
  opensAt: string | null;
  extraTries: number | null;
  waived: boolean;
}

/** All that decides which lessons of an open course are open. */
export interface Lookup {
  places: Places;
  /** The tiers of the ways in that count now (courseOpen's `ways`). */
  held: readonly Held[];
  exceptions: readonly Exception[];
  /** When each clock started; null while it hasn't. */
  clocks: Record<Clock, string | null>;
  done: DoneItems;
  finished: boolean;
  timezone: string;
  now: string;
}

export type Waits =
  | { why: 'later'; at: string }
  /** Its clock hasn't started: a first visit, or a group with no date. */
  | { why: 'no-clock'; clock: Clock }
  | { why: 'after-item' | 'pass-item'; item: string }
  | { why: 'by-hand' | 'after-finish' | 'unknown' };

export type ItemOpen =
  | { open: true; how: 'preview' | 'tier' | 'exception' }
  /** Not in this release, or in no tier they have. */
  | { open: false; why: 'not-here' | 'not-in-tier' }
  | {
      open: false;
      why: 'waits';
      /** All that still has to happen. */
      for: Waits[];
      /** When it opens, if only time has to pass; else null. */
      at: string | null;
    };

const NOT_YET = { open: false, why: 'waits' } as const;
const hasUnknown = (line: readonly ReleaseItem[]) =>
  line.some(
    (item) =>
      item.kind === 'unknown' ||
      item.rules.availability.some((rule) => rule.t === 'unknown')
  );

/** What one rule still waits for, or null once it holds. */
export function waitsFor(rule: Availability, look: Lookup): Waits | null {
  const later = (at: string | null): Waits | null =>
    at === null
      ? { why: 'unknown' }
      : at <= look.now
        ? null
        : { why: 'later', at };
  switch (rule.t) {
    case 'now':
      return null;
    case 'after_days': {
      const from = look.clocks[rule.clock];
      return from
        ? later(
            daysAfter(from, rule.days, look.timezone, {
              hour: rule.at,
              weekday: rule.weekday,
            })
          )
        : { why: 'no-clock', clock: rule.clock };
    }
    case 'on_date':
      return later(
        rule.date.length === 10
          ? momentOf(rule.date, look.timezone, rule.at)
          : rule.date
      );
    case 'after_item':
      return itemDone(rule.item, look.places, look.done, (id) =>
        look.held.some((one) => holds(one, id, look.places))
      )
        ? null
        : { why: 'after-item', item: rule.item };
    case 'passed_item':
      return itemPassed(rule.item, look.done)
        ? null
        : { why: 'pass-item', item: rule.item };
    case 'by_hand':
      return { why: 'by-hand' };
    case 'after_finish':
      return look.finished ? null : { why: 'after-finish' };
    default:
      return { why: 'unknown' };
  }
}

const ofTime = (rule: Availability) =>
  rule.t === 'after_days' || rule.t === 'on_date';

/**
 * May this learner open this item now? A section's rules hold for all in it,
 * whatever the item says itself. Only for someone the course is open for
 * (courseOpen); a free lesson is asked of mayPreview when nobody is known.
 */
export function itemOpen(id: string, look: Lookup): ItemOpen {
  const line = look.places.line(id);
  if (!line.length) return { open: false, why: 'not-here' };
  // Before all else: a rule that can't be read is never stepped over.
  if (hasUnknown(line))
    return { ...NOT_YET, for: [{ why: 'unknown' }], at: null };
  if (line.some((item) => item.rules.preview))
    return { open: true, how: 'preview' };
  const held = look.held.filter((one) => holds(one, id, look.places));
  if (!held.length) return { open: false, why: 'not-in-tier' };

  const rules = line.flatMap((item) => item.rules.availability);
  const inLine = new Set(line.map((item) => item.id));
  const early = look.exceptions
    .filter((one) => one.itemId === null || inLine.has(one.itemId))
    .flatMap((one) => one.opensAt ?? [])
    .sort()[0];
  // One tier that has it open is enough.
  let best: { for: Waits[]; at: string | null } | null = null;
  for (const one of held) {
    const waits = rules
      .filter((rule) => one.opens.schedule !== 'all_at_once' || !ofTime(rule))
      .flatMap((rule) => waitsFor(rule, look) ?? []);
    if (!waits.length) return { open: true, how: 'tier' };
    const at = waits.every((wait) => wait.why === 'later')
      ? waits
          .map((wait) => (wait as { at: string }).at)
          .sort()
          .at(-1)!
      : null;
    if (!best || sooner(at, best.at)) best = { for: waits, at };
  }
  if (early && early <= look.now) return { open: true, how: 'exception' };
  return early && sooner(early, best!.at)
    ? { ...NOT_YET, for: [{ why: 'later', at: early }], at: early }
    : { ...NOT_YET, ...best! };
}

/** A known time is sooner than none. */
const sooner = (one: string | null, other: string | null) =>
  one !== null && (other === null || one < other);

/**
 * May anyone at all see this item, with no account? Only a free lesson of a
 * course people can still open.
 */
export function mayPreview(
  id: string,
  places: Places,
  course: CourseNow,
  now: string
): boolean {
  const line = places.line(id);
  return (
    courseShut(course, now) === null &&
    line.length > 0 &&
    line[0].kind !== 'section' &&
    !hasUnknown(line) &&
    line.some((item) => item.rules.preview)
  );
}

/** Every item of the outline at once, for a learner's list of lessons. */
export const outlineOpen = (look: Lookup): Map<string, ItemOpen> =>
  new Map(look.places.items.map((item) => [item.id, itemOpen(item.id, look)]));

/**
 * The next lesson that opens by itself, and when: the one email about it is
 * written for this one only, never one for each of a thousand lessons.
 */
export function nextOpening(
  look: Lookup
): { item: ReleaseItem; at: string } | null {
  let next: { item: ReleaseItem; at: string } | null = null;
  for (const item of look.places.items) {
    if (item.kind === 'section') continue;
    const state = itemOpen(item.id, look);
    if (state.open || state.why !== 'waits' || !state.at) continue;
    if (!next || state.at < next.at) next = { item, at: state.at };
  }
  return next;
}

/** Whether the creator opened an item by hand for this learner. */
export const openedByHand = (
  id: string,
  places: Places,
  exceptions: readonly Exception[],
  now: string
): boolean => {
  const line = new Set(places.line(id).map((item) => item.id));
  return exceptions.some(
    (one) =>
      one.opensAt !== null &&
      one.opensAt <= now &&
      (one.itemId === null || line.has(one.itemId))
  );
};

/** Tries still left at a quiz; null when there is no limit. */
export function triesLeft(
  quiz: Pick<QuizSettings, 'tries'> | undefined,
  used: number,
  id: string,
  exceptions: readonly Exception[]
): number | null {
  if (!quiz?.tries) return null;
  const extra = exceptions
    .filter((one) => one.itemId === null || one.itemId === id)
    .reduce((sum, one) => sum + (one.extraTries ?? 0), 0);
  return Math.max(0, quiz.tries + extra - used);
}

/** Today, as the course's own calendar has it. */
export const todayIn = (timezone: string, now: string) =>
  dayIn(now, timezone) ?? now.slice(0, 10);
