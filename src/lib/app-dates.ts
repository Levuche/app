/*
 * The decisions behind the app's date controls (app#993): Calendar,
 * DateField, DateRangeField, TimeField and DateTimeField in
 * src/components/app-ui. Kept apart from React so each has a test.
 *
 * A day is a plain calendar day written "YYYY-MM-DD" (what a form posts and
 * what <input type="date"> gives), never a Date, so no time zone can move it
 * a day. A month is "YYYY-MM" and a time "HH:mm", 24 hour.
 *
 * The app writes dates one way (#818): "7 Dec 2026", as LocalTime and the
 * tables do (en-GB, day first), weeks start on Monday and times are 24 hour
 * unless a control is told otherwise.
 */

export type Day = string;
export type Month = string;
export type DayRange = { from?: Day; to?: Day };

const LOCALE = 'en-GB';
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DAY = 86_400_000;

const pad = (n: number, size = 2) => String(n).padStart(size, '0');

/** Whether `text` is a real day written YYYY-MM-DD (no 31 Feb). */
export function isDay(text: unknown): text is Day {
  if (typeof text !== 'string') return false;
  const match = DAY.exec(text);
  if (!match) return false;
  const [y, m, d] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

const utc = (day: Day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const fromUtc = (date: Date): Day =>
  `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** The day `count` days after (or before) `day`. */
export const addDays = (day: Day, count: number): Day =>
  fromUtc(new Date(utc(day).getTime() + count * MS_DAY));

/** The same day `count` months on, kept inside the month (31 Jan + 1 = 28 Feb). */
export function addMonths(day: Day, count: number): Day {
  const date = utc(day);
  const want = date.getUTCMonth() + count;
  const first = new Date(Date.UTC(date.getUTCFullYear(), want, 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), want + 1, 0));
  first.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()));
  return fromUtc(first);
}

/** The month a day is in. */
export const monthOf = (day: Day): Month => day.slice(0, 7);

/** The first day of a month. */
export const firstOf = (month: Month): Day => `${month}-01`;

/** The month `count` months after `month`. */
export const addMonthsTo = (month: Month, count: number): Month =>
  monthOf(addMonths(firstOf(month), count));

/** 0 Sunday to 6 Saturday. */
export const weekdayOf = (day: Day) => utc(day).getUTCDay();

/** Whole days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: Day, b: Day) =>
  Math.round((utc(b).getTime() - utc(a).getTime()) / MS_DAY);

/** Today, in a time zone (the browser's own when left out). */
export function todayIn(timeZone?: string, now: Date = new Date()): Day {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** The first day of the week a day is in. */
export const weekStart = (day: Day, weekStartsOn = 1): Day =>
  addDays(day, -((weekdayOf(day) - weekStartsOn + 7) % 7));

/**
 * A month as weeks of seven days, always six weeks so the calendar keeps
 * one height from month to month. Days outside the month are null.
 */
export function monthGrid(month: Month, weekStartsOn = 1): (Day | null)[][] {
  const first = firstOf(month);
  let day = weekStart(first, weekStartsOn);
  const weeks: (Day | null)[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: (Day | null)[] = [];
    for (let d = 0; d < 7; d++) {
      week.push(monthOf(day) === month ? day : null);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/** The seven weekday names in calendar order, short ("Mo") and long. */
export function weekdayNames(weekStartsOn = 1) {
  // 4 Jan 2026 is a Sunday, weekday 0.
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays('2026-01-04', (weekStartsOn + i) % 7);
    const date = utc(day);
    const long = date.toLocaleDateString(LOCALE, {
      weekday: 'long',
      timeZone: 'UTC',
    });
    return { short: long.slice(0, 2), long };
  });
}

export type DayLimits = {
  min?: Day;
  max?: Day;
  /** True, or a reason in words, when a day can't be picked. */
  isDisabled?: (day: Day) => boolean | string;
};

/** Why a day can't be picked, or null when it can. */
export function whyNot(day: Day, limits: DayLimits): string | null {
  if (limits.min && day < limits.min)
    return `Pick ${formatDay(limits.min)} or later`;
  if (limits.max && day > limits.max)
    return `Pick ${formatDay(limits.max)} or earlier`;
  const off = limits.isDisabled?.(day);
  if (off) return typeof off === 'string' ? off : 'Can’t be picked';
  return null;
}

/** A day kept between the earliest and latest days. */
export function clampDay(day: Day, min?: Day, max?: Day): Day {
  if (min && day < min) return min;
  if (max && day > max) return max;
  return day;
}

/**
 * Where a key moves focus in the calendar, as in the WAI date picker
 * pattern: arrows a day or a week, Home and End the week's ends, Page Up
 * and Page Down a month (a year with Shift). Null for any other key.
 */
export function moveDay(
  day: Day,
  key: string,
  shift = false,
  weekStartsOn = 1
): Day | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1);
    case 'ArrowRight':
      return addDays(day, 1);
    case 'ArrowUp':
      return addDays(day, -7);
    case 'ArrowDown':
      return addDays(day, 7);
    case 'Home':
      return weekStart(day, weekStartsOn);
    case 'End':
      return addDays(weekStart(day, weekStartsOn), 6);
    case 'PageUp':
      return addMonths(day, shift ? -12 : -1);
    case 'PageDown':
      return addMonths(day, shift ? 12 : 1);
    default:
      return null;
  }
}

/** A range with its ends in order. */
export function orderRange(a: Day, b: Day): Required<DayRange> {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/**
 * Picking days for a range: the first pick starts it, the second ends it
 * (either side of the first), a third starts a new one.
 */
export function pickInRange(range: DayRange, day: Day): DayRange {
  if (!range.from || range.to) return { from: day };
  return orderRange(range.from, day);
}

export type RangePart = 'start' | 'end' | 'both' | 'middle' | null;

/**
 * Where a day sits in a range; while only the start is picked, the day
 * pointed at (`hover`) stands in for the end, so the range shows as it grows.
 */
export function rangePart(
  day: Day,
  range: DayRange,
  hover?: Day | null
): RangePart {
  if (!range.from) return null;
  const end = range.to ?? hover ?? range.from;
  const { from, to } = orderRange(range.from, end);
  if (day === from && day === to) return 'both';
  if (day === from) return 'start';
  if (day === to) return 'end';
  if (day > from && day < to) return 'middle';
  return null;
}

/* Words */

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', ...options });

/** "7 Dec 2026"; `long` is "Monday 7 December 2026", for screen readers. */
export function formatDay(day: Day, style: 'medium' | 'long' = 'medium') {
  if (!isDay(day)) return '';
  return style === 'long'
    ? dayFormat({ dateStyle: 'full' }).format(utc(day)).replace(',', '')
    : dayFormat({ dateStyle: 'medium' }).format(utc(day));
}

/** "December 2026". */
export const formatMonth = (month: Month) =>
  dayFormat({ month: 'long', year: 'numeric' }).format(utc(firstOf(month)));

/** "3 – 12 Dec 2026", "28 Nov – 3 Dec 2026", "28 Dec 2026 – 3 Jan 2027". */
export function formatRange(range: DayRange): string {
  const { from, to } = range;
  if (from && to && isDay(from) && isDay(to)) {
    const ordered = orderRange(from, to);
    if (ordered.from === ordered.to) return formatDay(ordered.from);
    return dayFormat({ dateStyle: 'medium' })
      .formatRange(utc(ordered.from), utc(ordered.to))
      .replace(/\s*[–-]\s*/, ' – ');
  }
  if (from && isDay(from)) return `From ${formatDay(from)}`;
  if (to && isDay(to)) return `Until ${formatDay(to)}`;
  return '';
}

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

const monthNumber = (word: string) => {
  const at = MONTHS.indexOf(word.slice(0, 3).toLowerCase());
  return at < 0 ? null : at + 1;
};

const dayIf = (y: number, m: number, d: number): Day | null => {
  const day = `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
  return isDay(day) ? day : null;
};

/**
 * A day from what someone typed, or null. Takes "2026-12-07", "7 Dec 2026",
 * "7 December", "Dec 7, 2026", "7/12/2026" and "7.12.26" (day first, as the
 * app writes dates), and "today", "tomorrow" and "yesterday". A day with no
 * year is in `today`'s year.
 */
export function parseDay(text: string, today: Day): Day | null {
  const words = text
    .trim()
    .toLowerCase()
    .replace(/,/g, ' ')
    .replace(/\s+/g, ' ');
  if (!words) return null;
  if (words === 'today') return today;
  if (words === 'tomorrow') return addDays(today, 1);
  if (words === 'yesterday') return addDays(today, -1);
  const year = (y: string | undefined) => {
    if (!y) return Number(today.slice(0, 4));
    const n = Number(y);
    return y.length <= 2 ? 2000 + n : n;
  };
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(words);
  if (match) return dayIf(+match[1], +match[2], +match[3]);
  match = /^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2}|\d{4}))?$/.exec(words);
  if (match) return dayIf(year(match[3]), +match[2], +match[1]);
  match = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)\.?(?: (\d{2}|\d{4}))?$/.exec(
    words
  );
  if (match) {
    const m = monthNumber(match[2]);
    return m ? dayIf(year(match[3]), m, +match[1]) : null;
  }
  match = /^([a-z]+)\.? (\d{1,2})(?:st|nd|rd|th)?(?: (\d{2}|\d{4}))?$/.exec(
    words
  );
  if (match) {
    const m = monthNumber(match[1]);
    return m ? dayIf(year(match[3]), m, +match[2]) : null;
  }
  return null;
}

