// The course screens' actions: done, refused for a role, for bad input, with
// the database down, and pressed twice. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import type { D1Database } from '@cloudflare/workers-types';
import {
  type CourseWorld,
  courseWorld,
  NEW_COURSE,
  type Shop,
} from '../../../test/course-world.ts';
import { allowed, ROLE_GRANTS, WHO_CAN } from '../../permissions.ts';
import { guardWith } from '../../site-action.ts';
import { courseStore } from '../content-store.ts';
import type { ItemRules } from '../words.ts';
import {
  answered,
  type Asker,
  COURSE_ACTIONS,
  courseActions,
  type Details,
  detailsOf,
  no,
} from './actions.ts';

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
let section: string;
let lesson: string;
let rev: number;
beforeEach(async () => {
  id = shop.good(await shop.courses.create(NEW_COURSE, 'user-1')).course.id;
  section = await shop.add(id, { title: 'Week 1', kind: 'section' });
  lesson = await shop.add(id, { title: 'one' });
  rev = await shop.rev(id);
});

const FREE: ItemRules = { required: true, preview: true, availability: [] };
/** Every action that changes something, with input that works. */
const WORKS: [
  Exclude<
    keyof typeof COURSE_ACTIONS,
    'readOutline' | 'removedLessons' | 'putBackLesson' | 'fillLesson'
  >,
  () => Promise<{ ok: boolean; reason?: string }>,
][] = [
  ['createCourse', () => courseActions.createCourse(me, NEW_COURSE)],
  [
    'saveCourse',
    () =>
      courseActions.saveCourse(
        me,
        id,
        { title: 'Another' },
        { title: NEW_COURSE.title }
      ),
  ],
  [
    'addLessons',
    () =>
      courseActions.addLessons(
        me,
        id,
        [{ kind: 'lesson', title: 'two' }],
        { parent: section, after: null },
        rev
      ),
  ],
  [
    'copyLesson',
    () => courseActions.copyLesson(me, id, lesson, 'one (copy)', rev),
  ],
  [
    'saveLesson',
    () =>
      courseActions.saveLesson(
        me,
        id,
        lesson,
        { title: 'first', rules: FREE },
        0
      ),
  ],
  [
    'moveLesson',
    () =>
      courseActions.moveLesson(
        me,
        id,
        lesson,
        { parent: section, after: null },
        rev
      ),
  ],
  ['removeLesson', () => courseActions.removeLesson(me, id, lesson, rev)],
  [
    'saveLessonRules',
    () => courseActions.saveLessonRules(me, id, { [lesson]: FREE }, rev),
  ],
  ['removeCourse', () => courseActions.removeCourse(me, id, async () => false)],
];

for (const [name, run] of WORKS)
  test(`${name}: works, and the same press again changes nothing more`, async () => {
    const first = await run();
    assert.equal(first.ok, true, JSON.stringify(first));
    if (name === 'createCourse') return;
    const outline = await shop.courses.outline(id);
    const second = await run();
    assert.equal(second.ok, false);
    assert.ok(['changed', 'gone'].includes(second.reason!), second.reason);
    assert.deepEqual(await shop.courses.outline(id), outline);
  });

test('a change that came too late says so, with what is there now', async () => {
  await shop.add(id, { title: 'by a teammate' });
  const answer = await courseActions.moveLesson(
    me,
    id,
    lesson,
    { parent: section, after: null },
    rev
  );
  assert.ok(!answer.ok && answer.reason === 'changed' && 'draft' in answer);
  assert.equal(answer.draft.rev, rev + 1);
  assert.deepEqual(
    answer.draft.items.map((one) => one.title),
    ['Week 1', 'one', 'by a teammate']
  );

  const details = await courseActions.saveCourse(
    me,
    id,
    { facts: { hours: '3 hours' } },
    { facts: { hours: '2 hours' } }
  );
  assert.ok(!details.ok && 'details' in details);
  assert.deepEqual((details.details as Details).facts, {});
});

