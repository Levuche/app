// Who may open what, why not, and when it opens: from plain values, no
// database. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { day } from '../../test/course-days.ts';
import {
  type CourseNow,
  courseOpen,
  courseShut,
  endOfAccess,
  type Exception,
  type ItemOpen,
  itemOpen,
  type Lookup,
  mayPreview,
  nextOpening,
  openedByHand,
  outlineOpen,
  triesLeft,
  type Way,
} from './access.ts';
import { type Held, placesOf } from './opens.ts';
import {
  type Availability,
  type ItemRules,
  type Opens,
  readItemRules,
  type ReleaseItem,
} from './words.ts';

const COURSE: CourseNow = {
  state: 'published',
  endsOn: null,
  timezone: 'UTC',
  publishedReleaseId: 'r1',
  deletedAt: null,
};
const WAY: Way = {
  id: 'w1',
  source: 'order',
  offerId: 'o1',
  startsAt: day(0),
  endsAt: null,
  revokedAt: null,
  revokedReason: null,
  access: { t: 'no_end' },
  holds: [],
};
const ALL: Opens = { t: 'all', items: [], schedule: 'follow' };

const item = (
  id: string,
  parent: string | null = null,
  rules: Partial<ItemRules> = {},
  kind: ReleaseItem['kind'] = 'lesson'
): ReleaseItem => ({
  id,
  parent,
  kind,
  title: id,
  version: kind === 'section' ? null : `${id}-v1`,
  rules: { required: true, preview: false, availability: [], ...rules },
  seconds: null,
});
const waits = (...availability: Availability[]) => ({ availability });

const look = (items: ReleaseItem[], more: Partial<Lookup> = {}): Lookup => ({
  places: placesOf(items),
  held: [{ opens: ALL, oldBuyers: [], boughtAt: day(0) }],
  exceptions: [],
  clocks: {
    bought: day(0),
    let_in: day(0),
    first_opened: day(2),
    run_start: null,
  },
  done: new Map(),
  finished: false,
  timezone: 'UTC',
  now: day(0),
  ...more,
});
const early = (more: Partial<Exception> = {}): Exception => ({
  itemId: null,
  opensAt: null,
  extraTries: null,
  waived: false,
  ...more,
});

test('which courses are open to nobody', () => {
  const why = (more: Partial<CourseNow>, now = day(0)) =>
    courseShut({ ...COURSE, ...more }, now);
  assert.equal(why({}), null);
  assert.equal(why({ state: 'closed_to_new' }), null, 'learning goes on');
  assert.equal(why({ state: 'draft' }), 'not-published');
  assert.equal(why({ publishedReleaseId: null }), 'not-published');
  assert.equal(why({ state: 'ended' }), 'ended');
  assert.equal(why({ state: 'taken_down' }), 'taken-down');
  assert.equal(why({ deletedAt: day(0) }), 'gone');
  // Through its last day, by the course's own calendar.
  const ending = {
    state: 'ending' as const,
    endsOn: '2027-01-10',
    timezone: 'Asia/Kolkata',
  };
  assert.equal(why(ending, '2027-01-10T18:29:59.999Z'), null);
  assert.equal(why(ending, '2027-01-10T18:30:00.000Z'), 'ended');
  assert.equal(why({ ...ending, endsOn: null }), 'ended', 'no day to read');
  assert.equal(why({ ...ending, timezone: 'Mars/Base' }), 'ended');
});