/* Presets for a range */

export type RangePreset = {
  id: string;
  label: string;
  range: Required<DayRange>;
};

/** Today, the last 7 and 30 days, this month and last month. */
export function rangePresets(today: Day): RangePreset[] {
  const thisMonth = monthOf(today);
  const lastMonth = addMonthsTo(thisMonth, -1);
  return [
    { id: 'today', label: 'Today', range: { from: today, to: today } },
    {
      id: 'last-7',
      label: 'Last 7 days',
      range: { from: addDays(today, -6), to: today },
    },
    {
      id: 'last-30',
      label: 'Last 30 days',
      range: { from: addDays(today, -29), to: today },
    },
    {
      id: 'this-month',
      label: 'This month',
      range: { from: firstOf(thisMonth), to: today },
    },
    {
      id: 'last-month',
      label: 'Last month',
      range: {
        from: firstOf(lastMonth),
        to: addDays(firstOf(thisMonth), -1),
      },
    },
  ];
}

/** The preset a range is, if any, so its button shows as picked. */
export const presetOf = (presets: RangePreset[], range: DayRange) =>
  presets.find(
    (preset) => preset.range.from === range.from && preset.range.to === range.to
  ) ?? null;

/* Times */

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Whether `text` is a time written HH:mm, 24 hour. */
export const isTime = (text: unknown): text is string =>
  typeof text === 'string' && TIME.test(text);

