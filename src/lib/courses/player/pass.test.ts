// The player's sealed passes, its address, and what it may claim was watched.
// Every value is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseKeys } from '../keys.ts';
import { bitsOf } from '../watched.ts';
import { playerAddress, playerBase, sitePlayerBase } from './address.ts';
import {
  canWatch,
  furthestIn,
  MAX_PARTS,
  possible,
  readParts,
  startAt,
} from './claims.ts';
import { type Pass, seal, unseal } from './pass.ts';
import { readSaid } from './watching.ts';

const env = { COURSE_SECRET_1: 'made-up-secret-made-up-secret-made' };
const keys = courseKeys(env)!;
const now = new Date('2027-01-01T10:00:00.000Z');
const later = (minutes: number) =>
  new Date(now.getTime() + minutes * 60 * 1000);
const INPUT = {
  who: { t: 'learner', enrolment: 'made-up-pass' },
  siteId: 'site-1',
  course: 'course-1',
  item: 'item-1',
  version: 'version-1',
  media: 'media-1',
  title: 'Knots',
} as const;
const passOf = (address: string | null) => address!.split('/v/')[1];

test('an address says who and what, and nobody else can read or change it', async () => {
  const address = await playerAddress(env, 'https://play.example', INPUT, now);
  assert.match(address!, /^https:\/\/play\.example\/v\/1[\w-]+$/);
  assert.ok(
    !atob(
      passOf(address).slice(1, 101).replace(/-/g, '+').replace(/_/g, '/')
    ).includes('made-up-pass')
  );
  const opened = await unseal<Pass>(keys, 'open', passOf(address), later(59));
  assert.ok(opened.ok);
  assert.deepEqual(opened.data.who, INPUT.who);
  assert.equal(opened.data.item, 'item-1');
  assert.equal(opened.data.theme, 'auto');
});

test('a pass that is old, changed, made for something else or elsewhere opens nothing', async () => {
  const text = passOf(await playerAddress(env, '', INPUT, now));
  const old = await unseal<Pass>(keys, 'open', text, later(60));
  assert.ok(!old.ok && old.why === 'old' && old.data.siteId === 'site-1');
  const middle = text[60] === 'A' ? 'B' : 'A';
  for (const [use, one] of [
    ['play', text],
    ['open', `${text.slice(0, 60)}${middle}${text.slice(61)}`],
    ['open', `2${text.slice(1)}`],
    ['open', text.slice(0, -4)],
    ['open', ''],
    ['open', 'x'.repeat(10_000)],
    ['open', null],
  ] as const)
    assert.deepEqual(await unseal(keys, use, one, now), {
      ok: false,
      why: 'wrong',
    });
  const others = courseKeys({
    COURSE_SECRET_1: 'another-made-up-secret-another-made',
  })!;
  assert.equal((await unseal(others, 'open', text, now)).ok, false);
  // A new secret beside the old one: what the old one made still opens.
  const both = courseKeys({ ...env, COURSE_SECRET_2: 'z'.repeat(32) })!;
  assert.equal((await unseal(both, 'open', text, now)).ok, true);
  assert.equal(await playerAddress({}, '', INPUT, now), null);
});

test('what a page says of a film is held to what it may be', async () => {
  const read = async (more: object) => {
    const text = passOf(
      await playerAddress(env, '', { ...INPUT, ...more }, now)
    );
    const opened = await unseal<Pass>(keys, 'open', text, now);
    assert.ok(opened.ok);
    return opened.data;
  };
  const next = { title: 'Next', path: '/account/course/c/i' };
  assert.deepEqual((await read({ next })).next, next);
  for (const path of ['//evil.example', 'https://evil.example', '/\\evil', 'x'])
    assert.equal((await read({ next: { ...next, path } })).next, null);
  assert.equal((await read({ accent: '#AA00ff' })).accent, '#aa00ff');
  assert.equal((await read({ accent: 'red;x' })).accent, null);
  assert.equal((await read({ theme: 'odd' })).theme, 'auto');
});

