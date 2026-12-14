import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  addDays,
  addMonths,
  addMonthsTo,
  clampDay,
  formatDay,
  formatMonth,
  formatRange,
  formatTime,
  isDay,
  joinDateTime,
  monthGrid,
  moveDay,
  nearestTime,
  parseDay,
  parseTime,
  pickInRange,
  presetOf,
  rangePart,
  rangePresets,
  splitDateTime,
  timeSteps,
  todayIn,
  weekdayNames,
  whyNot,
  zoneWords,
} from './app-dates.ts';

test('a day is a real one written YYYY-MM-DD', () => {
  assert.ok(isDay('2026-12-07'));
  assert.ok(isDay('2028-02-29'));
  assert.ok(!isDay('2026-02-29'));
  assert.ok(!isDay('2026-13-01'));
  assert.ok(!isDay('7 Dec 2026'));
  assert.ok(!isDay(undefined));
});

test('days and months add up across months and years', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-03-31', -1), '2026-02-28');
  assert.equal(addMonths('2026-12-15', 12), '2027-12-15');
  assert.equal(addMonthsTo('2026-01', -1), '2025-12');
});

test('today is the day in the time zone asked for', () => {
  const late = new Date('2026-12-07T23:30:00Z');
  assert.equal(todayIn('UTC', late), '2026-12-07');
  assert.equal(todayIn('Asia/Kolkata', late), '2026-12-08');
  assert.equal(todayIn('America/Los_Angeles', late), '2026-12-07');
});

test('a month is always six weeks, starting on the week start', () => {
  const grid = monthGrid('2026-12', 1);
  assert.equal(grid.length, 6);
  assert.ok(grid.every((week) => week.length === 7));
  // 1 Dec 2026 is a Tuesday: Monday is blank.
  assert.deepEqual(grid[0].slice(0, 2), [null, '2026-12-01']);
  assert.equal(grid.flat().filter(Boolean).length, 31);
  const sunday = monthGrid('2026-12', 0);
  assert.deepEqual(sunday[0].slice(0, 3), [null, null, '2026-12-01']);
  // February 2026 starts on a Sunday and fits in four weeks; still six rows.
  assert.equal(monthGrid('2026-02', 0).length, 6);
});

test('weekday names follow the week start', () => {
  assert.deepEqual(
    weekdayNames(1).map((d) => d.short),
    ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
  );
  assert.equal(weekdayNames(0)[0].long, 'Sunday');
});

test('keys move as in the WAI date picker', () => {
  const day = '2026-12-09'; // a Wednesday
  assert.equal(moveDay(day, 'ArrowRight'), '2026-12-10');
  assert.equal(moveDay(day, 'ArrowLeft'), '2026-12-08');
  assert.equal(moveDay(day, 'ArrowDown'), '2026-12-16');
  assert.equal(moveDay(day, 'ArrowUp'), '2026-12-02');
  assert.equal(moveDay(day, 'Home', false, 1), '2026-12-07');
  assert.equal(moveDay(day, 'End', false, 1), '2026-12-13');
  assert.equal(moveDay(day, 'Home', false, 0), '2026-12-06');
  assert.equal(moveDay(day, 'PageDown'), '2027-01-09');
  assert.equal(moveDay(day, 'PageUp', true), '2025-12-09');
  assert.equal(moveDay(day, 'a'), null);
});

test('a day out of bounds says why, and is kept in bounds', () => {
  const limits = {
    min: '2026-12-05',
    max: '2026-12-20',
    isDisabled: (day: string) =>
      day === '2026-12-12' ? 'Fully booked' : day === '2026-12-13',
  };
  assert.equal(whyNot('2026-12-10', limits), null);
  assert.equal(whyNot('2026-12-01', limits), 'Pick 5 Dec 2026 or later');
  assert.equal(whyNot('2026-12-25', limits), 'Pick 20 Dec 2026 or earlier');
  assert.equal(whyNot('2026-12-12', limits), 'Fully booked');
  assert.equal(whyNot('2026-12-13', limits), 'Can’t be picked');
  assert.equal(clampDay('2026-12-01', limits.min, limits.max), '2026-12-05');
  assert.equal(clampDay('2026-12-31', limits.min, limits.max), '2026-12-20');
});

test('a range is picked start then end, either way round', () => {
  let range = pickInRange({}, '2026-12-10');
  assert.deepEqual(range, { from: '2026-12-10' });
  range = pickInRange(range, '2026-12-03');
  assert.deepEqual(range, { from: '2026-12-03', to: '2026-12-10' });
  assert.deepEqual(pickInRange(range, '2026-12-20'), { from: '2026-12-20' });
});

test('a range shows its ends and middle, growing with the pointer', () => {
  const range = { from: '2026-12-03', to: '2026-12-05' };
  assert.equal(rangePart('2026-12-03', range), 'start');
  assert.equal(rangePart('2026-12-04', range), 'middle');
  assert.equal(rangePart('2026-12-05', range), 'end');
  assert.equal(rangePart('2026-12-06', range), null);
  const open = { from: '2026-12-10' };
  assert.equal(rangePart('2026-12-10', open), 'both');
  assert.equal(rangePart('2026-12-08', open, '2026-12-07'), 'middle');
  assert.equal(rangePart('2026-12-10', open, '2026-12-07'), 'end');
  assert.equal(rangePart('2026-12-01', {}), null);
});