/**
 * A time from what someone typed, or null: "9", "930", "9:30", "09.30",
 * "9:30 pm", "9pm", "21:30", "noon" and "midnight".
 */
export function parseTime(text: string): string | null {
  const words = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!words) return null;
  if (words === 'noon' || words === 'midday') return '12:00';
  if (words === 'midnight') return '00:00';
  const match = /^(\d{1,2})(?:[:.h]?(\d{2}))?(am|pm|a|p)?$/.exec(words);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const half = match[3]?.[0];
  if (minute > 59) return null;
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half === 'p' ? 12 : 0);
  }
  if (hour > 23) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/** "21:30", or "9:30 pm" with `hour12`. */
export function formatTime(time: string, hour12 = false): string {
  if (!isTime(time)) return '';
  if (!hour12) return time;
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
}

/** Minutes after midnight. */
export const minutesOf = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

/** Every `step` minutes from `min` to `max`, as HH:mm. */
export function timeSteps(step = 30, min = '00:00', max = '23:59'): string[] {
  const times: string[] = [];
  const size = Math.max(5, Math.floor(step));
  for (let at = minutesOf(min); at <= minutesOf(max); at += size)
    times.push(`${pad(Math.floor(at / 60))}:${pad(at % 60)}`);
  return times;
}

/** The step nearest a time, to scroll the list to. */
export function nearestTime(times: string[], time: string): string | null {
  if (!times.length || !isTime(time)) return times[0] ?? null;
  const want = minutesOf(time);
  return times.reduce((best, next) =>
    Math.abs(minutesOf(next) - want) < Math.abs(minutesOf(best) - want)
      ? next
      : best
  );
}

/* A day and a time together, as <input type="datetime-local"> writes it */

/** "2026-12-07T09:30" into its day and time. */
export function splitDateTime(value: string | undefined): {
  day: Day | '';
  time: string;
} {
  const [day = '', time = ''] = (value ?? '').split('T');
  return {
    day: isDay(day) ? day : '',
    time: isTime(time.slice(0, 5)) ? time.slice(0, 5) : '',
  };
}

/** A day and a time into one value; empty until there's a day. */
export const joinDateTime = (
  day: Day | '',
  time: string,
  fallback = '00:00'
) => (day ? `${day}T${isTime(time) ? time : fallback}` : '');

/** The browser's time zone, in words for under a field: "Europe/London (GMT)". */
export function zoneWords(timeZone?: string, now: Date = new Date()): string {
  const zone =
    timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  const offset =
    new Intl.DateTimeFormat(LOCALE, {
      timeZone: zone,
      timeZoneName: 'shortOffset',
    })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')
      ?.value.replace(/^(GMT|UTC)[+-]0$/, '$1') ?? '';
  return offset ? `${zone.replace(/_/g, ' ')} (${offset})` : zone;
}
