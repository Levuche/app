// Twelve made-up courses of very different shapes, written through the
// creator's stores and learned through the learners' ones, on a local D1.
// No real course is described here. Run with `npm test`.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { learnTier, loadShape, type Shape } from '../../test/course-shapes.ts';
import {
  type CourseWorld,
  courseWorld,
  type Shop,
} from '../../test/course-world.ts';
import type { Availability, Include, Terms } from './words.ts';

let world: CourseWorld;
let shop: Shop;
before(async () => {
  world = await courseWorld();
  shop = await world.shop();
});
after(() => world?.close());

const MONEY_BACK = [
  { t: 'any_reason_days' as const, days: 30, from: 'bought' as const },
];
const forGood = (...includes: Include[]): Terms => ({
  access: { t: 'no_end' },
  includes,
  refund: MONEY_BACK,
});
const inDays = (days: number, clock: 'bought' | 'first_opened' = 'bought') => [
  { t: 'after_days' as const, days, clock },
];

/** The first Monday, at six, once the weeks before it have passed. */
const mondayOf = (week: number): Availability => ({
  t: 'after_days',
  days: 7 * (week - 1) - 1,
  clock: 'bought',
  weekday: 'monday',
  at: '06:00',
});

const SHAPES: Shape[] = [
  {
    tries: 'One long film',
    items: [
      {
        key: 'film',
        blocks: ['video'],
        rules: { completion: { t: 'watched', percent: 90 } },
      },
    ],
    tiers: [{ name: 'The film', terms: forGood(), first: ['film'], never: [] }],
  },
  {
    tries: 'A free email course, a letter a day',
    course: { teachingKind: 'text', subject: 'writing' },
    names: ['Letter'],
    completion: { t: 'opened' },
    items: [0, 1, 2, 3, 4].map((n) => ({
      key: `letter${n + 1}`,
      blocks: ['text', 'link'],
      rules: n ? { availability: inDays(n) } : {},
    })),
    tiers: [
      {
        name: 'All letters',
        terms: forGood(),
        prices: [{ kind: 'free' }],
        first: ['letter1'],
        never: [],
      },
    ],
  },
  {
    tries: 'Weeks that open on Mondays',
    course: { timezone: 'America/New_York', subject: 'fitness_and_dance' },
    names: ['Week', 'Workout'],
    items: [1, 2, 3].flatMap((week): Shape['items'] => [
      {
        key: `week${week}`,
        kind: 'section',
        rules: week > 1 ? { availability: [mondayOf(week)] } : {},
      },
      {
        key: `warm${week}`,
        parent: `week${week}`,
        blocks: ['video'],
        rules: { suggested_day: 1 },
      },
      {
        key: `train${week}`,
        parent: `week${week}`,
        blocks: ['video', 'checklist'],
        rules: { label: 'Workout' },
      },
    ]),
    tiers: [
      {
        name: 'Week by week',
        terms: forGood(),
        first: ['warm1', 'train1'],
        never: [],
      },
      {
        name: 'All at once',
        opens: { schedule: 'all_at_once' },
        terms: forGood(),
        first: ['warm1', 'train1', 'warm2', 'train2', 'warm3', 'train3'],
      },
    ],
  },
  {
    tries: 'Pass each level to reach the next',
    course: { subject: 'languages', language: 'ja', timezone: 'Asia/Tokyo' },
    finish: [{ t: 'named_items', items: ['exam'] }],
    items: [
      { key: 'hello', blocks: ['audio', 'question'], rules: { preview: true } },
      {
        key: 'test1',
        kind: 'quiz',
        questions: ['one_answer', 'short_text'],
        quiz: { pass_mark_percent: 70, tries: 3 },
      },
      {
        key: 'shop',
        blocks: ['audio', 'picture'],
        rules: { availability: [{ t: 'passed_item', item: 'test1' }] },
      },
      {
        key: 'exam',
        kind: 'quiz',
        questions: ['several_answers', 'true_false', 'number'],
        quiz: { pass_mark_percent: 80 },
        rules: { availability: [{ t: 'after_item', item: 'shop' }] },
      },
    ],
    certificates: [{ key: 'level', needs: [] }],
    tiers: [
      {
        name: 'Level one',
        terms: forGood({ t: 'certificate' }),
        first: ['hello', 'test1'],
        never: [],
        earns: ['level'],
      },
    ],
  },
  {
    tries: 'Three tiers, the dearest with feedback',
    course: { teacherContact: 'work_checked', subject: 'design' },
    items: [
      { key: 'basics', kind: 'section' },
      { key: 'look', parent: 'basics', blocks: ['video'] },
      { key: 'draw', parent: 'basics', blocks: ['video', 'file'] },
      { key: 'studio', kind: 'section' },
      { key: 'poster', parent: 'studio', blocks: ['video', 'pdf'] },
      { key: 'critique', kind: 'section' },
      {
        key: 'homework',
        parent: 'critique',
        kind: 'assignment',
        rules: { completion: { t: 'approved' } },
      },
    ],
    certificates: [{ key: 'done' }],
    tiers: [
      {
        name: 'Basics',
        opens: { t: 'only', items: ['basics'] },
        terms: forGood(),
        first: ['look', 'draw'],
        never: ['poster', 'homework'],
        earns: [],
      },
      {
        name: 'Studio',
        opens: { t: 'except', items: ['critique'] },
        terms: forGood({ t: 'downloads' }),
        never: ['homework'],
        earns: [],
      },
      {
        name: 'With feedback',
        terms: forGood(
          { t: 'teacher_feedback', count: 1 },
          { t: 'certificate' }
        ),
        never: [],
        earns: ['done'],
      },
    ],
  },
  {
    tries: 'Two certificates with their own needs',
    course: { subject: 'photo_and_video' },
    finish: [{ t: 'percent_required', percent: 60 }],
    items: [
      { key: 'light' },
      { key: 'lens' },
      { key: 'print', rules: { required: false } },
      { key: 'check', kind: 'quiz', quiz: { pass_mark_percent: 50 } },
    ],
    certificates: [
      { key: 'attended', needs: [{ t: 'percent_required', percent: 50 }] },
      {
        key: 'passed',
        needs: [{ t: 'named_items', items: ['check'] }],
        design: { hours: 4, accent: '#1a5fb4' },
      },
    ],
    tiers: [
      {
        name: 'Learn',
        terms: forGood({ t: 'certificate', certificate: 'attended' }),
        earns: ['attended'],
      },
      {
        name: 'Learn and test',
        terms: forGood(
          { t: 'certificate', certificate: 'attended' },
          { t: 'certificate', certificate: 'passed' }
        ),
        earns: ['attended', 'passed'],
      },
    ],
  },
  {
    tries: 'A year from the first visit',
    items: [
      { key: 'start', blocks: ['text'] },
      {
        key: 'later',
        blocks: ['text'],
        rules: { availability: inDays(30, 'first_opened') },
      },
    ],
    tiers: [
      {
        name: 'One year',
        terms: {
          access: { t: 'length_from_first_open', n: 1, unit: 'year' },
          includes: [],
          refund: [
            {
              t: 'days_and_max_opened',
              days: 14,
              from: 'bought',
              max_opened_percent: 20,
            },
          ],
          finish_by: { n: 6, unit: 'month', from: 'first_opened' },
        },
        first: ['start'],
        never: [],
      },
    ],
  },
  {
    tries: 'Opens on a day for everyone',
    course: {
      timezone: 'Asia/Kolkata',
      subject: 'school_subjects',
      learnerAge: 'under_13_with_parent',
      ageFrom: 8,
      ageTo: 12,
    },
    items: [
      { key: 'welcome', rules: { preview: true } },
      {
        key: 'term',
        kind: 'section',
        rules: {
          availability: [{ t: 'on_date', date: '2027-02-01', at: '08:30' }],
        },
      },
      { key: 'fractions', parent: 'term', blocks: ['video', 'callout'] },
      { key: 'puzzle', parent: 'term', kind: 'quiz', questions: ['number'] },
    ],
    tiers: [
      {
        name: 'Term',
        terms: {
          access: { t: 'until_date', date: '2027-06-30' },
          includes: [],
          refund: [{ t: 'none_for_change_of_mind' }],
        },
        first: ['welcome'],
        never: [],
      },
    ],
  },
  {
    tries: 'Opened by hand after a talk',
    course: { teacherContact: 'questions' },
    items: [
      { key: 'intro' },
      { key: 'next', rules: { availability: [{ t: 'by_hand' }] } },
      {
        key: 'bonus',
        rules: { required: false, availability: [{ t: 'after_finish' }] },
      },
    ],
    // What is opened for each learner by hand counts once it is opened.
    tiers: [
      {
        name: 'With talks',
        terms: forGood({ t: 'text_only_extra', what: 'Two short talks' }),
        first: ['intro'],
        never: [],
      },
    ],
  },
  {
    tries: 'A library nobody finishes',
    course: { subject: 'music' },
    finish: [{ t: 'none' }],
    items: [
      { key: 'songs', kind: 'section' },
      { key: 'easy', parent: 'songs', kind: 'section' },
      { key: 'song1', parent: 'easy', blocks: ['audio', 'pdf'] },
      { key: 'song2', parent: 'easy', blocks: ['audio', 'pdf'] },
      { key: 'hard', parent: 'songs', kind: 'section' },
      {
        key: 'song3',
        parent: 'hard',
        blocks: ['video', 'code_text', 'item_ref', 'embed'],
      },
    ],
    certificates: [{ key: 'keen' }],
    tiers: [
      {
        name: 'Easy songs',
        opens: { t: 'only', items: ['easy'] },
        terms: forGood(),
        first: ['song1', 'song2'],
        never: ['song3'],
      },
      {
        name: 'Every song',
        terms: forGood({ t: 'certificate' }),
        prices: [
          { kind: 'pay_what_you_want' },
          { kind: 'one_time', who: 'by_link_only' },
        ],
        never: [],
        earns: [],
      },
    ],
  },
  {
    tries: 'Sold with extras that open no lesson',
    items: [{ key: 'guide', blocks: ['pdf'] }],
    tiers: [
      {
        name: 'Guide',
        terms: forGood({ t: 'downloads', what: 'One guide' }),
        first: ['guide'],
      },
      {
        name: 'Guide and group',
        terms: forGood(
          { t: 'downloads' },
          { t: 'group_invite', link: 'https://example.com/group' },
          { t: 'outside_access', what: 'A made-up tool' }
        ),
        first: ['guide'],
      },
    ],
  },
  {
    tries: 'Written work, one piece after another',
    course: {
      teacherContact: 'work_checked',
      subject: 'writing',
      timezone: 'Australia/Lord_Howe',
    },
    finish: [{ t: 'all_required' }, { t: 'named_items', items: ['essay2'] }],
    items: [
      {
        key: 'read',
        blocks: ['pdf', 'text'],
        rules: { completion: { t: 'opened' } },
      },
      {
        key: 'essay1',
        kind: 'assignment',
        rules: { completion: { t: 'sent' } },
      },
      {
        key: 'essay2',
        kind: 'assignment',
        questions: ['long_text'],
        rules: {
          completion: { t: 'approved' },
          availability: [{ t: 'after_item', item: 'essay1' }, ...inDays(7)],
        },
      },
    ],
    certificates: [{ key: 'writer' }],
    tiers: [
      {
        name: 'With an editor',
        terms: {
          ...forGood({ t: 'teacher_feedback' }, { t: 'certificate' }),
          access: { t: 'length_from_purchase', n: 6, unit: 'month' },
        },
        first: ['read', 'essay1'],
        never: [],
        earns: ['writer'],
      },
    ],
  },
];

for (const shape of SHAPES)
  test(`a course goes in and is learned: ${shape.tries}`, async () => {
    const loaded = await loadShape(world, shop, shape);
    for (const [n, tier] of shape.tiers.entries()) {
      const went = await learnTier(world, shop, shape, loaded, n);
      // Whoever does all of it has finished, unless it is never finished.
      assert.equal(
        went.finishedAfter !== null,
        shape.finish?.[0].t !== 'none',
        tier.name
      );
    }
  });