test('one way in that counts is enough, and otherwise the reason is told', () => {
  const open = (ways: Way[], now = day(10), first: string | null = null) =>
    courseOpen(COURSE, ways, first, now);
  assert.deepEqual(open([]), { open: false, why: 'none' });
  const revoked = { ...WAY, revokedAt: day(3), revokedReason: 'refund' };
  const ended = { ...WAY, endsAt: day(5) };
  const held = {
    ...WAY,
    holds: [{ reason: 'late_payment' as const, from: day(6) }],
  };
  const later = { ...WAY, startsAt: day(20) };
  assert.deepEqual(open([revoked]), {
    open: false,
    why: 'revoked',
    at: day(3),
    reason: 'refund',
  });
  // What they can still do something about comes first.
  assert.deepEqual(open([revoked, ended]), {
    open: false,
    why: 'ended',
    at: day(5),
  });
  assert.deepEqual(open([revoked, ended, later]), {
    open: false,
    why: 'not-started',
    at: day(20),
  });
  assert.deepEqual(open([revoked, ended, later, held]), {
    open: false,
    why: 'held',
    reason: 'late_payment',
  });
  const both = open([revoked, held, WAY]);
  assert.ok(both.open);
  assert.deepEqual(both.ways, [WAY]);
  // Ended on the very moment it says.
  assert.ok(open([{ ...WAY, endsAt: day(10, 9, 0, 1) }]).open);
  assert.ok(!open([{ ...WAY, endsAt: day(10) }]).open);
  // A course that is shut is shut for those who paid too.
  assert.deepEqual(
    courseOpen({ ...COURSE, state: 'taken_down' }, [WAY], null, day(10)),
    { open: false, why: 'taken-down' }
  );
});

test('how long access lasts', () => {
  const until = (access: Way['access'], first: string | null, tz = 'UTC') =>
    endOfAccess(access, day(0), first, tz);
  assert.equal(until({ t: 'no_end' }, null), null);
  assert.equal(until(null, null), null);
  assert.equal(
    until({ t: 'length_from_purchase', n: 28, unit: 'day' }, null),
    day(28)
  );
  const opened = {
    t: 'length_from_first_open' as const,
    n: 3,
    unit: 'month' as const,
  };
  assert.equal(until(opened, null), null, 'not begun');
  assert.equal(until(opened, day(10)), '2027-04-14T09:00:00.000Z');
  // Bought again after an old first visit: not over before it begins.
  assert.equal(
    endOfAccess(opened, day(400), day(1), 'UTC'),
    '2028-05-08T09:00:00.000Z'
  );
  assert.equal(
    until({ t: 'until_date', date: '2027-06-30' }, null, 'Asia/Kolkata'),
    '2027-06-30T18:30:00.000Z'
  );
  assert.equal(until({ t: 'unknown' }, null), undefined);
  assert.equal(until({ t: 'until_date', date: 'soon' }, null), undefined);
});

test('a write that failed does not turn three months into for ever', () => {
  const way = {
    ...WAY,
    access: {
      t: 'length_from_first_open' as const,
      n: 3,
      unit: 'month' as const,
    },
  };
  const at = (now: string, first: string | null) =>
    courseOpen(COURSE, [way], first, now);
  assert.ok(at(day(300), null).open, 'never opened: it waits');
  assert.ok(at(day(80), day(0)).open);
  assert.deepEqual(at(day(100), day(0)), {
    open: false,
    why: 'ended',
    at: '2027-04-04T09:00:00.000Z',
  });
  const known = at(day(80), day(0));
  assert.equal(known.open && known.until, '2027-04-04T09:00:00.000Z');
});

test('words this code does not know are shut', () => {
  const open = (more: Partial<Way>) =>
    courseOpen(COURSE, [{ ...WAY, ...more }], null, day(1)).open;
  assert.ok(!open({ access: { t: 'unknown' } }));
  assert.ok(!open({ source: 'unknown' }));
  assert.ok(!open({ holds: [{ reason: 'unknown', from: day(0) }] }));
  // Buildbase gave an end itself: then its kind doesn't matter.
  assert.ok(open({ access: { t: 'unknown' }, endsAt: day(9) }));

  const rules = readItemRules('{"v":1,"availability":[{"t":"after_moon"}]}');
  const answers = [
    itemOpen('a', look([item('a', null, rules)])),
    itemOpen('a', look([item('a', null, {}, 'unknown')])),
    // In a free section, and opened by hand: still shut.
    itemOpen(
      'a',
      look(
        [item('s', null, { preview: true }, 'section'), item('a', 's', rules)],
        { exceptions: [early({ opensAt: day(0) })] }
      )
    ),
    itemOpen(
      'a',
      look([item('a', null, rules)], {
        held: [
          {
            opens: { ...ALL, schedule: 'all_at_once' },
            oldBuyers: [],
            boughtAt: day(0),
          },
        ],
      })
    ),
  ];
  for (const one of answers)
    assert.deepEqual(one, {
      open: false,
      why: 'waits',
      for: [{ why: 'unknown' }],
      at: null,
    });
});

