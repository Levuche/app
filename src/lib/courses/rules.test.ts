// Tiers, progress, what stands in the way of publishing, watched time, ids
// and keys: plain functions, no database. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isId,
  newCertificateCode,
  newId,
  readCertificateCode,
  slugFrom,
} from './ids.ts';
import { courseKeys, emailKeys, openName, sealName } from './keys.ts';
import { lostBy, placesOf, tierOpens } from './opens.ts';
import {
  canComplete,
  certificateDue,
  completionOf,
  countOf,
  doneBy,
  itemDone,
  type Work,
} from './progress.ts';
import {
  type PublishDraft,
  publishProblems,
  type PublishProblem,
} from './publish-rules.ts';
import {
  type Availability,
  type FinishRule,
  type ItemRules,
  type Opens,
  type ReleaseItem,
} from './words.ts';
import { bitsOf, joinBits, percentWatched, secondsIn } from './watched.ts';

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
  version: null,
  rules: { required: true, preview: false, availability: [], ...rules },
  seconds: null,
});
const section = (id: string, parent: string | null = null, rules = {}) =>
  item(id, parent, rules, 'section');
const after = (...items: string[]): { availability: Availability[] } => ({
  availability: items.map((one) => ({ t: 'after_item', item: one })),
});
const opens = (t: Opens['t'], ...items: string[]): Opens => ({
  t,
  items,
  schedule: 'follow',
});
const doing = (done: string[], passed: string[] = []) =>
  new Map(
    [...new Set([...done, ...passed])].map((id) => [
      id,
      { done: done.includes(id), passed: passed.includes(id) || null },
    ])
  );

test('what a tier opens, and what it lost', () => {
  const before = placesOf([
    section('s'),
    item('a', 's'),
    item('b', 's'),
    item('c'),
  ]);
  assert.ok(tierOpens(opens('only', 's'), 'a', before));
  assert.ok(!tierOpens(opens('only', 's'), 'c', before));
  assert.ok(!tierOpens(opens('except', 's'), 'a', before));
  assert.ok(!tierOpens(opens('all'), 'elsewhere', before));
  assert.ok(!tierOpens(opens('none'), 'a', before));
  // b left the section, and a left the course: only b is lost to the tier.
  const now = placesOf([section('s'), item('b'), item('c')]);
  assert.deepEqual(
    lostBy(
      { opens: opens('only', 's'), places: before },
      { opens: opens('only', 's'), places: now }
    ),
    ['b']
  );
  // A circle in an outline that can't be: it still ends.
  assert.equal(
    placesOf([section('x', 'y'), section('y', 'x')]).line('x').length,
    2
  );
});

test('when a lesson is done', () => {
  const work: Work = {
    opened: true,
    marked: false,
    watchedPercent: 89,
    sent: false,
    passed: false,
    approved: false,
  };
  assert.equal(doneBy({ t: 'opened' }, work), 'opened');
  assert.equal(doneBy({ t: 'marked' }, work), null);
  assert.equal(
    doneBy({ t: 'marked' }, { ...work, marked: true }),
    'by_learner'
  );
  assert.equal(doneBy({ t: 'watched', percent: 90 }, work), null);
  assert.equal(doneBy({ t: 'watched', percent: 89 }, work), 'watched');
  assert.equal(
    doneBy({ t: 'watched', percent: 50 }, { ...work, watchedPercent: null }),
    null
  );
  assert.equal(doneBy({ t: 'sent' }, { ...work, sent: true }), 'sent');
  assert.equal(doneBy({ t: 'passed' }, { ...work, sent: true }), null);
  assert.equal(
    doneBy({ t: 'approved' }, { ...work, approved: true }),
    'approved'
  );
  assert.equal(
    doneBy({ t: 'unknown' }, { ...work, marked: true, passed: true }),
    null
  );

  const rules = { completion: { t: 'opened' as const } };
  assert.deepEqual(completionOf(item('a'), {}), { t: 'marked' });
  assert.deepEqual(completionOf(item('a'), rules), { t: 'opened' });
  assert.deepEqual(completionOf(item('q', null, {}, 'quiz'), rules), {
    t: 'sent',
  });
  assert.deepEqual(
    completionOf(item('q', null, {}, 'quiz'), rules, { pass_mark_percent: 70 }),
    { t: 'passed' }
  );
  assert.deepEqual(completionOf(item('w', null, {}, 'assignment'), {}), {
    t: 'sent',
  });
  assert.deepEqual(completionOf(section('s'), {}), { t: 'unknown' });
  const body = { blocks: 1, films: 0, questions: 0, passMark: null };
  assert.ok(!canComplete({ t: 'watched', percent: 90 }, 'lesson', body));
  assert.ok(!canComplete({ t: 'approved' }, 'quiz', body));
  assert.ok(!canComplete({ t: 'passed' }, 'quiz', { ...body, questions: 2 }));
  assert.ok(
    canComplete({ t: 'passed' }, 'quiz', {
      ...body,
      questions: 2,
      passMark: 50,
    })
  );
});