test('the player has one address in production and one on dev', () => {
  assert.equal(playerBase({}), 'https://play.levuche.page');
  assert.equal(
    playerBase({ SITES_PATH_HOST: 'sites-dev.levuche.com' }),
    'https://sites-dev.levuche.com/play'
  );
  assert.equal(
    playerBase({ origin: 'http://localhost:3102' }),
    'http://localhost:3102/play'
  );
  // Asked from a creator's own domain, it's still ours.
  assert.equal(
    sitePlayerBase({}, new URL('https://maya.example/x')),
    'https://play.levuche.page'
  );
  assert.equal(
    sitePlayerBase(
      { SITES_PATH_HOST: 'localhost' },
      new URL('http://localhost:3102/maya')
    ),
    'http://localhost:3102/play'
  );
});

test('only what can be true is taken', () => {
  const length = 100;
  // 15 seconds at the fastest speed, and a little for messages that are late.
  assert.equal(canWatch(15_000), 37.5);
  assert.equal(canWatch(-5), 0);
  assert.deepEqual(possible([{ from: 0, to: 15 }], { length, budget: 37.5 }), {
    parts: [{ from: 0, to: 15 }],
    seconds: 15,
  });
  // The whole film in 15 seconds: as far as the time goes.
  assert.deepEqual(possible([{ from: 0, to: 100 }], { length, budget: 37.5 }), {
    parts: [{ from: 0, to: 37.5 }],
    seconds: 37.5,
  });
  // Past the end, backwards, and no time at all.
  assert.deepEqual(possible([{ from: 95, to: 900 }], { length, budget: 50 }), {
    parts: [{ from: 95, to: 100 }],
    seconds: 5,
  });
  assert.equal(
    possible([{ from: 9, to: 3 }], { length, budget: 50 }).seconds,
    0
  );
  assert.equal(
    possible([{ from: 0, to: 9 }], { length, budget: 0 }).seconds,
    0
  );
  // Seen twice is paid for twice.
  const twice = [
    { from: 0, to: 10 },
    { from: 0, to: 10 },
  ];
  assert.equal(possible(twice, { length, budget: 30 }).seconds, 20);
  // Little jumps all through the film don't make it watched.
  const jumps = Array.from({ length: 40 }, (_, i) => ({
    from: i * 60,
    to: i * 60 + 0.6,
  }));
  const kept = possible(jumps, { length: 3000, budget: 37.5 }).parts;
  assert.ok(kept.length <= 9);
});

test('a message is read whole or not at all', () => {
  assert.deepEqual(readParts([[0, 5]]), [{ from: 0, to: 5 }]);
  for (const bad of [
    'x',
    [1],
    [[0]],
    [[-1, 5]],
    [['0', 5]],
    [[0, Infinity]],
    Array(MAX_PARTS + 1).fill([0, 1]),
  ])
    assert.equal(readParts(bad), null);
  assert.equal(readSaid(null), null);
  assert.equal(readSaid({ position: -1 }), null);
  assert.deepEqual(readSaid({ session: "x' OR 1", leaving: 'yes' }), {
    session: null,
    parts: [],
    position: 0,
    ago: 0,
    leaving: false,
    done: false,
  });
});

test('a film goes on where it was left, and from the start after its end', () => {
  assert.equal(startAt(62, 600), 62);
  assert.equal(startAt(0, null), 0);
  assert.equal(startAt(62, null), 62);
  assert.equal(startAt(600, 600), 0);
  assert.equal(startAt(595, 600), 0);
  assert.equal(furthestIn(bitsOf([{ from: 0, to: 12 }])), 15);
  assert.equal(furthestIn(bitsOf([{ from: 40, to: 43 }])), 45);
  assert.equal(furthestIn(new Uint8Array()), 0);
});