test('lessons that open by days, dates and hours', () => {
  const at = (
    rule: Availability,
    now: string,
    more: Partial<Lookup> = {}
  ): ItemOpen =>
    itemOpen('a', look([item('a', null, waits(rule))], { now, ...more }));
  const week: Availability = { t: 'after_days', days: 7, clock: 'bought' };
  assert.deepEqual(at(week, day(6)), {
    open: false,
    why: 'waits',
    for: [{ why: 'later', at: day(7) }],
    at: day(7),
  });
  assert.ok(at(week, day(7)).open, 'on the very moment');
  // Day 0 at 9:00, bought at 9:00 already past it.
  assert.ok(
    at({ t: 'after_days', days: 0, clock: 'bought', at: '08:00' }, day(0)).open
  );
  const nine: Availability = { ...week, at: '09:00' };
  const kolkata = at(nine, day(6), { timezone: 'Asia/Kolkata' });
  assert.equal(
    !kolkata.open && kolkata.why === 'waits' && kolkata.at,
    day(7, 3, 30)
  );
  // Bought on Monday: the next Monday, a week on.
  const monday = at({ ...week, days: 0, weekday: 'monday' }, day(1));
  assert.equal(!monday.open && monday.why === 'waits' && monday.at, day(7, 0));
  // Each clock counts from its own day.
  assert.ok(at({ ...week, clock: 'first_opened' }, day(9)).open);
  assert.ok(!at({ ...week, clock: 'first_opened' }, day(8)).open);
  assert.deepEqual(at({ ...week, clock: 'run_start' }, day(99)), {
    open: false,
    why: 'waits',
    for: [{ why: 'no-clock', clock: 'run_start' }],
    at: null,
  });
  // A day is a day there; a moment is a moment.
  const date: Availability = { t: 'on_date', date: '2027-02-01' };
  assert.ok(!at(date, '2027-01-31T23:59:59.999Z').open);
  assert.ok(at(date, '2027-02-01T00:00:00.000Z').open);
  assert.ok(
    at(date, '2027-01-31T18:30:00.000Z', { timezone: 'Asia/Kolkata' }).open
  );
  assert.ok(!at({ ...date, at: '10:00' }, '2027-02-01T09:59:00.000Z').open);
  assert.ok(
    at(
      { t: 'on_date', date: '2027-02-01T12:00:00.000Z' },
      '2027-02-01T12:00:00.000Z'
    ).open
  );
  // A zone nobody knows never opens anything.
  assert.deepEqual(at(week, day(99), { timezone: 'Mars/Base' }), {
    open: false,
    why: 'waits',
    for: [{ why: 'unknown' }],
    at: null,
  });
});

test('in order, by hand, and after finishing', () => {
  const items = [
    item('a'),
    item('b', null, waits({ t: 'after_item', item: 'a' })),
    item('c', null, waits({ t: 'passed_item', item: 'q' })),
    item('q', null, {}, 'quiz'),
    item('hand', null, waits({ t: 'by_hand' })),
    item('bonus', null, waits({ t: 'after_finish' })),
  ];
  const at = (id: string, more: Partial<Lookup> = {}) => {
    const state = itemOpen(id, look(items, more));
    return state.open
      ? 'open'
      : state.why === 'waits'
        ? state.for[0].why
        : state.why;
  };
  assert.equal(at('b'), 'after-item');
  assert.equal(
    at('b', { done: new Map([['a', { done: true, passed: null }]]) }),
    'open'
  );
  // Done isn't passed.
  assert.equal(
    at('c', { done: new Map([['q', { done: true, passed: false }]]) }),
    'pass-item'
  );
  assert.equal(
    at('c', { done: new Map([['q', { done: true, passed: true }]]) }),
    'open'
  );
  assert.equal(at('hand'), 'by-hand');
  assert.equal(
    at('hand', { exceptions: [early({ itemId: 'hand', opensAt: day(0) })] }),
    'open'
  );
  assert.equal(at('bonus'), 'after-finish');
  assert.equal(at('bonus', { finished: true }), 'open');
  assert.equal(at('elsewhere'), 'not-here');
});