test('dates are written one way across the app', () => {
  assert.equal(formatDay('2026-12-07'), '7 Dec 2026');
  assert.equal(formatDay('2026-12-07', 'long'), 'Monday 7 December 2026');
  assert.equal(formatDay('nope'), '');
  assert.equal(formatMonth('2026-09'), 'September 2026');
  assert.equal(
    formatRange({ from: '2026-12-03', to: '2026-12-12' }),
    '3 – 12 Dec 2026'
  );
  assert.equal(
    formatRange({ from: '2026-11-28', to: '2026-12-03' }),
    '28 Nov – 3 Dec 2026'
  );
  assert.equal(
    formatRange({ from: '2026-12-28', to: '2027-01-03' }),
    '28 Dec 2026 – 3 Jan 2027'
  );
  assert.equal(
    formatRange({ from: '2027-01-03', to: '2026-12-28' }),
    '28 Dec 2026 – 3 Jan 2027'
  );
  assert.equal(
    formatRange({ from: '2026-12-07', to: '2026-12-07' }),
    '7 Dec 2026'
  );
  assert.equal(formatRange({ from: '2026-12-07' }), 'From 7 Dec 2026');
  assert.equal(formatRange({ to: '2026-12-07' }), 'Until 7 Dec 2026');
  assert.equal(formatRange({}), '');
});

test('typed dates are read day first, with or without a year', () => {
  const today = '2026-12-07';
  const cases: [string, string | null][] = [
    ['2026-12-25', '2026-12-25'],
    ['25 Dec 2026', '2026-12-25'],
    ['25 December', '2026-12-25'],
    ['25th dec 27', '2027-12-25'],
    ['Dec 25, 2026', '2026-12-25'],
    ['December 25th', '2026-12-25'],
    ['25/12/2026', '2026-12-25'],
    ['25.12.26', '2026-12-25'],
    ['5/1', '2026-01-05'],
    ['today', '2026-12-07'],
    ['Tomorrow', '2026-12-08'],
    ['yesterday', '2026-12-06'],
    ['31/02/2026', null],
    ['12/25/2026', null],
    ['32 Dec', null],
    ['next week', null],
    ['', null],
  ];
  for (const [typed, want] of cases)
    assert.equal(parseDay(typed, today), want, typed);
});

test('presets end today and name the range they are', () => {
  const presets = rangePresets('2026-12-07');
  const byId = Object.fromEntries(presets.map((p) => [p.id, p.range]));
  assert.deepEqual(byId['today'], { from: '2026-12-07', to: '2026-12-07' });
  assert.deepEqual(byId['last-7'], { from: '2026-12-01', to: '2026-12-07' });
  assert.deepEqual(byId['last-30'], { from: '2026-11-08', to: '2026-12-07' });
  assert.deepEqual(byId['this-month'], {
    from: '2026-12-01',
    to: '2026-12-07',
  });
  assert.deepEqual(byId['last-month'], {
    from: '2026-11-01',
    to: '2026-11-30',
  });
  assert.equal(
    presetOf(presets, { from: '2026-12-01', to: '2026-12-07' })?.id,
    'last-7'
  );
  assert.equal(presetOf(presets, { from: '2026-12-02' }), null);
});

test('typed times are read in 12 and 24 hour', () => {
  const cases: [string, string | null][] = [
    ['9', '09:00'],
    ['930', '09:30'],
    ['9:30', '09:30'],
    ['09.30', '09:30'],
    ['9:30 pm', '21:30'],
    ['9pm', '21:00'],
    ['12am', '00:00'],
    ['12 PM', '12:00'],
    ['21:30', '21:30'],
    ['noon', '12:00'],
    ['midnight', '00:00'],
    ['24:00', null],
    ['9:75', null],
    ['13pm', null],
    ['soon', null],
  ];
  for (const [typed, want] of cases)
    assert.equal(parseTime(typed), want, typed);
});

test('times are written 24 hour, or 12 hour when asked', () => {
  assert.equal(formatTime('21:30'), '21:30');
  assert.equal(formatTime('21:30', true), '9:30 pm');
  assert.equal(formatTime('00:05', true), '12:05 am');
  assert.equal(formatTime('12:00', true), '12:00 pm');
  assert.equal(formatTime('nope'), '');
});

test('the time list steps from the earliest to the latest', () => {
  assert.equal(timeSteps(30).length, 48);
  assert.deepEqual(timeSteps(15, '09:00', '10:00'), [
    '09:00',
    '09:15',
    '09:30',
    '09:45',
    '10:00',
  ]);
  assert.equal(nearestTime(timeSteps(30), '09:40'), '09:30');
  assert.equal(nearestTime(timeSteps(30), '09:50'), '10:00');
});

test('a day and a time make one value, as datetime-local writes it', () => {
  assert.deepEqual(splitDateTime('2026-12-07T09:30'), {
    day: '2026-12-07',
    time: '09:30',
  });
  assert.deepEqual(splitDateTime('2026-12-07T09:30:00'), {
    day: '2026-12-07',
    time: '09:30',
  });
  assert.deepEqual(splitDateTime(undefined), { day: '', time: '' });
  assert.equal(joinDateTime('2026-12-07', '09:30'), '2026-12-07T09:30');
  assert.equal(joinDateTime('2026-12-07', ''), '2026-12-07T00:00');
  assert.equal(joinDateTime('', '09:30'), '');
});

test('the time zone is named with its offset', () => {
  const winter = new Date('2026-12-07T12:00:00Z');
  assert.equal(zoneWords('Europe/London', winter), 'Europe/London (GMT)');
  assert.equal(zoneWords('Asia/Kolkata', winter), 'Asia/Kolkata (GMT+5:30)');
  assert.equal(
    zoneWords('America/New_York', winter),
    'America/New York (GMT-5)'
  );
});
