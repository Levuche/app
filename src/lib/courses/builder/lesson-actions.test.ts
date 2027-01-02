// Writing one lesson, its older versions, and publishing: done, pressed
// twice, too late, bad input, another page. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import {
  type CourseWorld,
  courseWorld,
  NEW_COURSE,
  type Shop,
} from '../../../test/course-world.ts';
import type { Block, Body } from '../words.ts';
import { type Asker, courseActions } from './actions.ts';
import { autosave, type SaveAnswer } from './autosave.ts';
import {
  formOf,
  type Lesson,
  lessonChanges,
  type LessonForm,
  listed,
  mergeLesson,
  putIn,
  startPart,
  takeOut,
} from './lesson.ts';

let world: CourseWorld;
let shop: Shop;
let me: Asker;
let id: string;
let item: string;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
  me = { courses: shop.courses, userId: 'user-1' };
});
after(() => world.close());
beforeEach(async () => {
  id = shop.good(await shop.courses.create(NEW_COURSE, 'user-1')).course.id;
  item = await shop.add(id, { title: 'one' });
});

const body = (words: string, more: Partial<Body> = {}): Body => ({
  blocks: [{ id: 'b1', type: 'text', text: words } satisfies Block],
  questions: [],
  ...more,
});
const now = async () =>
  shop.good(await courseActions.readLesson(me, id, item, null)) as {
    lesson: { title: string; body: Body };
    rev: number;
  };
const write = async (words: string, more: Partial<Body> = {}) =>
  shop.good(
    await courseActions.writeLesson(
      me,
      id,
      item,
      { body: body(words, more) },
      (await now()).rev
    )
  );
const ask = async (more: object = {}) => {
  const { check } = shop.good(await courseActions.checkCourse(me, id)) as {
    check: { draftRev: number; live: { number: number } | null };
  };
  return {
    draftRev: check.draftRev,
    seen: check.live?.number ?? 0,
    note: '',
    notify: false,
    oldBuyers: null,
    ...more,
  };
};
const publish = async (more: object = {}) =>
  courseActions.publishCourse(me, id, await ask(more));
const why = (answer: { ok: boolean; reason?: string }) =>
  answer.ok ? 'ok' : answer.reason;

test('a lesson is saved; the same press again gets what is there now', async () => {
  const first = await courseActions.writeLesson(
    me,
    id,
    item,
    { title: 'First', body: body('Mine.') },
    0
  );
  assert.deepEqual(first, { ok: true, rev: 1 });
  const second = await courseActions.writeLesson(
    me,
    id,
    item,
    { body: body('Again.') },
    0
  );
  assert.ok(!second.ok && 'lesson' in second);
  assert.equal(second.reason, 'changed');
  assert.equal(second.lesson.title, 'First');
  assert.equal(second.rev, 1);
  // Nothing to say costs no change.
  assert.deepEqual(await courseActions.writeLesson(me, id, item, {}, 1), {
    ok: true,
    rev: 1,
  });
  const same = await courseActions.readLesson(me, id, item, 1);
  assert.deepEqual(same, { ok: true, lesson: null, rev: 1 });
});

test('what this app can’t read is never saved over', async () => {
  await world.env.DB.prepare(
    `UPDATE course_items SET body_json = '{"v":1,"blocks":[{"id":"x","type":"hologram"}]}' WHERE id = ?1`
  )
    .bind(item)
    .run();
  for (const answer of [
    await courseActions.readLesson(me, id, item, null),
    await courseActions.writeLesson(me, id, item, { body: body('x') }, 0),
  ])
    assert.equal(why(answer), 'gone');
});

test('an older version goes back into the draft, beside the notes of now', async () => {
  await write('First words.');
  shop.good(await publish());
  await write('Second words.', { notes: 'Ask Ana' });
  shop.good(await publish());
  const { versions } = shop.good(
    await courseActions.lessonVersions(me, id, item)
  ) as { versions: { id: string; number: number; live: boolean }[] };
  assert.deepEqual(
    versions.map((one) => [one.number, one.live]),
    [
      [2, true],
      [1, false],
    ]
  );
  const read = await courseActions.readVersion(me, id, item, versions[1].id);
  assert.ok(read.ok && read.body.blocks[0].type === 'text');
  const { rev } = await now();
  const back = await courseActions.putBackVersion(
    me,
    id,
    item,
    versions[1].id,
    rev
  );
  assert.equal(why(back), 'ok');
  assert.deepEqual((await now()).lesson.body, {
    ...body('First words.'),
    notes: 'Ask Ana',
  });
  // Learners still have the second, until it's published as the third.
  assert.equal((await shop.courses.versions(item))[0].number, 2);
  assert.equal(
    why(await courseActions.putBackVersion(me, id, item, versions[1].id, rev)),
    'changed'
  );
  assert.equal(
    why(await courseActions.putBackVersion(me, id, item, 'nope', rev + 1)),
    'gone'
  );
});