test("a section's rules hold for all in it, and all must hold", () => {
  const items = [
    item('one', null, {}, 'section'),
    item('a', 'one'),
    item('b', 'one', { required: false }),
    item(
      'two',
      null,
      waits(
        { t: 'after_item', item: 'one' },
        { t: 'after_days', days: 3, clock: 'bought' }
      ),
      'section'
    ),
    item('inner', 'two', {}, 'section'),
    item('c', 'inner'),
  ];
  const at = (now: string, done: string[]) =>
    itemOpen(
      'c',
      look(items, {
        now,
        done: new Map(done.map((id) => [id, { done: true, passed: null }])),
      })
    );
  assert.deepEqual(at(day(1), []), {
    open: false,
    why: 'waits',
    for: [
      { why: 'after-item', item: 'one' },
      { why: 'later', at: day(3) },
    ],
    // Time alone won't open it, so no day is promised.
    at: null,
  });
  const soon = at(day(1), ['a']);
  assert.equal(!soon.open && soon.why === 'waits' && soon.at, day(3));
  assert.ok(!at(day(5), ['b']).open, 'the one that need not be done');
  assert.ok(at(day(5), ['a']).open);
});

test('tiers: the widest one counts, and old buyers keep what they had', () => {
  const items = [
    item('one', null, {}, 'section'),
    item('a', 'one'),
    item('vip', null, {}, 'section'),
    item('v', 'vip', waits({ t: 'after_days', days: 7, clock: 'bought' })),
  ];
  const held = (opens: Partial<Opens>, more: Partial<Held> = {}): Held => ({
    opens: { ...ALL, ...opens },
    oldBuyers: [],
    boughtAt: day(0),
    ...more,
  });
  const at = (id: string, ...tiers: Held[]) =>
    itemOpen(id, look(items, { held: tiers, now: day(1) }));
  const basic = held({ t: 'only', items: ['one'] });
  assert.ok(at('a', basic).open);
  assert.deepEqual(at('v', basic), { open: false, why: 'not-in-tier' });
  assert.deepEqual(at('v'), { open: false, why: 'not-in-tier' });
  assert.deepEqual(at('a', held({ t: 'none' })), {
    open: false,
    why: 'not-in-tier',
  });
  assert.deepEqual(at('v', held({ t: 'except', items: ['vip'] })), {
    open: false,
    why: 'not-in-tier',
  });
  // Two tiers: one has it on its day, one all at once.
  assert.ok(!at('v', basic, held({})).open);
  assert.deepEqual(at('v', held({}), held({ schedule: 'all_at_once' })), {
    open: true,
    how: 'tier',
  });
  const kept = [{ item: 'vip', bought_before: day(20) }];
  const old = { ...basic, oldBuyers: kept };
  assert.ok(itemOpen('v', look(items, { held: [old], now: day(9) })).open);
  assert.ok(!at('v', { ...old, boughtAt: day(20) }).open, 'bought on that day');
});

test('all at once leaves out days, never the order', () => {
  const items = [
    item('a'),
    item(
      'b',
      null,
      waits(
        { t: 'after_item', item: 'a' },
        { t: 'on_date', date: '2030-01-01' }
      )
    ),
  ];
  const held: Held[] = [
    {
      opens: { ...ALL, schedule: 'all_at_once' },
      oldBuyers: [],
      boughtAt: day(0),
    },
  ];
  assert.deepEqual(itemOpen('b', look(items, { held })), {
    open: false,
    why: 'waits',
    for: [{ why: 'after-item', item: 'a' }],
    at: null,
  });
  const done = new Map([['a', { done: true, passed: null }]]);
  assert.ok(itemOpen('b', look(items, { held, done })).open);
});