test('a section is done when what must be done in it is', () => {
  const places = placesOf([
    section('s'),
    item('a', 's'),
    item('b', 's', { required: false }),
    section('extra', null, { required: false }),
    item('c', 'extra'),
    item('d', 'extra'),
    section('empty'),
  ]);
  const is = (id: string, done: string[], mine?: (id: string) => boolean) =>
    itemDone(id, places, doing(done), mine);
  assert.ok(is('s', ['a']));
  assert.ok(!is('s', ['b']));
  assert.ok(!is('extra', ['c']) && is('extra', ['c', 'd']));
  assert.ok(!is('empty', []) && !is('gone', []));
  // A tier without d doesn't wait for it.
  assert.ok(is('extra', ['c'], (id) => id !== 'd'));
});

test('when a course is finished', () => {
  const items = [
    item('a'),
    item('b'),
    item('x', null, { required: false }),
    item('hand', null, { availability: [{ t: 'by_hand' }] }),
    section('s', null, { required: false }),
    item('in', 's'),
  ];
  const count = (
    finish: FinishRule[],
    done: string[],
    mine: (id: string) => boolean = () => true,
    handed?: (id: string) => boolean
  ) =>
    countOf({ items, rules: { finish, names: [] } }, doing(done), mine, handed);
  const all: FinishRule[] = [{ t: 'all_required' }];
  assert.deepEqual(count(all, ['a', 'x', 'in']), {
    required: 2,
    done: 1,
    finished: false,
  });
  assert.ok(count(all, ['a', 'b']).finished);
  // Opened by hand for this one: now it counts for them.
  assert.ok(!count(all, ['a', 'b'], undefined, (id) => id === 'hand').finished);
  // A smaller tier finishes what it has.
  assert.deepEqual(
    count(all, ['a'], (id) => id === 'a'),
    { required: 1, done: 1, finished: true }
  );
  assert.ok(
    !count(all, ['x'], (id) => id === 'x').finished,
    'nothing that must be done'
  );
  assert.ok(!count([{ t: 'percent_required', percent: 51 }], ['a']).finished);
  assert.ok(count([{ t: 'percent_required', percent: 50 }], ['a']).finished);
  assert.ok(count([{ t: 'named_items', items: ['x'] }], ['x']).finished);
  assert.ok(
    !count([...all, { t: 'named_items', items: ['x'] }], ['a', 'b']).finished
  );
  assert.ok(
    count([...all, { t: 'named_items', items: ['x'] }], ['a', 'b', 'x'])
      .finished
  );
  assert.ok(!count([{ t: 'none' }], ['a', 'b', 'x']).finished);
  assert.ok(!count([{ t: 'unknown' }], ['a', 'b', 'x']).finished);
  assert.ok(!count([], ['a', 'b', 'x']).finished);

  const outline = { items, rules: { finish: all, names: [] } };
  const due = (needs: FinishRule[], finished: boolean, done: string[]) =>
    certificateDue(needs, finished, outline, doing(done), () => true);
  assert.ok(due([], true, []) && !due([], false, ['a', 'b']));
  assert.ok(due([{ t: 'named_items', items: ['x'] }], false, ['x']));
  assert.ok(!due([{ t: 'unknown' }], true, ['a', 'b', 'x']));
});

/** What stands in the way, as `code item about`. */
const stops = (items: ReleaseItem[], more: Partial<PublishDraft> = {}) =>
  publishProblems({
    rules: { finish: [{ t: 'all_required' }], names: [] },
    items,
    bodies: new Map(
      items.map((one) => [
        one.id,
        {
          blocks: 1,
          films: 0,
          questions: one.kind === 'quiz' ? 1 : 0,
          passMark: 50,
          unmarked: 0,
        },
      ])
    ),
    files: [],
    offers: [],
    certificates: [],
    runStarts: false,
    ...more,
  }).map((one: PublishProblem) =>
    [one.code, one.item, one.offer, one.certificate, one.about]
      .filter(Boolean)
      .join(' ')
  );

