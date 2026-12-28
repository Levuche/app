// Clocks on a page that runs no script: how long a drawn page holds, and
// what each answer says of its age. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PageSnapshot } from '../../src/lib/db.ts';
import {
  clockHeaders,
  keptClock,
  pageClock,
  withPageAge,
} from './page-clock.ts';

const blocks = (...all: [string, Record<string, unknown>][]) =>
  all.map(([type, props], at) => ({
    id: `b${at}`,
    type,
    props,
  })) as PageSnapshot['blocks'];

const now = Date.UTC(2026, 11, 28, 15, 31, 20);
const at = (hour: number, minute: number) =>
  Date.UTC(2026, 11, 28, hour, minute);

test('a page holds until the next quarter hour, or a countdown’s end', () => {
  assert.equal(pageClock(blocks(['text-block', { text: 'Hi' }]), now), null);
  const time: [string, Record<string, unknown>] = [
    'local-time',
    { city: 'mumbai' },
  ];
  assert.deepEqual(pageClock(blocks(time), now), {
    drawnAt: now,
    until: at(15, 45),
  });
  const ends = (to: unknown) =>
    pageClock(blocks(time, ['countdown', { to }]), now)?.until;
  assert.equal(ends('2026-12-28T15:40:00Z'), at(15, 40));
  // Later, over already, or not a date.
  assert.equal(ends('2027-01-01T00:00:00Z'), at(15, 45));
  assert.equal(ends('2026-12-01T00:00:00Z'), at(15, 45));
  assert.equal(ends('soon'), at(15, 45));
  assert.equal(ends(undefined), at(15, 45));
  // On the quarter itself, the next one.
  assert.equal(pageClock(blocks(time), at(15, 45))?.until, at(16, 0));
});

test('a kept copy keeps its clock, and says its age when sent', () => {
  const clock = { drawnAt: now, until: at(15, 45) };
  const copy = new Response('', { headers: clockHeaders(clock) });
  assert.deepEqual(keptClock(copy), clock);
  assert.equal(keptClock(new Response('')), null);
  const html = '<html style="--page-age:0;"><p>--page-age:0</p>';
  assert.equal(
    withPageAge(html, clock, now + 61_250),
    '<html style="--page-age:61.3;"><p>--page-age:0</p>'
  );
  assert.equal(withPageAge(html, null, now), html);
});