test('details are answered as they were kept, and only details are taken', async () => {
  const answer = await courseActions.saveCourse(
    me,
    id,
    { title: '  Bread  ', facts: { outcomes: ['Bake'] } },
    { title: NEW_COURSE.title, facts: {} }
  );
  assert.ok(answer.ok);
  assert.equal(answer.details.title, 'Bread');
  assert.deepEqual(answer.details.facts, { outcomes: ['Bake'] });
  assert.deepEqual(answer.details, detailsOf((await shop.courses.course(id))!));
  for (const field of ['state', 'sellerId', 'slug', 'id']) {
    const refused = await courseActions.saveCourse(
      me,
      id,
      { [field]: 'published' },
      {}
    );
    assert.equal(!refused.ok && refused.reason, 'bad-value', field);
  }
});

test('put back where it was, or at the end when that place is gone', async () => {
  const last = await shop.add(id, { title: 'last' });
  assert.ok((await courseActions.removeLesson(me, id, lesson, rev + 1)).ok);
  const gone = await courseActions.removedLessons(me, id);
  assert.ok(gone.ok);
  assert.deepEqual(
    gone.items.map((one) => [one.id, one.title, one.inside]),
    [[lesson, 'one', 0]]
  );
  const back = await courseActions.putBackLesson(
    me,
    id,
    lesson,
    { parent: null, after: section },
    rev + 2
  );
  assert.ok(back.ok && back.draft);
  assert.deepEqual(
    back.draft.items.map((one) => one.id),
    [section, lesson, last]
  );
  const twice = await courseActions.putBackLesson(
    me,
    id,
    lesson,
    null,
    back.draft.rev
  );
  assert.equal(!twice.ok && twice.reason, 'gone');

  assert.ok(
    (await courseActions.removeLesson(me, id, lesson, back.draft.rev)).ok
  );
  const nowhere = await courseActions.putBackLesson(
    me,
    id,
    lesson,
    { parent: 'gone', after: null },
    back.draft.rev + 1
  );
  assert.ok(nowhere.ok);
  assert.equal(nowhere.draft.items.at(-1)!.id, lesson);
});

test('a section comes back once, with all in it', async () => {
  await shop.add(id, { title: 'inside', parent: section });
  assert.ok((await courseActions.removeLesson(me, id, section, rev + 1)).ok);
  const gone = await courseActions.removedLessons(me, id);
  assert.deepEqual(
    gone.ok && gone.items.map((one) => [one.title, one.inside]),
    [['Week 1', 1]]
  );
});

test('the outline is read again only when it changed', async () => {
  const same = await courseActions.readOutline(me, id, rev);
  assert.deepEqual(same, { ok: true, draft: null });
  const newer = await courseActions.readOutline(me, id, rev - 1);
  assert.ok(newer.ok && newer.draft);
  assert.equal(newer.draft.rev, rev);
  assert.equal(newer.draft.items.length, 2);
  // No text of a lesson travels with the list.
  assert.ok(!('body' in newer.draft.items[1]));
});

test('a course people have, or can buy, isn’t deleted', async () => {
  const has = await courseActions.removeCourse(me, id, async () => true);
  assert.equal(!has.ok && has.reason, 'has-people');
  assert.ok(await shop.courses.course(id));
});

