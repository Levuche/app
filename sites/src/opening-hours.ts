// A Map card's opening hours as search engines read them (#1000): schema.org's
// OpeningHoursSpecification, from what the creator typed, such as "Mon–Fri"
// and "10 am–7 pm". Only rows that can be read one way are given; any other
// ("By appointment", "9–5" with no am or pm, days in another language) is
// left out, never guessed. No React here, so it's tested on its own.

const DAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const DAY_NAMES: Record<string, number> = {};
for (const [at, names] of [
  'monday mondays mon',
  'tuesday tuesdays tue tues',
  'wednesday wednesdays wed weds',
  'thursday thursdays thu thur thurs',
  'friday fridays fri',
  'saturday saturdays sat',
  'sunday sundays sun',
].entries())
  for (const name of names.split(' ')) DAY_NAMES[name] = at;

const GROUPS: Record<string, readonly number[]> = {
  'every day': [0, 1, 2, 3, 4, 5, 6],
  everyday: [0, 1, 2, 3, 4, 5, 6],
  daily: [0, 1, 2, 3, 4, 5, 6],
  weekdays: [0, 1, 2, 3, 4],
  weekends: [5, 6],
};

/** Lower case, single spaces, and every way to write "to" as a hyphen. */
const plain = (value: string) =>
  value
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*(?:[-–—]|\bto\b|\buntil\b|\btill?\b)\s*/g, '-')
    .trim();

/** The parts of a list: "sat, sun & mon". */
const listed = (value: string) =>
  value.split(/\s*(?:,|&|\+|\/|\band\b)\s*/).filter(Boolean);

/** The days a row names, Monday first, or null when any part isn't clear. */
function daysOf(value: string): number[] | null {
  const days = new Set<number>();
  const parts = listed(plain(value).replace(/\./g, '').replace(/:$/, ''));
  if (!parts.length) return null;
  for (const part of parts) {
    if (Object.hasOwn(GROUPS, part)) {
      for (const day of GROUPS[part]) days.add(day);
      continue;
    }
    const ends = part.split('-');
    if (ends.length > 2 || ends.some((end) => !Object.hasOwn(DAY_NAMES, end)))
      return null;
    const [first, last = first] = ends.map((end) => DAY_NAMES[end]);
    // "Sat–Mon" runs over the end of the week.
    for (let day = first; ; day = (day + 1) % 7) {
      days.add(day);
      if (day === last) break;
    }
  }
  return [...days].sort((a, b) => a - b);
}

/** "10 am", "7:30pm" or "19:00" as "HH:MM", or null when it isn't clear. */
function timeOf(value: string): string | null {
  if (value === 'noon') return '12:00';
  const found = /^(\d{1,2})(?:[:.](\d{2}))? ?(am|pm|a\.m\.|p\.m\.)?$/.exec(
    value
  );
  if (!found) return null;
  const [, h, m = '', half] = found;
  let hour = Number(h);
  const minute = Number(m || 0);
  if (minute > 59) return null;
  if (half) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (half.startsWith('p') ? 12 : 0);
  } else if (!m || hour > 23) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** The opening times a row gives, or null when any part isn't clear. */
function timesOf(value: string): { opens: string; closes: string }[] | null {
  const parts = listed(plain(value));
  if (!parts.length) return null;
  const times: { opens: string; closes: string }[] = [];
  for (const part of parts) {
    const ends = part.split('-');
    if (ends.length !== 2) return null;
    const [opens, closes] = ends.map(timeOf);
    if (!opens || !closes || opens === closes) return null;
    const named = ends.map((end) => /[ap]\.?m/.test(end));
    if (named[0] !== named[1]) return null;
    // Without am and pm, "9:00–5:00" and "1:00–5:00" are read two ways. A
    // place open past midnight says so by opening after noon.
    if (!named[0] && (opens < '06:00' || (closes < opens && opens < '13:00')))
      return null;
    times.push({ opens, closes });
  }
  return times;
}

/** The rows that read cleanly, as schema.org's opening hours. */
export function openingHours(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown) => {
    if (typeof row !== 'object' || row === null) return [];
    const { days, time } = row as { days?: unknown; time?: unknown };
    if (typeof days !== 'string' || typeof time !== 'string') return [];
    const on = daysOf(days);
    const at = timesOf(time);
    if (!on || !at) return [];
    return at.map((hours) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: on.map((day) => DAYS[day]),
      ...hours,
    }));
  });
}
