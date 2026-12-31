// What the outline's screen does in one step: a folder of files, a pasted
// list, a copy, a schedule for all. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  NEW_COURSE,
  type Shop,
} from '../../test/course-world.ts';
import { ITEMS_MAX, type NewTree } from './content-store.ts';
import type { ItemRules } from './words.ts';

let world: CourseWorld;
let shop: Shop;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world.close());

const empty = async () =>
  shop.good(await shop.courses.create(NEW_COURSE, 'user-1')).course.id;
const drawn = async (courseId: string) => {
  const items = await shop.courses.outline(courseId);
  const level = (id: string | null): number =>
    id === null ? 0 : 1 + level(items.find((one) => one.id === id)!.parent);
  return items.map((one) => `${'-'.repeat(level(one.parent))}${one.title}`);
};
const lesson = (title: string): NewTree => ({ kind: 'lesson', title });
const RULES: ItemRules = { required: true, preview: false, availability: [] };

test('a whole tree goes in at once, in order, where it was put', async () => {
  const id = await empty();
  const first = shop.good(
    await shop.courses.addItems(
      id,
      [
        { kind: 'section', title: 'A', inside: [lesson('a1'), lesson('a2')] },
        lesson('B'),
      ],
      {},
      0
    )
  );
  assert.equal(first.ids.length, 4);
  assert.deepEqual(await drawn(id), ['A', '-a1', '-a2', 'B']);
  // Between two that stand side by side, more than one at a time.
  shop.good(
    await shop.courses.addItems(
      id,
      [lesson('x'), lesson('y'), lesson('z')],
      { parent: first.ids[0], after: first.ids[1] },
      1
    )
  );
  shop.good(
    await shop.courses.addItems(
      id,
      [lesson('0'), lesson('1')],
      { after: null },
      2
    )
  );
  assert.deepEqual(await drawn(id), [
    '0',
    '1',
    'A',
    '-a1',
    '-x',
    '-y',
    '-z',
    '-a2',
    'B',
  ]);
});

test('all or none: one bad title, an old number, too deep, too many', async () => {
  const id = await empty();
  const bad = await shop.courses.addItems(
    id,
    [lesson('good'), { kind: 'section', title: 'S', inside: [lesson(' ')] }],
    {},
    0
  );
  assert.ok(!bad.ok);
  assert.deepEqual(bad.problems, [{ at: '1.inside.0.title', what: 'missing' }]);
  const old = await shop.courses.addItems(id, [lesson('a')], {}, 7);
  assert.equal(!old.ok && old.reason, 'changed');
  const deep = await shop.courses.addItems(
    id,
    [
      {
        kind: 'section',
        title: '1',
        inside: [
          {
            kind: 'section',
            title: '2',
            inside: [{ kind: 'section', title: '3', inside: [lesson('4')] }],
          },
        ],
      },
    ],
    {},
    0
  );
  assert.equal(!deep.ok && deep.reason, 'too-deep');
  const many = await shop.courses.addItems(
    id,
    Array.from({ length: ITEMS_MAX + 1 }, (_, i) => lesson(`${i}`)),
    {},
    0
  );
  assert.equal(!many.ok && many.reason, 'too-many');
  const inLesson = await shop.courses.addItems(
    id,
    [{ kind: 'lesson', title: 'L', inside: [lesson('a')] }],
    {},
    0
  );
  assert.equal(!inLesson.ok && inLesson.reason, 'bad-value');
  const none = await shop.courses.addItems(id, [], {}, 0);
  assert.equal(none.ok, false);
  assert.deepEqual(await drawn(id), []);
  assert.equal(await shop.rev(id), 0);
});

test('another page can add, copy and change nothing here', async () => {
  const id = await empty();
  const one = await shop.add(id, { title: 'mine' });
  const other = await world.shop();
  const rev = await shop.rev(id);
  for (const answer of [
    await other.courses.addItems(id, [lesson('x')], {}, rev),
    await other.courses.copyItem(one, rev),
    await other.courses.saveRules(id, { [one]: RULES }, rev),
  ])
    assert.equal(!answer.ok && answer.reason, 'gone');
  assert.deepEqual(await other.courses.counts(), {});
});