test('files that arrived go into their lesson, once, whoever writes in it', async () => {
  const file = async (kind: 'video' | 'pdf' | 'picture') =>
    (await shop.media.add({
      kind,
      store: 'r2',
      storeKey: `made-up-${crypto.randomUUID()}`,
      fileName: `made-up.${kind}`,
      by: 'user-1',
    }))!;
  const [pdf, video, picture] = [
    await file('pdf'),
    await file('video'),
    await file('picture'),
  ];
  const answers = await Promise.all([
    courseActions.fillLesson(me, id, lesson, [{ kind: 'pdf', media: pdf }]),
    courseActions.fillLesson(me, id, lesson, [{ kind: 'video', media: video }]),
    courseActions.fillLesson(me, id, lesson, [
      { kind: 'picture', media: picture },
    ]),
  ]);
  assert.deepEqual(
    answers.map((one) => one.ok),
    [true, true, true]
  );
  const blocks = async () =>
    (await shop.courses.item(lesson))!.body.blocks.map((one) =>
      'media' in one ? one.media : one.type
    );
  const now = await blocks();
  assert.equal(now[0], video);
  assert.equal(now[1], 'text');
  assert.deepEqual(now.slice(2).sort(), [pdf, picture].sort());
  // Again: it's there already.
  assert.ok(
    (
      await courseActions.fillLesson(me, id, lesson, [
        { kind: 'pdf', media: pdf },
      ])
    ).ok
  );
  assert.deepEqual(await blocks(), now);
  for (const [files, reason] of [
    [[], 'bad-value'],
    [[{ kind: 'exe', media: pdf }], 'bad-value'],
    [[{ kind: 'pdf', media: 'nobody-s' }], 'bad-value'],
  ] as const) {
    const answer = await courseActions.fillLesson(
      me,
      id,
      lesson,
      files as never
    );
    assert.equal(!answer.ok && answer.reason, reason);
  }
  const elsewhere = await courseActions.fillLesson(me, 'other', lesson, [
    { kind: 'pdf', media: pdf },
  ]);
  assert.equal(!elsewhere.ok && elsewhere.reason, 'gone');
});

test('nonsense is a refusal, never an error', async () => {
  const bad = undefined as never;
  const all = [
    courseActions.createCourse(me, bad),
    courseActions.createCourse(me, { ...NEW_COURSE, title: '' }),
    courseActions.createCourse(me, { ...NEW_COURSE, subject: 'magic' }),
    courseActions.createCourse(me, { ...NEW_COURSE, timezone: 'Nowhere' }),
    courseActions.saveCourse(me, id, bad, {}),
    courseActions.saveCourse(me, bad, {}, {}),
    courseActions.addLessons(me, id, bad, { parent: null, after: null }, rev),
    courseActions.addLessons(
      me,
      id,
      [{ kind: 'lesson', title: 4 as never }],
      { parent: null, after: null },
      rev
    ),
    courseActions.addLessons(
      me,
      id,
      [{ kind: 'exam' as never, title: 'x' }],
      { parent: null, after: null },
      rev
    ),
    courseActions.addLessons(
      me,
      id,
      [],
      { parent: 4 as never, after: null },
      0
    ),
    courseActions.copyLesson(me, id, lesson, bad, rev),
    courseActions.saveLesson(me, id, lesson, { title: '' }, 0),
    courseActions.saveLesson(me, id, lesson, { kind: 'quiz' } as never, 0),
    courseActions.moveLesson(me, id, lesson, bad, rev),
    courseActions.removeLesson(me, id, lesson, -1),
    courseActions.removeLesson(me, id, { a: 1 } as never, rev),
    courseActions.putBackLesson(me, id, lesson, bad, rev),
    courseActions.saveLessonRules(me, id, [] as never, rev),
    courseActions.saveLessonRules(
      me,
      id,
      {
        [lesson]: { ...FREE, availability: [{ t: 'moon' as never }] },
      } as never,
      rev
    ),
    courseActions.readOutline(me, 5 as never, 0),
  ];
  for (const [i, answer] of (await Promise.all(all)).entries()) {
    assert.equal(answer.ok, false, `${i}`);
    assert.equal(!answer.ok && answer.reason, 'bad-value', `${i}`);
    assert.ok(!answer.ok && answer.message);
  }
  assert.equal(await shop.rev(id), rev);
});

test('someone of another page finds nothing here', async () => {
  const other: Asker = {
    courses: (await world.shop()).courses,
    userId: 'user-2',
  };
  for (const answer of [
    await courseActions.saveCourse(other, id, { title: 'Mine' }, {}),
    await courseActions.readOutline(other, id, null),
    await courseActions.addLessons(
      other,
      id,
      [{ kind: 'lesson', title: 'x' }],
      { parent: null, after: null },
      rev
    ),
    await courseActions.copyLesson(other, id, lesson, 'x', rev),
    await courseActions.saveLesson(other, id, lesson, { title: 'x' }, 0),
    await courseActions.moveLesson(
      other,
      id,
      lesson,
      { parent: null, after: null },
      rev
    ),
    await courseActions.removeLesson(other, id, lesson, rev),
    await courseActions.removeCourse(other, id, async () => false),
  ])
    assert.equal(!answer.ok && answer.reason, 'gone');
  const seen = await courseActions.removedLessons(other, id);
  assert.deepEqual(seen, { ok: true, items: [] });
  assert.equal(await shop.rev(id), rev);
});