test('publishing: once, and the second press is told it’s all live', async () => {
  const input = await ask({ note: 'A first lesson', notify: true });
  const first = await courseActions.publishCourse(me, id, input);
  assert.ok(first.ok && first.number === 1);
  const second = await courseActions.publishCourse(me, id, {
    ...input,
    seen: 1,
  });
  assert.ok(!second.ok && 'check' in second);
  assert.equal(second.reason, 'nothing-new');
  assert.deepEqual(second.check?.changes, []);
  const [release] = await shop.courses.releases(id);
  assert.equal(release.changeNote, 'A first lesson');
});

test('someone else published first, or only changed something', async () => {
  const looked = await ask();
  await write('By a teammate.');
  const late = await courseActions.publishCourse(me, id, looked);
  assert.equal(why(late), 'changed');
  shop.good(await publish());
  const first = await courseActions.publishCourse(me, id, looked);
  assert.ok(!first.ok && 'check' in first);
  assert.equal(first.reason, 'published-first');
  assert.equal(first.check?.live?.number, 1);
  assert.equal((await shop.courses.releases(id)).length, 1);
});

test('two presses at the same moment make one release', async () => {
  const input = await ask();
  const both = await Promise.all([
    courseActions.publishCourse(me, id, input),
    courseActions.publishCourse({ ...me, userId: 'user-2' }, id, input),
  ]);
  assert.deepEqual(both.filter((one) => one.ok).length, 1);
  assert.equal((await shop.courses.releases(id)).length, 1);
});

test('what stands in the way is named, and nothing goes out', async () => {
  const empty = await shop.add(id, { title: 'empty', body: body('x') });
  shop.good(
    await shop.courses.saveItem(
      empty,
      { body: { blocks: [], questions: [] } },
      0
    )
  );
  const answer = await publish();
  assert.ok(!answer.ok && 'check' in answer);
  assert.equal(answer.reason, 'not-ready');
  assert.deepEqual(answer.check?.stops, [{ code: 'no-content', item: empty }]);
  assert.equal((await shop.courses.releases(id)).length, 0);
});

test('people who would lose a lesson: keep or take has to be said', async () => {
  const part = await shop.add(id, { title: 'Part 1', kind: 'section' });
  const moved = await shop.add(id, { title: 'two', parent: part });
  await shop.add(id, { title: 'three', parent: part });
  const offer = await shop.offer(id, 'Part', {
    t: 'only',
    items: [part],
    schedule: 'follow',
  });
  shop.good(await publish());
  shop.good(await shop.sales.setOfferState(offer, 'on_sale'));
  shop.good(
    await shop.courses.moveItem(moved, { parent: null }, await shop.rev(id))
  );
  assert.equal(why(await publish()), 'tier-loses');
  assert.equal(why(await publish({ oldBuyers: 'keep' })), 'ok');
  assert.equal((await shop.sales.offer(offer))!.oldBuyers.length, 1);
});

test('nonsense is refused, and another page finds nothing', async () => {
  const bad = undefined as never;
  const input = await ask();
  for (const [i, answer] of (
    await Promise.all([
      courseActions.readLesson(me, bad, item, null),
      courseActions.writeLesson(me, id, item, { kind: 'quiz' } as never, 0),
      courseActions.writeLesson(me, id, item, { body: 4 as never }, 0),
      courseActions.writeLesson(me, id, item, { title: '' }, 0),
      courseActions.writeLesson(me, id, item, { body: body('x') }, -1),
      courseActions.lessonVersions(me, id, bad),
      courseActions.readVersion(me, id, item, bad),
      courseActions.putBackVersion(me, id, item, 'x', bad),
      courseActions.checkCourse(me, bad),
      courseActions.publishCourse(me, id, bad),
      courseActions.publishCourse(me, id, { ...input, notify: 1 as never }),
      courseActions.publishCourse(me, id, {
        ...input,
        oldBuyers: 'burn' as never,
      }),
      courseActions.publishCourse(me, id, { ...input, note: 'x'.repeat(501) }),
    ])
  ).entries())
    assert.equal(why(answer), 'bad-value', `${i}`);
  const other: Asker = {
    courses: (await world.shop()).courses,
    userId: 'user-9',
  };
  const second = shop.good(await shop.courses.create(NEW_COURSE, 'user-1'))
    .course.id;
  for (const [who, course] of [
    [other, id],
    // The lesson of one course under another's address.
    [me, second],
  ] as const)
    for (const answer of [
      await courseActions.readLesson(who, course, item, null),
      await courseActions.writeLesson(who, course, item, { title: 'x' }, 0),
      await courseActions.lessonVersions(who, course, item),
      await courseActions.readVersion(who, course, item, 'x'),
      await courseActions.putBackVersion(who, course, item, 'x', 0),
    ])
      assert.equal(why(answer), 'gone');
  assert.equal(why(await courseActions.checkCourse(other, id)), 'gone');
  assert.equal(
    why(await courseActions.publishCourse(other, id, input)),
    'gone'
  );
});

