// A Map card's opening hours for search engines (#1000). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openingHours } from './opening-hours.ts';

/** One row as "Mo Tu 10:00-19:00", or '' when it's left out. */
const read = (days: string, time: string) =>
  openingHours([{ days, time }])
    .map(
      (one) =>
        `${(one.dayOfWeek as string[]).map((day) => day.slice(0, 2)).join(' ')} ${one.opens}-${one.closes}`
    )
    .join('; ');

test('rows a person writes are read', () => {
  assert.equal(read('Mon–Fri', '10 am–7 pm'), 'Mo Tu We Th Fr 10:00-19:00');
  assert.equal(
    read('Monday to Friday', '9:30am - 5pm'),
    'Mo Tu We Th Fr 09:30-17:00'
  );
  assert.equal(read('Sat, Sun', '11:00–16:00'), 'Sa Su 11:00-16:00');
  assert.equal(read('Sat & Sun', '12 pm to 12 am'), 'Sa Su 12:00-00:00');
  assert.equal(read('Fri-Mon', '8 a.m. – 12 p.m.'), 'Mo Fr Sa Su 08:00-12:00');
  assert.equal(
    read('Every day', '18:00-02:00'),
    'Mo Tu We Th Fr Sa Su 18:00-02:00'
  );
  assert.equal(
    read('Tues', '10 am–1 pm, 3 pm–7 pm'),
    'Tu 10:00-13:00; Tu 15:00-19:00'
  );
});

test('a row that could mean two things, or nothing, is left out', () => {
  for (const [days, time] of [
    ['Mon–Fri', '9–5'],
    ['Mon–Fri', '9:00–5:00'],
    ['Mon–Fri', '1:00–5:00'],
    ['Mon–Fri', '10–7 pm'],
    ['Mon–Fri', 'By appointment'],
    ['Mon–Fri', '25:00–26:00'],
    ['Mon–Fri', '10 am'],
    ['Sunday', 'Closed'],
    ['Lunes', '10:00–19:00'],
    ['Mon–Fri except holidays', '10:00–19:00'],
    ['constructor', '10:00–19:00'],
    ['', ''],
  ])
    assert.equal(read(days, time), '', `${days} ${time}`);
  assert.deepEqual(openingHours(undefined), []);
  assert.deepEqual(openingHours([null, 'x', { days: 1, time: 2 }]), []);
});
