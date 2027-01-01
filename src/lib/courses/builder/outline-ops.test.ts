// Every change to an outline has its step back, against the real stores. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  NEW_COURSE,
  type Shop,
} from '../../../test/course-world.ts';
import { type Asker, courseActions } from './actions.ts';
import { NEW_RULES, type OutlineOps, outlineOps } from './outline-ops.ts';
import type { OutlineAnswer } from './outline-queue.ts';

let world: CourseWorld;
let shop: Shop;
let me: Asker;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
  me = { courses: shop.courses, userId: 'user-1' };
});
after(() => world.close());

let id: string;
let ops: OutlineOps;
let told: { words: string; bad: boolean; putBack?: () => void }[];
let next: string | null;

const asAnswer = async (answer: Promise<unknown>) =>
  (await answer) as OutlineAnswer;
const act = courseActions;

beforeEach(async () => {
  id = shop.good(await shop.courses.create(NEW_COURSE, 'user-1')).course.id;
  await shop.add(id, { title: 'A', kind: 'section' });
  await shop.add(id, { title: 'b' });
  await shop.add(id, { title: 'c' });
  const read = await act.readOutline(me, id, null);
  assert.ok(read.ok && read.draft);
  told = [];
  next = null;
  ops = outlineOps({
    draft: read.draft,
    server: {
      add: (trees, to, rev) => asAnswer(act.addLessons(me, id, trees, to, rev)),
      copy: (one, title, rev) =>
        asAnswer(act.copyLesson(me, id, one, title, rev)),
      edit: (one, changes, rev) =>
        asAnswer(act.saveLesson(me, id, one, changes, rev)),
      move: (one, to, rev) => asAnswer(act.moveLesson(me, id, one, to, rev)),
      remove: (one, rev) => asAnswer(act.removeLesson(me, id, one, rev)),
      putBack: (one, to, rev) =>
        asAnswer(act.putBackLesson(me, id, one, to, rev)),
      rules: (rules, rev) => asAnswer(act.saveLessonRules(me, id, rules, rev)),
    },
    onView: () => {},
    onUndos: (last) => (next = last),
    tell: (words, how) =>
      told.push({ words, bad: how?.bad ?? false, putBack: how?.putBack }),
  });
});

const drawn = (
  items: readonly { id: string; parent: string | null; title: string }[]
) =>
  items.map(
    (one) =>
      `${items.find((up) => up.id === one.parent)?.title ?? ''}/${one.title}`
  );
/** The screen and the database say the same, and it is this. */
async function are(...wanted: string[]) {
  await ops.flush();
  assert.deepEqual(drawn(ops.items()), wanted);
  assert.deepEqual(drawn(await shop.courses.outline(id)), wanted);
  assert.equal(ops.rev(), await shop.rev(id));
}
const idOf = (title: string) =>
  ops.items().find((one) => one.title === title)!.id;

test('a move, a name and rules, each taken back in turn', async () => {
  const [A, b] = [idOf('A'), idOf('b')];
  assert.ok(ops.move(b, { parent: A, after: null }));
  assert.ok(ops.edit(b, { title: 'B2' }));
  assert.ok(ops.edit(b, { rules: { ...NEW_RULES, preview: true } }));
  assert.ok(!ops.edit(b, { title: 'B2' }), 'nothing new is nothing to save');
  await are('/A', 'A/B2', '/c');
  assert.equal(next, 'B2');
  assert.ok(ops.undo());
  assert.ok(ops.undo());
  assert.ok(ops.undo());
  await are('/A', '/b', '/c');
  assert.equal(ops.items()[1].rules.preview, false);
  assert.equal(next, null);
  assert.equal(ops.undo(), false);
  assert.deepEqual(told, []);
});

test('deleted and put back where it was, with all in it', async () => {
  const [A, b, c] = [idOf('A'), idOf('b'), idOf('c')];
  ops.move(b, { parent: A, after: null });
  ops.move(c, { parent: null, after: null });
  assert.ok(ops.remove(A));
  await are('/c');
  assert.equal(told[0].words, 'Deleted “A”');
  told[0].putBack!();
  // The same press again, and Undo, find nothing left to do for it.
  told[0].putBack!();
  await are('/c', '/A', 'A/b');
  assert.equal(next, 'c');
});

test('a whole tree is one step, forward and back, before the server knows it', async () => {
  let ids: string[] = [];
  const names = ops.add(
    [
      {
        kind: 'section',
        title: 'N',
        inside: [
          { kind: 'lesson', title: 'n1' },
          { kind: 'quiz', title: 'n2' },
        ],
      },
      { kind: 'lesson', title: 'm' },
    ],
    { parent: null, after: idOf('b') },
    (made) => (ids = made)
  )!;
  // Named and moved while it is still on its way.
  ops.edit(names[1], { title: 'first' });
  ops.move(names[3], { parent: names[0], after: names[2] });
  await are('/A', '/b', '/N', 'N/first', 'N/n2', 'N/m', '/c');
  assert.deepEqual(ids, [idOf('N'), idOf('first'), idOf('n2'), idOf('m')]);
  ops.undo();
  ops.undo();
  await are('/A', '/b', '/N', 'N/n1', 'N/n2', '/m', '/c');
  ops.undo();
  await are('/A', '/b', '/c');
});

test('a copy, and rules for many, can be taken back', async () => {
  let copy = '';
  ops.copy(idOf('b'), (made) => (copy = made));
  await are('/A', '/b', '/b (copy)', '/c');
  assert.equal(copy, idOf('b (copy)'));
  const later = (days: number) => ({
    ...NEW_RULES,
    availability: [
      { t: 'after_days' as const, days, clock: 'bought' as const },
    ],
  });
  ops.saveRules({ [idOf('b')]: later(1), [idOf('c')]: later(2) });
  await ops.flush();
  assert.deepEqual(
    (await shop.courses.outline(id)).map(
      (one) => one.rules.availability.length
    ),
    [0, 1, 0, 1]
  );
  ops.undo();
  ops.undo();
  await are('/A', '/b', '/c');
  assert.ok(ops.items().every((one) => one.rules.availability.length === 0));
});

test('with a teammate at work, both changes stay and Undo still fits', async () => {
  const [A, b] = [idOf('A'), idOf('b')];
  shop.good(
    await shop.courses.addItem(
      id,
      { kind: 'lesson', title: 'theirs' },
      await shop.rev(id)
    )
  );
  ops.move(b, { parent: A, after: null });
  await are('/A', 'A/b', '/c', '/theirs');
  assert.deepEqual(told, [
    {
      words: 'Someone else changed the outline too. Now it shows both changes.',
      bad: false,
      putBack: undefined,
    },
  ]);
  ops.undo();
  await are('/A', '/b', '/c', '/theirs');

  // They deleted the section meanwhile: the change has no place, and is said.
  shop.good(await shop.courses.removeItem(A, await shop.rev(id)));
  ops.move(b, { parent: A, after: null });
  await are('/b', '/c', '/theirs');
  assert.equal(told.at(-1)!.bad, true);
  assert.equal(next, null);
});