test('a file that arrives later goes into the part it was chosen for', async () => {
  const file = async (name: string) =>
    (await shop.media.add({
      kind: 'pdf',
      fileName: name,
      store: 'r2',
      storeKey: `made-up-${name}`,
      by: 'user-1',
    }))!;
  const [one, two] = [await file('one.pdf'), await file('two.pdf')];
  const fill = (media: string, block: string) =>
    courseActions.fillLesson(me, id, item, [{ kind: 'pdf', media, block }]);
  shop.good(await fill(one, 'p1'));
  shop.good(await fill(two, 'p1'));
  // A part of another kind keeps what it is.
  shop.good(await fill(one, 'b1'));
  const { blocks } = (await now()).lesson.body;
  assert.deepEqual(
    blocks.map((part) => ('media' in part ? part.media : part.id)),
    ['b1', two, one]
  );
  assert.equal(blocks[1].id, 'p1');
  assert.equal(why(await fill(one, 'No id!')), 'bad-value');
});

/** One person's open editor, saving as the screen does. */
async function opened() {
  const first = (await now()) as never as { lesson: Lesson; rev: number };
  return autosave<LessonForm>({
    base: { value: formOf(first.lesson, 'lesson'), rev: first.rev },
    merge: mergeLesson,
    onView: () => {},
    save: async (value, base): Promise<SaveAnswer<LessonForm>> => {
      const answer = await courseActions.writeLesson(
        me,
        id,
        item,
        lessonChanges(value, base.value, 'lesson'),
        base.rev
      );
      if (answer.ok) return { ok: true, base: { value, rev: answer.rev } };
      assert.ok('lesson' in answer, JSON.stringify(answer));
      return {
        ok: false,
        reason: 'changed',
        base: { value: formOf(answer.lesson, 'lesson'), rev: answer.rev },
      };
    },
  });
}
const wrote = (form: LessonForm, part: string, words: string) =>
  ({
    ...form,
    [`part.${part}`]: { id: part, type: 'text', text: words },
  }) as LessonForm;

test('two people in one lesson: both stay, and only the same part is asked', async () => {
  const [ana, ben] = [await opened(), await opened()];
  ana.change(
    putIn(
      ana.view().value,
      'parts',
      { ...startPart('text', 'a1'), text: 'From Ana' } as Block,
      'b1'
    )
  );
  await ana.flush();
  ben.change(wrote(ben.view().value, 'b1', 'From Ben'));
  await ben.flush();
  assert.equal(ben.view().state, 'saved');
  const words = async () =>
    (await now()).lesson.body.blocks.map((one) => 'text' in one && one.text);
  assert.deepEqual(await words(), ['From Ben', 'From Ana']);
  // Ana writes in the part Ben just changed.
  ana.change(wrote(ana.view().value, 'b1', 'From Ana too'));
  await ana.flush();
  assert.equal(ana.view().state, 'clash');
  assert.deepEqual(ana.view().clash?.names, ['part.b1']);
  assert.deepEqual(await words(), ['From Ben', 'From Ana']);
  await ana.choose('mine');
  assert.deepEqual(await words(), ['From Ana too', 'From Ana']);
  // Taken out by one, written in by the other, who takes it back.
  await ben.flush();
  const fresh = await opened();
  const late = await opened();
  fresh.change(wrote(fresh.view().value, 'a1', 'New words'));
  await fresh.flush();
  late.change(takeOut(late.view().value, 'parts', 'a1'));
  await late.flush();
  assert.equal(late.view().state, 'clash');
  await late.choose('theirs');
  assert.deepEqual(
    listed(late.view().value, 'parts').map((one) => one.id),
    ['b1', 'a1']
  );
  assert.deepEqual(await words(), ['From Ana too', 'New words']);
});