test('what stands in the way of publishing', () => {
  assert.deepEqual(stops([item('a')]), []);
  assert.deepEqual(stops([]), ['no-lessons']);
  assert.deepEqual(stops([section('s')]), ['no-lessons']);
  assert.deepEqual(stops([item('a', null, after('gone'))]), [
    'waits-for-missing a gone',
  ]);
  assert.deepEqual(stops([item('a'), item('b', 'a')]), ['bad-parent b']);
  assert.deepEqual(
    stops([
      section('s1'),
      section('s2', 's1'),
      section('s3', 's2'),
      item('a', 's3'),
    ]),
    ['too-deep a']
  );
  const rule = (one: Availability, more = {}) => ({
    availability: [one],
    ...more,
  });
  assert.deepEqual(stops([item('a', null, rule({ t: 'unknown' }))]), [
    'cannot-read a',
  ]);
  assert.deepEqual(stops([item('a', null, {}, 'unknown')]), ['cannot-read a']);
  assert.deepEqual(
    stops([item('a'), item('b', null, rule({ t: 'passed_item', item: 'a' }))]),
    ['nothing-to-pass b a']
  );
  assert.deepEqual(
    stops([
      item('q', null, {}, 'quiz'),
      item('b', null, rule({ t: 'passed_item', item: 'q' })),
    ]),
    []
  );
  const day1: Availability = { t: 'after_days', days: 1, clock: 'run_start' };
  assert.deepEqual(stops([item('a', null, rule(day1))]), ['no-group-date a']);
  assert.deepEqual(
    stops([item('a', null, rule(day1))], { runStarts: true }),
    []
  );
  const bonus = rule({ t: 'after_finish' });
  assert.deepEqual(stops([item('a'), item('b', null, bonus)]), [
    'required-after-finish b',
  ]);
  assert.deepEqual(
    stops([item('a'), item('b', null, { ...bonus, required: false })]),
    []
  );
  // The same by a longer way: b waits for the bonus, or finishing names it.
  const loose = { ...bonus, required: false };
  assert.deepEqual(
    stops([item('a'), item('b', null, after('x')), item('x', null, loose)]),
    ['required-after-finish b']
  );
  assert.deepEqual(
    stops([item('a'), item('x', null, loose)], {
      rules: { finish: [{ t: 'named_items', items: ['x'] }], names: [] },
    }),
    ['required-after-finish x']
  );
  assert.deepEqual(
    stops([item('a', null, { completion: { t: 'watched', percent: 90 } })]),
    ['never-done a']
  );
  assert.deepEqual(
    stops([item('a'), item('q', null, {}, 'quiz')], {
      bodies: new Map([
        [
          'q',
          { blocks: 0, films: 0, questions: 2, passMark: null, unmarked: 1 },
        ],
      ]),
    }),
    ['no-content a', 'no-right-answer q']
  );
  assert.deepEqual(
    stops([item('a')], {
      files: [{ item: 'a', media: 'm1', code: 'file-not-ready' }],
    }),
    ['file-not-ready a m1']
  );
  assert.deepEqual(stops([item('a', null, { required: false })]), [
    'finish-never',
  ]);
  assert.deepEqual(
    stops([section('s'), item('a', 's')], {
      rules: {
        finish: [{ t: 'named_items', items: ['s', 'gone'] }],
        names: [],
      },
      certificates: [
        { id: 'k1', needs: [{ t: 'named_items', items: ['gone'] }] },
      ],
    }),
    [
      'finish-names-missing s',
      'finish-names-missing gone',
      'certificate-names-missing k1 gone',
    ]
  );
});

test('lessons that wait for themselves', () => {
  assert.deepEqual(stops([item('a', null, after('a'))]), [
    'waits-in-a-circle a',
  ]);
  assert.equal(
    stops([item('a', null, after('b')), item('b', null, after('a'))]).length,
    1
  );
  // Through sections: s waits for a, which is in it.
  assert.deepEqual(stops([section('s', null, after('a')), item('a', 's')]), [
    'waits-in-a-circle a',
  ]);
  // One section after another, with a lesson that points back.
  const two = (back: object) => [
    section('s1'),
    item('a', 's1', back),
    section('s2', null, after('s1')),
    item('b', 's2'),
  ];
  assert.deepEqual(stops(two({})), []);
  assert.deepEqual(stops(two(after('b'))), ['waits-in-a-circle a']);
  // What needn't be done in a section isn't waited for, so no circle.
  assert.deepEqual(
    stops([...two({}), item('c', 's1', { ...after('b'), required: false })]),
    []
  );
  // A thousand in a row, each after the last.
  const row = Array.from({ length: 1000 }, (_, i) =>
    item(`i${i}`, null, i ? after(`i${i - 1}`) : {})
  );
  assert.deepEqual(stops(row), []);
});

test('a tier must have what its lessons wait for', () => {
  const items = [
    section('s'),
    item('a', 's'),
    item('v', 's'),
    item('b', null, after('v')),
    item('c', null, after('s')),
  ];
  const tier = (...ids: string[]) => ({
    offers: [{ id: 'basic', opens: opens('only', ...ids) }],
  });
  assert.deepEqual(stops(items, tier('a', 'b')), [
    'waits-outside-tier b basic v',
  ]);
  // Of the section it has a part, and that part is what it waits for.
  assert.deepEqual(stops(items, tier('a', 'c')), []);
  assert.deepEqual(stops(items, tier('c')), ['waits-outside-tier c basic s']);
  assert.deepEqual(stops(items, tier('gone')), ['tier-opens-nothing basic']);
  assert.deepEqual(
    stops(items, { offers: [{ id: 'extra', opens: opens('none') }] }),
    []
  );
  // A free lesson can be done by anyone.
  assert.deepEqual(
    stops(
      [item('v', null, { preview: true }), item('b', null, after('v'))],
      tier('b')
    ),
    []
  );
});

