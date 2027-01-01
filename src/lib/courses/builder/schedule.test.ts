// The schedule a creator sees is the one a learner gets. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesOf } from '../opens.ts';
import type { Availability, ItemRules } from '../words.ts';
import {
  dayAfter,
  openings,
  planned,
  rulesFor,
  type Scheduled,
  scheduleOf,
} from './schedule.ts';

const RULES: ItemRules = { required: true, preview: false, availability: [] };
const one = (
  id: string,
  parent: string | null = null,
  availability: Availability[] = [],
  more: Partial<ItemRules> = {}
): Scheduled => ({
  id,
  parent,
  kind: /[A-Z]/.test(id) ? 'section' : 'lesson',
  title: id,
  rules: { ...RULES, availability, ...more },
});
const days = (n: number, more = {}): Availability => ({
  t: 'after_days',
  days: n,
  clock: 'bought',
  ...more,
});
const HOW = { timezone: 'Asia/Kolkata', day: '2027-01-06' };

test('by day, with a section’s rule and the lesson’s own both held', () => {
  const items = [
    one('a'),
    one('B', null, [days(7)]),
    one('b1', 'B'),
    one('b2', 'B', [days(9)]),
    one('b3', 'B', [], { preview: true }),
    one('c', null, [days(7, { at: '09:00' })]),
    one('d', null, [{ t: 'on_date', date: '2027-01-08' }]),
  ];
  const { groups, opening } = scheduleOf(items, HOW);
  assert.deepEqual(
    groups.map((group) => [
      group.t === 'day' ? group.day : group.t,
      group.items,
    ]),
    [
      ['start', ['a', 'b3']],
      [3, ['d']],
      [8, ['b1', 'c']],
      [10, ['b2']],
    ]
  );
  assert.deepEqual(opening.get('b3'), { t: 'start', free: true });
  // 9:00 in India.
  assert.equal(
    (opening.get('c') as { at: string }).at,
    '2027-01-13T03:30:00.000Z'
  );
});

test('what waits for something says for what, and since when at the least', () => {
  const items = [
    one('a'),
    one('b', null, [{ t: 'after_item', item: 'a' }, days(3)]),
    one('c', null, [{ t: 'by_hand' }]),
    one('d', null, [days(1, { clock: 'run_start' })]),
    one('e', null, [{ t: 'unknown' }]),
  ];
  const { groups, opening } = scheduleOf(items, HOW);
  assert.deepEqual(
    groups.map((group) => group.items),
    [['a'], ['b', 'c', 'd', 'e']]
  );
  const b = opening.get('b')!;
  assert.ok(b.t === 'waits' && b.at === '2027-01-08T18:30:00.000Z');
  assert.deepEqual(opening.get('d'), {
    t: 'waits',
    for: [{ why: 'no-clock', clock: 'run_start' }],
    at: null,
  });
  assert.deepEqual(rulesFor('b', placesOf(items)).length, 2);
});

test('one section a week, one lesson a day, in order, or all at once', () => {
  const items = [
    one('A', null, [{ t: 'by_hand' }]),
    one('a1', 'A', [days(3)]),
    one('B'),
    one('b1', 'B'),
    one('b2', 'B', [], { preview: true }),
    one('C'),
    one('c1', 'C'),
  ];
  const weekly = planned(items, { t: 'every', what: 'sections', days: 7 });
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(weekly).map(([id, rules]) => [id, rules.availability])
    ),
    {
      a1: [],
      B: [{ t: 'after_days', days: 7, clock: 'first_opened' }],
      C: [{ t: 'after_days', days: 14, clock: 'first_opened' }],
    }
  );
  const daily = planned(items, {
    t: 'every',
    what: 'lessons',
    days: 1,
    clock: 'bought',
    at: '07:00',
  });
  // The first is open; the free one never waits; the day still counts it.
  assert.deepEqual(Object.keys(daily), ['a1', 'b1', 'c1']);
  assert.deepEqual(daily.c1.availability, [
    { t: 'after_days', days: 3, clock: 'bought', at: '07:00' },
  ]);
  const order = planned(items, { t: 'order' });
  assert.deepEqual(order.c1.availability, [{ t: 'after_item', item: 'b1' }]);
  assert.equal(order.b2, undefined);
  // By hand stays by hand.
  assert.deepEqual(Object.keys(planned(items, { t: 'all' })), ['a1']);
  assert.equal(
    planned([one('x', null, [{ t: 'unknown' }])], { t: 'all' }).x,
    undefined
  );
});

test('a year of daily lessons is worked out in a moment', () => {
  const items = Array.from({ length: 604 }, (_, i) =>
    one(`l${i}`, null, i ? [days(i)] : [])
  );
  const start = performance.now();
  assert.equal(openings(items, HOW).size, 604);
  assert.ok(performance.now() - start < 1500);
  assert.equal(dayAfter('2027-01-06', 30, 'Asia/Kolkata'), '2027-02-05');
});