test('six hundred lessons go in with one step', async () => {
  const id = await empty();
  const weeks: NewTree[] = Array.from({ length: 52 }, (_, week) => ({
    kind: 'section',
    title: `Week ${week + 1}`,
    inside: Array.from({ length: 12 }, (_, n) => lesson(`${week}.${n}`)),
  }));
  shop.good(await shop.courses.addItems(id, weeks, {}, 0));
  assert.equal((await shop.courses.outline(id)).length, 52 * 13);
  assert.deepEqual((await shop.courses.counts())[id], {
    steps: 624,
    changed: false,
  });
});

test('a copied section has its own lessons, texts and rules', async () => {
  const id = await empty();
  const section = await shop.add(id, { title: 'Week 1', kind: 'section' });
  const first = await shop.add(id, { title: 'one', parent: section });
  const second = await shop.add(id, {
    title: 'two',
    parent: section,
    rules: { availability: [{ t: 'after_item', item: first }] },
  });
  await shop.add(id, { title: 'last' });
  const copy = shop.good(
    await shop.courses.copyItem(section, await shop.rev(id), 'Week 1 again')
  ).id;
  assert.deepEqual(await drawn(id), [
    'Week 1',
    '-one',
    '-two',
    'Week 1 again',
    '-one',
    '-two',
    'last',
  ]);
  const items = await shop.courses.outline(id);
  const [one, two] = items.filter((item) => item.parent === copy);
  assert.deepEqual(two.rules.availability, [{ t: 'after_item', item: one.id }]);
  assert.notEqual(one.id, first);
  assert.notEqual(two.id, second);
  assert.deepEqual(
    (await shop.courses.item(one.id))!.body,
    (await shop.courses.item(first))!.body
  );
});

test('a copy shows its files too, so they are not cleared away', async () => {
  const id = await empty();
  const media = (await shop.media.add({
    kind: 'pdf',
    store: 'r2',
    storeKey: 'made-up-key',
    fileName: 'made-up.pdf',
    by: 'user-1',
  }))!;
  const one = await shop.add(id, {
    title: 'with a file',
    body: {
      blocks: [{ id: 'b1', type: 'pdf', media }],
      questions: [],
    },
  });
  const copy = shop.good(
    await shop.courses.copyItem(one, await shop.rev(id))
  ).id;
  assert.deepEqual(
    (await shop.media.uses(media)).map((use) => use.usedId).sort(),
    [one, copy].sort()
  );
});

test('rules of many are saved whole, and one bad rule saves none', async () => {
  const id = await empty();
  const a = await shop.add(id, { title: 'a' });
  const b = await shop.add(id, { title: 'b' });
  const daily = (days: number): ItemRules => ({
    ...RULES,
    availability: [{ t: 'after_days', days, clock: 'first_opened' }],
  });
  const rev = await shop.rev(id);
  shop.good(
    await shop.courses.saveRules(id, { [a]: daily(0), [b]: daily(1) }, rev)
  );
  const saved = await shop.courses.outline(id);
  assert.deepEqual(
    saved.map((one) => [one.rules.availability, one.rev]),
    [
      [[{ t: 'after_days', days: 0, clock: 'first_opened' }], 1],
      [[{ t: 'after_days', days: 1, clock: 'first_opened' }], 1],
    ]
  );
  const wrong = await shop.courses.saveRules(
    id,
    { [a]: daily(5), [b]: daily(-1) },
    rev + 1
  );
  assert.deepEqual(!wrong.ok && wrong.problems, [
    { at: `${b}.availability.0.days`, what: 'bad-value' },
  ]);
  const twice = await shop.courses.saveRules(id, { [a]: daily(5) }, rev);
  assert.equal(!twice.ok && twice.reason, 'changed');
  assert.deepEqual(await shop.courses.outline(id), saved);
});

test('the list knows of changes learners don’t see yet', async () => {
  const { id } = await shop.course(['one', 'two']);
  assert.deepEqual((await shop.courses.counts())[id], {
    steps: 2,
    changed: false,
  });
  await shop.add(id, { title: 'three' });
  assert.deepEqual((await shop.courses.counts())[id], {
    steps: 3,
    changed: true,
  });
});