test('a page nobody sells from yet makes no course', async () => {
  const { siteStore } = await import('../../db.ts');
  await siteStore(world.env.DB, { workspaceId: 'ws-new' }).create(
    'made-up-new'
  );
  const answer = await courseActions.createCourse(
    {
      courses: courseStore(world.env.DB, { workspaceId: 'ws-new' }),
      userId: 'user-1',
    },
    NEW_COURSE
  );
  assert.equal(!answer.ok && answer.reason, 'no-seller');
});

test('with the database down, or courses off, it says so and nothing breaks', async (t) => {
  t.mock.method(console, 'error', () => {});
  const down = new Proxy({} as D1Database, {
    get: () => () => {
      throw new Error('D1 is down');
    },
  });
  const nobody: Asker = {
    courses: courseStore(down, { workspaceId: shop.workspaceId }),
    userId: 'user-1',
  };
  for (const run of [
    (who: Asker) => courseActions.createCourse(who, NEW_COURSE),
    (who: Asker) => courseActions.saveCourse(who, id, { title: 'x' }, {}),
    (who: Asker) => courseActions.readOutline(who, id, 0),
    (who: Asker) => courseActions.removeLesson(who, id, lesson, rev),
    (who: Asker) => courseActions.removedLessons(who, id),
  ]) {
    assert.deepEqual(await answered(nobody, 'test', run), no('try-again'));
    assert.deepEqual(await answered(null, 'test', run), no('off'));
  }
  // The learners' database: with no answer, the course stays.
  assert.deepEqual(
    await answered(me, 'test', (who) =>
      courseActions.removeCourse(who, id, async () => {
        throw new Error('down');
      })
    ),
    no('try-again')
  );
  assert.ok(await shop.courses.course(id));
});

/* ------------------------------------------------------------- roles */

const FILE = readFileSync(
  new URL(
    '../../../app/(app)/sites/[workspaceId]/selling/courses/actions.ts',
    import.meta.url
  ),
  'utf8'
);

test('every action the screens call asks for its own row of the matrix', () => {
  const asked = Object.fromEntries(
    [
      ...FILE.matchAll(
        /export const (\w+) = siteAction\(\s*'(\w+)',[\s\S]*?answered\(await asker\(access\), '(\w+)'/g
      ),
    ].map(([, name, action, ran]) => {
      assert.equal(ran, name);
      return [name, action];
    })
  );
  assert.deepEqual(asked, { ...COURSE_ACTIONS });
  assert.equal(
    (FILE.match(/^export /gm) ?? []).length,
    Object.keys(COURSE_ACTIONS).length
  );
});

test('a viewer may look and change nothing; an editor writes; nobody outside gets in', async () => {
  for (const [name, action] of Object.entries(COURSE_ACTIONS)) {
    let ran = 0;
    const as = (role: string | null) =>
      guardWith(async () => ({
        may: (need: string) =>
          allowed(
            { role, permissions: ROLE_GRANTS[role ?? ''] ?? [] },
            action
          ) && Boolean(need),
      }))(
        action,
        {
          workspace: (workspaceId: string) => workspaceId,
          refused: (message: string) => message,
        },
        // The page comes from the guard's own argument.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        async (_access: { may: (need: string) => boolean }, _id: string) => {
          ran += 1;
          return 'done';
        }
      );
    assert.equal(await as('editor')('ws'), 'done', name);
    assert.equal(await as('admin')('ws'), 'done', name);
    const viewer = await as('viewer')('ws');
    assert.equal(viewer, action === 'view' ? 'done' : WHO_CAN[action], name);
    assert.notEqual(await as(null)('ws'), 'done', name);
    assert.equal(ran, action === 'view' ? 3 : 2, name);
  }
});