test("one learner's own rule opens early, never later, and no other tier", () => {
  const items = [
    item(
      's',
      null,
      waits({ t: 'after_days', days: 30, clock: 'bought' }),
      'section'
    ),
    item('a', 's'),
  ];
  const at = (exceptions: Exception[], more: Partial<Lookup> = {}) =>
    itemOpen('a', look(items, { exceptions, now: day(5), ...more }));
  assert.deepEqual(at([early({ itemId: 's', opensAt: day(4) })]), {
    open: true,
    how: 'exception',
  });
  const sooner = at([early({ itemId: 'a', opensAt: day(9) })]);
  assert.equal(!sooner.open && sooner.why === 'waits' && sooner.at, day(9));
  const no = at([early({ itemId: 'a', opensAt: day(60) })]);
  assert.equal(!no.open && no.why === 'waits' && no.at, day(30));
  assert.ok(!at([early({ itemId: 'other', opensAt: day(1) })]).open);
  assert.deepEqual(at([early({ opensAt: day(1) })], { held: [] }), {
    open: false,
    why: 'not-in-tier',
  });
  const places = placesOf(items);
  assert.ok(
    openedByHand('a', places, [early({ itemId: 's', opensAt: day(4) })], day(5))
  );
  assert.ok(
    !openedByHand(
      'a',
      places,
      [early({ itemId: 's', opensAt: day(6) })],
      day(5)
    )
  );
});

test('a free lesson is for everyone, while the course is open', () => {
  const items = [
    item('s', null, { preview: true }, 'section'),
    item('a', 's'),
    item('b', null, {
      preview: true,
      ...waits({ t: 'on_date', date: '2030-01-01' }),
    }),
    item('c'),
  ];
  const places = placesOf(items);
  const may = (id: string, course: Partial<CourseNow> = {}) =>
    mayPreview(id, places, { ...COURSE, ...course }, day(0));
  assert.ok(may('a') && may('b'));
  assert.ok(!may('c') && !may('s') && !may('elsewhere'));
  assert.ok(!may('a', { state: 'taken_down' }));
  assert.ok(!may('a', { state: 'draft' }));
  // Also for someone whose tier hasn't got it.
  assert.deepEqual(itemOpen('b', look(items, { held: [] })), {
    open: true,
    how: 'preview',
  });
});

test('the next lesson that opens by itself', () => {
  const after = (days: number) =>
    waits({ t: 'after_days', days, clock: 'bought' });
  const items = [
    item('a'),
    item('s', null, after(3), 'section'),
    item('b', 's'),
    item('c', null, after(2)),
    item('d', null, waits({ t: 'by_hand' })),
  ];
  assert.deepEqual(nextOpening(look(items)), { item: items[3], at: day(2) });
  assert.equal(nextOpening(look(items, { now: day(2) }))?.item.id, 'b');
  assert.equal(nextOpening(look(items, { now: day(9) })), null);
  assert.equal(outlineOpen(look(items)).size, 5);
});

test('tries left', () => {
  const more = [
    early({ itemId: 'q', extraTries: 2 }),
    early({ extraTries: 1 }),
  ];
  assert.equal(triesLeft({ tries: 3 }, 1, 'q', []), 2);
  assert.equal(triesLeft({ tries: 3 }, 3, 'q', more), 3);
  assert.equal(triesLeft({ tries: 3 }, 3, 'other', more), 1);
  assert.equal(triesLeft({ tries: 3 }, 9, 'other', []), 0);
  assert.equal(triesLeft({}, 9, 'q', []), null);
  assert.equal(triesLeft(undefined, 9, 'q', []), null);
});
