// Days and hours in a course's own time zone. Expected moments were worked
// out by hand from each zone's published changes of 2027. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dayIn,
  daysAfter,
  endOfDay,
  isZone,
  lengthAfter,
  momentOf,
} from './clocks.ts';

test('nine in the morning is another moment in each zone', () => {
  assert.equal(
    momentOf('2027-01-10', 'UTC', '09:00'),
    '2027-01-10T09:00:00.000Z'
  );
  // Half an hour and a quarter of an hour off.
  assert.equal(
    momentOf('2027-01-10', 'Asia/Kolkata', '09:00'),
    '2027-01-10T03:30:00.000Z'
  );
  assert.equal(
    momentOf('2027-01-10', 'Asia/Kathmandu', '09:00'),
    '2027-01-10T03:15:00.000Z'
  );
  // Newfoundland, half an hour off and with summer time.
  assert.equal(
    momentOf('2027-01-10', 'America/St_Johns', '09:00'),
    '2027-01-10T12:30:00.000Z'
  );
  assert.equal(
    momentOf('2027-07-10', 'America/St_Johns', '09:00'),
    '2027-07-10T11:30:00.000Z'
  );
});

test('it stays nine in the morning when the clocks change', () => {
  // New York moves on on March 14, 2027, and back on November 7.
  const bought = '2027-03-10T15:00:00.000Z'; // 10:00 there
  const nine = { hour: '09:00' };
  assert.equal(
    daysAfter(bought, 3, 'America/New_York', nine),
    '2027-03-13T14:00:00.000Z'
  );
  assert.equal(
    daysAfter(bought, 4, 'America/New_York', nine),
    '2027-03-14T13:00:00.000Z'
  );
  // With no hour said, the hour of the purchase: 10:00 there, both days.
  assert.equal(
    daysAfter(bought, 3, 'America/New_York'),
    '2027-03-13T15:00:00.000Z'
  );
  assert.equal(
    daysAfter(bought, 7, 'America/New_York'),
    '2027-03-17T14:00:00.000Z'
  );
  assert.equal(
    daysAfter('2027-11-05T14:00:00.000Z', 3, 'America/New_York'),
    '2027-11-08T15:00:00.000Z'
  );
  // Lord Howe Island moves by half an hour, on April 4, 2027.
  assert.equal(
    daysAfter('2027-04-02T22:00:00.000Z', 2, 'Australia/Lord_Howe', nine),
    '2027-04-04T22:30:00.000Z'
  );
});

test('an hour the clocks skip, and one they show twice', () => {
  assert.equal(
    momentOf('2027-03-14', 'America/New_York', '02:30'),
    '2027-03-14T07:30:00.000Z',
    '02:30 never was: half past three'
  );
  assert.equal(
    momentOf('2027-11-07', 'America/New_York', '01:30'),
    '2027-11-07T05:30:00.000Z',
    'the first of the two'
  );
  // The purchase itself, in the second of the two, is not moved.
  assert.equal(
    daysAfter('2027-11-07T06:30:00.000Z', 0, 'America/New_York'),
    '2027-11-07T06:30:00.000Z'
  );
  // Beirut's day of March 28, 2027 has no midnight: it starts at 01:00.
  assert.equal(
    momentOf('2027-03-28', 'Asia/Beirut'),
    '2027-03-27T22:00:00.000Z'
  );
});

test('the next Monday is never today', () => {
  const monday = { weekday: 'monday' as const };
  // 2027-01-04 is a Monday.
  assert.equal(
    daysAfter('2027-01-04T09:00:00.000Z', 0, 'UTC', monday),
    '2027-01-11T00:00:00.000Z'
  );
  assert.equal(
    daysAfter('2027-01-05T09:00:00.000Z', 0, 'UTC', {
      ...monday,
      hour: '18:30',
    }),
    '2027-01-11T18:30:00.000Z'
  );
  assert.equal(
    daysAfter('2027-01-05T09:00:00.000Z', 7, 'UTC', monday),
    '2027-01-18T00:00:00.000Z'
  );
  // Sunday evening in UTC is already Monday in Kolkata.
  assert.equal(
    daysAfter('2027-01-03T20:00:00.000Z', 0, 'Asia/Kolkata', monday),
    '2027-01-10T18:30:00.000Z'
  );
  assert.equal(
    daysAfter('2027-01-03T20:00:00.000Z', 0, 'UTC', monday),
    '2027-01-04T00:00:00.000Z'
  );
});

test('months and years, also from a day the next one has not', () => {
  const after = (from: string, n: number, unit: 'day' | 'month' | 'year') =>
    lengthAfter(from, n, unit, 'UTC');
  assert.equal(
    after('2027-01-31T09:00:00.000Z', 1, 'month'),
    '2027-02-28T09:00:00.000Z'
  );
  assert.equal(
    after('2028-02-29T09:00:00.000Z', 1, 'year'),
    '2029-02-28T09:00:00.000Z'
  );
  assert.equal(
    after('2027-11-30T23:59:59.999Z', 3, 'month'),
    '2028-02-29T23:59:59.999Z'
  );
  assert.equal(
    after('2027-01-04T09:00:00.000Z', 90, 'day'),
    '2027-04-04T09:00:00.000Z'
  );
  // Six months later the clocks there say the same hour.
  assert.equal(
    lengthAfter('2027-01-04T14:00:00.000Z', 6, 'month', 'America/New_York'),
    '2027-07-04T13:00:00.000Z'
  );
});

test('a day ends at its own midnight', () => {
  assert.equal(endOfDay('2027-03-31', 'UTC'), '2027-04-01T00:00:00.000Z');
  assert.equal(
    endOfDay('2027-03-31', 'Asia/Kolkata'),
    '2027-03-31T18:30:00.000Z'
  );
  assert.equal(
    endOfDay('2027-12-31', 'Pacific/Auckland'),
    '2027-12-31T11:00:00.000Z'
  );
  assert.equal(dayIn('2027-03-31T20:00:00.000Z', 'Asia/Kolkata'), '2027-04-01');
});

test('a zone or a day that is none answers null, and never throws', () => {
  for (const zone of ['', 'Mars/Base', 'x'.repeat(100)]) {
    assert.equal(isZone(zone), false);
    assert.equal(daysAfter('2027-01-04T09:00:00.000Z', 1, zone), null);
    assert.equal(momentOf('2027-01-04', zone), null);
    assert.equal(
      lengthAfter('2027-01-04T09:00:00.000Z', 1, 'year', zone),
      null
    );
    assert.equal(dayIn('2027-01-04T09:00:00.000Z', zone), null);
  }
  assert.equal(momentOf('2027-02-30', 'UTC'), null);
  assert.equal(endOfDay('soon', 'UTC'), null);
  assert.equal(daysAfter('soon', 1, 'UTC'), null);
  assert.ok(isZone('Asia/Kolkata'));
});