test('watched time counts each part once', () => {
  const bits = bitsOf([
    { from: 0, to: 10 },
    { from: 7, to: 12 },
    { from: 3600, to: 3605 },
  ]);
  assert.equal(bits.length, 91);
  assert.equal(secondsIn(bits), 20);
  assert.equal(secondsIn(bits, 18), 18, 'never more than the film is long');
  assert.equal(secondsIn(joinBits(bits, bitsOf([{ from: 0, to: 20 }]))), 25);
  assert.equal(secondsIn(joinBits(new Uint8Array(0), bits)), 20);
  for (const bad of [
    { from: 5, to: 5 },
    { from: 9, to: 2 },
    { from: Number.NaN, to: 5 },
    { from: 0, to: Number.POSITIVE_INFINITY },
  ])
    assert.equal(bitsOf([bad]).length, 0);
  assert.equal(secondsIn(bitsOf([{ from: -50, to: 5 }])), 5);
  // Longer than any film: cut, so nobody fills a row with it.
  assert.ok(bitsOf([{ from: 0, to: 1e9 }]).length <= 2160);
  assert.equal(percentWatched([]), null);
  assert.equal(percentWatched([{ seconds: null, watched: 5 }]), null);
  assert.equal(
    percentWatched([
      { seconds: 100, watched: 100 },
      { seconds: 300, watched: 80 },
    ]),
    45
  );
});

test('ids and certificate codes', () => {
  const ids = Array.from({ length: 500 }, newId);
  assert.equal(new Set(ids).size, 500);
  for (const id of ids) assert.match(id, /^[0-9a-hjkmnp-tv-z]{20}$/);
  assert.ok(
    isId(ids[0]) && !isId('A1') && !isId('') && !isId('a/b') && !isId(null)
  );
  const code = newCertificateCode();
  assert.match(code, /^(\w{4}-){3}\w{4}$/);
  assert.equal(
    readCertificateCode(` ${code.toUpperCase().replaceAll('-', ' ')} `),
    code
  );
  assert.equal(
    readCertificateCode('oooo-iiii-llll-0000'),
    '0000-1111-1111-0000'
  );
  for (const bad of ['', 'abc', 7, 'uuuu-uuuu-uuuu-uuuu', 'x'.repeat(100)])
    assert.equal(readCertificateCode(bad), null);
  assert.equal(slugFrom('  Aquarelle à Paris: été! '), 'aquarelle-a-paris-ete');
  assert.equal(slugFrom('絵'), 'course');
  assert.ok(slugFrom('x'.repeat(200)).length <= 50);
});

test('emails are hashed for one seller, names sealed for one certificate', async () => {
  const [one, two] = ['1', '2'].map(
    (n) => `made-up-secret-number-${n}-of-32-letters`
  );
  assert.equal(courseKeys({}), null);
  assert.equal(courseKeys({ COURSE_SECRET_1: 'too short' }), null);
  const old = courseKeys({ COURSE_SECRET_1: one })!;
  const now = courseKeys({ COURSE_SECRET_1: one, COURSE_SECRET_2: two })!;
  assert.deepEqual(
    now.map((key) => key.version),
    [2, 1]
  );

  const [hash] = await emailKeys(old, 'seller-1', ' Ana@Example.com');
  assert.match(hash.value, /^[0-9a-f]{64}$/);
  assert.deepEqual(await emailKeys(old, 'seller-1', 'ana@example.com'), [hash]);
  assert.notDeepEqual(await emailKeys(old, 'seller-2', 'ana@example.com'), [
    hash,
  ]);
  // After a new secret, the old hash is still found.
  assert.deepEqual(
    (await emailKeys(now, 'seller-1', 'ana@example.com'))[1],
    hash
  );

  const sealed = await sealName(old, 'certificate-1', 'Zoë Made-Up');
  assert.doesNotMatch(sealed, /Zo/);
  assert.notEqual(sealed, await sealName(old, 'certificate-1', 'Zoë Made-Up'));
  assert.equal(await openName(now, 'certificate-1', sealed), 'Zoë Made-Up');
  assert.equal(await openName(now, 'certificate-2', sealed), null);
  assert.equal(await openName([now[0]], 'certificate-1', sealed), null);
  for (const bad of [null, '', '1.00', sealed.slice(0, -2)])
    assert.equal(await openName(now, 'certificate-1', bad), null);
});
