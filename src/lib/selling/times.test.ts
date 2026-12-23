// Picking a time on the buy page (#370): zones, dates and addresses.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUYER_SELLING_WORDS } from '../selling-copy.ts';
import {
  buyerZone,
  dateIn,
  DAYS_SHOWN,
  pageOf,
  readFreeTimes,
  readPlaces,
  readSlot,
  startOfDate,
  timesAround,
  timesHref,
  timesRange,
} from './times.ts';
import { refIn } from '../sharing.ts';

const NOW = Date.parse('2027-03-10T20:00:00Z');

test('the zone is the one chosen, then where the buyer is, then the creator’s', () => {
  assert.equal(
    buyerZone('Asia/Kolkata', 'America/New_York', 'Europe/London'),
    'Asia/Kolkata'
  );
  assert.equal(
    buyerZone('Not/AZone', 'America/New_York', 'Europe/London'),
    'America/New_York'
  );
  assert.equal(buyerZone(null, undefined, 'Europe/London'), 'Europe/London');
  assert.equal(buyerZone('', 7, 'Europe/London'), 'Europe/London');
  // An older name for a place shows as the one in use now.
  assert.equal(
    buyerZone(null, 'Asia/Calcutta', 'Europe/London'),
    'Asia/Kolkata'
  );
});

test('a date starts when its zone’s clock says, also when the clocks change', () => {
  const at = (date: string, zone: string) =>
    new Date(startOfDate(date, zone)).toISOString();
  assert.equal(at('2027-03-10', 'UTC'), '2027-03-10T00:00:00.000Z');
  assert.equal(at('2027-03-10', 'Asia/Kolkata'), '2027-03-09T18:30:00.000Z');
  assert.equal(
    at('2027-03-10', 'America/Los_Angeles'),
    '2027-03-10T08:00:00.000Z'
  );
  assert.equal(
    at('2027-03-10', 'Pacific/Kiritimati'),
    '2027-03-09T10:00:00.000Z'
  );
  // The day after the clocks went forward in New York.
  assert.equal(
    at('2027-03-15', 'America/New_York'),
    '2027-03-15T04:00:00.000Z'
  );
  assert.equal(
    at('2027-03-14', 'America/New_York'),
    '2027-03-14T05:00:00.000Z'
  );
});

test('the dates shown stay between today and the last day booked', () => {
  // 1:30 on the 11th in Kolkata.
  const today = timesRange(null, 'Asia/Kolkata', NOW, 60);
  assert.equal(today.from, '2027-03-11');
  assert.equal(today.first, true);
  assert.equal(
    dateIn(today.end - 1, 'Asia/Kolkata'),
    '2027-03-24',
    `${DAYS_SHOWN} days`
  );
  for (const wrong of ['2020-01-01', 'soon', '2027-02-30', '', '2027-3-9'])
    assert.equal(timesRange(wrong, 'Asia/Kolkata', NOW, 60).from, '2027-03-11');
  assert.equal(timesRange('2027-04-01', 'UTC', NOW, 60).from, '2027-04-01');
  assert.equal(timesRange('2099-04-01', 'UTC', NOW, 60).from, '2027-05-09');

  assert.deepEqual(timesAround('2027-03-10', 'UTC', NOW, 60), {
    later: '2027-03-24',
  });
  assert.deepEqual(timesAround('2027-03-15', 'UTC', NOW, 60), {
    earlier: '2027-03-10',
    later: '2027-03-29',
  });
  assert.deepEqual(timesAround('2027-05-09', 'UTC', NOW, 60), {
    earlier: '2027-04-25',
  });
  assert.deepEqual(timesAround('2027-03-10', 'UTC', NOW, 7), {});
  assert.equal(pageOf('2027-03-20', 'UTC', NOW), undefined);
  assert.equal(pageOf('2027-03-24', 'UTC', NOW), '2027-03-24');
});

test('choices are links on this page, and a time is a full moment in UTC', () => {
  assert.equal(timesHref('/buy/b1', {}), '/buy/b1');
  assert.equal(
    timesHref('/buy/b1', {
      tz: 'Asia/Kolkata',
      slot: '2027-03-11T09:00:00.000Z',
    }),
    '/buy/b1?tz=Asia%2FKolkata&slot=2027-03-11T09%3A00%3A00.000Z'
  );
  assert.equal(readSlot('2027-03-11T09:00Z'), '2027-03-11T09:00:00.000Z');
  for (const wrong of [
    null,
    '',
    'tomorrow',
    '2027-03-11',
    '2027-03-11T09:00:00+05:30',
    '2027-13-41T09:00:00Z',
  ])
    assert.equal(readSlot(wrong), null, String(wrong));
});

test('free times are read in order, without full or broken ones', () => {
  assert.equal(readFreeTimes(null), null);
  assert.equal(readFreeTimes({ slots: 'none' }), null);
  const time = (start: string, end: string, remaining: unknown = 1) => ({
    start,
    end,
    remaining,
  });
  assert.deepEqual(
    readFreeTimes({
      slots: [
        time('2027-03-12T10:00:00Z', '2027-03-12T10:30:00Z', 3),
        time('2027-03-11T10:00:00Z', '2027-03-11T10:30:00Z'),
        time('2027-03-11T11:00:00Z', '2027-03-11T11:30:00Z', 0),
        time('2027-03-11T12:00:00Z', '2027-03-11T12:00:00Z'),
        time('soon', '2027-03-11T12:00:00Z'),
        null,
      ],
    }),
    [
      time('2027-03-11T10:00:00.000Z', '2027-03-11T10:30:00.000Z'),
      time('2027-03-12T10:00:00.000Z', '2027-03-12T10:30:00.000Z', 3),
    ]
  );
});

test('a group session’s places are a number the time has room for', () => {
  assert.equal(readPlaces(null, 5), 1);
  assert.equal(readPlaces('3', 5), 3);
  for (const wrong of ['0', '6', '-1', '1.5', 'two', '1e2'])
    assert.equal(readPlaces(wrong, 5), null, wrong);
});

test('the buyer reads the creator’s cancel and move rules', () => {
  const { rules } = BUYER_SELLING_WORDS.call;
  const cancel = { minutesBefore: 1440, refund: 'full' as const };
  const move = { minutesBefore: 120, maxTimes: 2 };
  assert.equal(
    rules({ cancel, move }, 'Sam', false),
    'You can cancel until 24 hours before for a full refund. You can move it until 2 hours before.'
  );
  // A free call has nothing to give back.
  assert.equal(
    rules({ cancel, move: null }, 'Sam', true),
    'You can cancel until 24 hours before. To move it, ask Sam.'
  );
  assert.equal(
    rules({ cancel: null, move: null }, 'Sam', false),
    'Need to cancel or move it? Ask Sam.'
  );
});

test('an affiliate’s code on the buy page’s address stays through the times (app#1024)', () => {
  const action = '/buy/b1?ref=FAN10';
  assert.equal(refIn(action), 'FAN10');
  assert.equal(refIn('/buy/b1'), undefined);
  assert.equal(
    timesHref(action, { day: '2026-12-24' }),
    '/buy/b1?ref=FAN10&day=2026-12-24'
  );
});
