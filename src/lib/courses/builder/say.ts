/* A lesson's rules in a creator's words, for the outline and the schedule. */
import { COURSE_WORDS } from '../../courses-copy.ts';
import type { Waits } from '../access.ts';
import { dayIn } from '../clocks.ts';
import type { Availability } from '../words.ts';

const WORDS = COURSE_WORDS.opens;

/** "7 Dec 2026", the same on the server and in every browser. */
export function dayWords(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** A moment's day and hour on the course's own clock. */
export function momentWords(at: string, timezone: string): string {
  const day = dayIn(at, timezone);
  if (!day) return dayWords(at.slice(0, 10));
  const hour = new Date(at).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  });
  return hour === '00:00'
    ? dayWords(day)
    : `${dayWords(day)}${WORDS.say.at(hour)}`;
}

type TitleOf = (id: string) => string | undefined;

/** One rule as a line: "7 days after the day they buy it at 09:00". */
export function ruleWords(
  rule: Availability,
  titleOf: TitleOf,
  timezone: string
): string {
  switch (rule.t) {
    case 'now':
      return WORDS.now;
    case 'after_days':
      return [
        WORDS.say.after_days(rule.days, WORDS.clocks[rule.clock]),
        rule.weekday ? WORDS.say.weekday(WORDS.weekdays[rule.weekday]) : '',
        rule.at ? WORDS.say.at(rule.at) : '',
      ].join('');
    case 'on_date':
      return WORDS.say.on_date(
        rule.date.length === 10
          ? `${dayWords(rule.date)}${rule.at ? WORDS.say.at(rule.at) : ''}`
          : momentWords(rule.date, timezone)
      );
    case 'after_item':
    case 'passed_item':
      return WORDS.say[rule.t](titleOf(rule.item) ?? WORDS.say.missing);
    case 'by_hand':
    case 'after_finish':
      return WORDS.say[rule.t];
    default:
      return WORDS.unknown;
  }
}

/** What a lesson still waits for, for a learner of the schedule's screen. */
export function waitWords(
  wait: Waits,
  titleOf: TitleOf,
  timezone: string
): string {
  switch (wait.why) {
    case 'later':
      return WORDS.say.on_date(momentWords(wait.at, timezone));
    case 'no-clock':
      return WORDS.say.after_days(0, WORDS.clocks[wait.clock]);
    case 'after-item':
      return WORDS.say.after_item(titleOf(wait.item) ?? WORDS.say.missing);
    case 'pass-item':
      return WORDS.say.passed_item(titleOf(wait.item) ?? WORDS.say.missing);
    case 'by-hand':
      return WORDS.say.by_hand;
    case 'after-finish':
      return WORDS.say.after_finish;
    default:
      return WORDS.unknown;
  }
}

/** How long something plays: "12 minutes", "1 h 5 min". */
export function lengthWords(seconds: number): string {
  const { minutes, hours, under } = COURSE_WORDS.lesson;
  const all = Math.round(seconds / 60);
  if (all < 1) return under;
  return all < 60 ? minutes(all) : hours(Math.floor(all / 60), all % 60);
}
