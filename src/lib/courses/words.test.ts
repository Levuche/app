// The words a course is written in: what is refused when sent, and that
// anything unknown in the database reads as shut. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as words from './words.ts';
import {
  type Checked,
  checkAnswer,
  checkBody,
  checkCourseRules,
  checkDesign,
  checkFacts,
  checkItemRules,
  checkOldBuyers,
  checkOpens,
  checkTerms,
  checkWho,
  isDay,
  isMoment,
  mediaIn,
  readAccessTerm,
  readBlockMarks,
  readBody,
  readCourseRules,
  readFacts,
  readItemRules,
  readNeeds,
  readOldBuyers,
  readOpens,
  readOutline,
  readTerms,
  readWho,
  shownFacts,
  toStored,
  withoutAnswers,
} from './words.ts';

/** `where: what` for each problem, or `ok`. */
const said = (checked: Checked<unknown>) =>
  checked.ok
    ? 'ok'
    : checked.problems.map(({ at, what }) => `${at}: ${what}`).join(', ');

const QUESTION = {
  id: 'q1',
  type: 'one_answer',
  text: 'Which one?',
  options: [
    { id: 'a', text: 'This' },
    { id: 'b', text: 'That' },
  ],
  right: 'a',
  points: 1,
};

test("a lesson's rules: what is refused, and where", () => {
  const check = (value: unknown, kind: words.ItemKind = 'lesson') =>
    said(checkItemRules(value, kind));
  assert.equal(check({}), 'ok');
  assert.equal(
    check({
      required: false,
      preview: true,
      availability: [
        {
          t: 'after_days',
          days: 7,
          clock: 'bought',
          at: '09:00',
          weekday: 'monday',
        },
        { t: 'on_date', date: '2027-03-01', at: '18:30' },
        { t: 'on_date', date: '2027-03-01T09:00:00.000Z' },
        { t: 'after_item', item: 'a' },
        { t: 'by_hand' },
      ],
      completion: { t: 'watched', percent: 80 },
      suggested_day: 3,
      label: 'Exercise',
      teacher: 'A made-up teacher',
    }),
    'ok'
  );
  const rule = (one: unknown) => check({ availability: [one] });
  assert.equal(rule({ t: 'after_moon' }), 'availability.0.t: unknown-word');
  assert.equal(rule({ t: 'in_run', runs: [] }), 'availability.0.t: not-yet');
  assert.equal(rule('now'), 'availability.0.t: missing');
  assert.equal(rule({ t: 'after_days' }), 'availability.0.days: missing');
  assert.equal(
    rule({
      t: 'after_days',
      days: -1,
      clock: 'noon',
      at: '9:00',
      weekday: 'mon',
    }),
    'availability.0.days: bad-value, availability.0.clock: unknown-word, availability.0.at: bad-value, availability.0.weekday: unknown-word'
  );
  assert.equal(
    rule({ t: 'on_date', date: '2027-02-30' }),
    'availability.0.date: bad-value'
  );
  assert.equal(
    rule({ t: 'on_date', date: '2027-03-01T09:00:00.000Z', at: '09:00' }),
    'availability.0.at: bad-value'
  );
  assert.equal(rule({ t: 'after_item' }), 'availability.0.item: missing');
  assert.equal(
    rule({ t: 'now', days: 1 }),
    'availability.0.days: unknown-field'
  );
  assert.equal(check({ due: { t: 'on_date' } }), 'due: not-yet');
  assert.equal(check({ mandatory: true }), 'mandatory: unknown-field');
  assert.equal(check({ preview: 'yes' }), 'preview: bad-value');
  assert.equal(
    check({ completion: { t: 'attended' } }),
    'completion.t: not-yet'
  );
  assert.equal(
    check({ completion: { t: 'watched', percent: 20 } }),
    'completion.percent: bad-value'
  );
  assert.equal(
    check({ completion: { t: 'marked' } }, 'section'),
    'completion: unknown-field'
  );
  assert.equal(check([]), ': bad-value');
  assert.equal(
    check({ availability: Array(11).fill({ t: 'now' }) }),
    'availability: too-many'
  );
});

test('what is stored and can not be read is shut', () => {
  const shut = {
    required: true,
    preview: false,
    availability: [{ t: 'unknown' }],
  };
  for (const text of [
    null,
    '',
    'not json',
    '[]',
    '{"v":2}',
    '{"v":1,"opens_with":"a key"}',
    '{"v":1,"availability":{"t":"now"}}',
  ])
    assert.deepEqual(readItemRules(text), shut, String(text));
  // One rule that can't be read shuts it; the others are still there.
  assert.deepEqual(
    readItemRules(
      '{"v":1,"preview":"yes","availability":[{"t":"now"},{"t":"after_days","days":"7"}]}'
    ),
    {
      required: true,
      preview: false,
      availability: [{ t: 'now' }, { t: 'unknown' }],
    }
  );
  assert.deepEqual(
    readItemRules('{"v":1,"completion":{"t":"by_magic"}}').completion,
    { t: 'unknown' }
  );

  const nothing = { t: 'none', items: [], schedule: 'follow' };
  for (const text of [
    null,
    'x',
    '{"t":"everything"}',
    '{"v":9,"t":"all"}',
    // Half a list of "all but these" would open too much.
    '{"t":"except"}',
    '{"t":"except","items":"vip"}',
    '{"t":"except","items":["vip",7]}',
    '{"t":"all","but":["vip"]}',
    '{"t":"all","schedule":"tomorrow"}',
  ])
    assert.deepEqual(readOpens(text), nothing, String(text));
  assert.deepEqual(readOpens('{"v":1,"t":"all"}'), { ...nothing, t: 'all' });

  assert.deepEqual(readCourseRules('nonsense').finish, [{ t: 'unknown' }]);
  assert.deepEqual(
    readCourseRules('{"finish":[{"t":"grade_at_least"}]}').finish,
    [{ t: 'unknown' }]
  );
  assert.deepEqual(readNeeds('nonsense'), [{ t: 'unknown' }]);
  assert.deepEqual(readNeeds('[]'), []);
  assert.deepEqual(readTerms('nonsense').access, { t: 'unknown' });
  assert.deepEqual(readTerms('{"access":{"t":"while_member"}}').access, {
    t: 'unknown',
  });
  assert.equal(readTerms('{"v":1}').access, null);
  assert.deepEqual(readAccessTerm('{"t":"no_end","from":1}'), { t: 'unknown' });
  assert.equal(readAccessTerm(null), null);
  // For owners of another product only: not for whoever has the link.
  assert.deepEqual(readWho('{"t":"owns_product"}'), { t: 'unknown' });
  assert.deepEqual(readWho('nonsense'), { t: 'unknown' });
  assert.deepEqual(readWho(null), { t: 'everyone' });
  assert.deepEqual(readOldBuyers('nonsense'), []);
  assert.deepEqual(
    readOldBuyers(
      '[{"item":"a","bought_before":"soon"},{"item":"b","bought_before":"2027-01-01T00:00:00.000Z"}]'
    ),
    [{ item: 'b', bought_before: '2027-01-01T00:00:00.000Z' }]
  );
});

test('terms: a word of a later app leaves the rest to be read', () => {
  const terms = readTerms(
    JSON.stringify({
      v: 1,
      access: { t: 'length_from_purchase', n: 6, unit: 'month' },
      includes: [{ t: 'certificate' }, { t: 'live_sessions' }],
      refund: [{ t: 'any_reason_days', days: 14 }, { t: 'steps_by_date' }],
    })
  );
  assert.deepEqual(terms, {
    access: { t: 'length_from_purchase', n: 6, unit: 'month' },
    includes: [{ t: 'certificate' }],
    refund: [{ t: 'any_reason_days', days: 14 }],
    readable: false,
  });
});

test('tiers and terms as sent', () => {
  assert.equal(said(checkOpens({ t: 'all' })), 'ok');
  assert.equal(said(checkOpens({ t: 'only' })), 'items: missing');
  assert.equal(
    said(checkOpens({ t: 'all', items: ['a'] })),
    'items: unknown-field'
  );
  assert.equal(
    said(checkOpens({ t: 'only', items: ['a', 'a'] })),
    'items: twice'
  );
  assert.equal(said(checkOpens({ t: 'most' })), 't: unknown-word');
  assert.equal(said(checkTerms({})), 'ok');
  assert.equal(
    said(checkTerms({ access: { t: 'length_from_purchase' } })),
    'access.n: missing, access.unit: missing'
  );
  assert.equal(
    said(checkTerms({ access: { t: 'while_member' } })),
    'access.t: not-yet'
  );
  assert.equal(
    said(checkTerms({ access: { t: 'until_date', date: '2027-13-01' } })),
    'access.date: bad-value'
  );
  assert.equal(
    said(
      checkTerms({
        includes: [
          { t: 'text_only_extra' },
          { t: 'group_invite', link: 'http://x.test' },
        ],
        refund: [
          { t: 'any_reason_days' },
          { t: 'own_words' },
          { t: 'days_and_max_opened', days: 7 },
        ],
        finish_by: { n: 1, unit: 'week' },
      })
    ),
    'includes.0.what: missing, includes.1.link: bad-value, refund.0.days: missing, refund.1.words: missing, refund.2.max_opened_percent: missing, finish_by.unit: unknown-word'
  );
  assert.equal(said(checkWho({ t: 'owns_product' })), 't: not-yet');
  assert.equal(
    said(checkOldBuyers([{ item: 'a', bought_before: '2027-01-01' }])),
    '0.bought_before: bad-value'
  );
  assert.equal(said(checkCourseRules({})), 'finish: missing');
  assert.equal(
    said(checkCourseRules({ finish: [{ t: 'none' }, { t: 'all_required' }] })),
    'finish: bad-value'
  );
  assert.equal(
    said(
      checkCourseRules({
        finish: [{ t: 'percent_required', percent: 0 }, { t: 'named_items' }],
        names: ['Week', '', 'Lesson', 'More'],
      })
    ),
    'finish.0.percent: bad-value, finish.1.items: missing, names: too-many, names.1: missing'
  );
  assert.equal(said(checkDesign({ accent: 'red' })), 'accent: bad-value');
  assert.equal(
    said(checkDesign({ signer: { role: 'Teacher' } })),
    'signer.name: missing'
  );
});

test("a lesson's body as sent", () => {
  const lesson = (...blocks: unknown[]) =>
    said(checkBody({ blocks }, 'lesson'));
  assert.equal(
    lesson(
      { id: 'b1', type: 'text', text: 'Words' },
      { id: 'b2', type: 'video', media: 'm1', download: false },
      { id: 'b3', type: 'picture', media: 'm2', alt: '' },
      { id: 'b4', type: 'embed', url: 'https://example.com/x' },
      { id: 'b5', type: 'checklist', items: [{ id: 'l1', text: 'Buy paint' }] },
      { id: 'b6', type: 'question', question: QUESTION },
      { id: 'b7', type: 'item_ref', item: 'other' }
    ),
    'ok'
  );
  assert.equal(
    lesson({ id: 'b1', type: 'hologram' }),
    'blocks.0.type: unknown-word'
  );
  assert.equal(
    lesson({ id: 'b1', type: 'licence_key' }),
    'blocks.0.type: not-yet'
  );
  assert.equal(lesson({ id: 'b1', type: 'video' }), 'blocks.0.media: missing');
  assert.equal(
    lesson({ id: 'b1', type: 'picture', media: 'm1' }),
    'blocks.0.alt: missing'
  );
  for (const url of [
    'http://example.com',
    'javascript:alert(1)',
    'https://u:p@example.com',
    'x',
  ])
    assert.equal(
      lesson({ id: 'b1', type: 'embed', url }),
      'blocks.0.url: bad-value',
      url
    );
  assert.equal(
    lesson(
      { id: 'b1', type: 'text', text: 'a' },
      { id: 'b1', type: 'text', text: 'b' }
    ),
    'blocks: twice'
  );
  assert.equal(
    lesson({ id: 'b1', type: 'text', text: 'x'.repeat(100_001) }),
    'blocks.0.text: too-long'
  );
  assert.equal(
    lesson(
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `b${i}`,
        type: 'text',
        text: 'x'.repeat(99_000),
      }))
    ),
    ': too-long'
  );
  assert.equal(
    said(checkBody({ questions: [QUESTION] }, 'lesson')),
    'questions: unknown-field'
  );
  assert.equal(said(checkBody({}, 'section')), ': unknown-field');
  // Code keeps its own spaces.
  const code = checkBody(
    { blocks: [{ id: 'b1', type: 'code_text', text: '  x = 1\n' }] },
    'lesson'
  );
  assert.ok(code.ok && code.value.blocks[0].type === 'code_text');
  assert.equal(code.value.blocks[0].text, '  x = 1\n');
});

test('questions as sent', () => {
  const quiz = (more: object, settings?: object) =>
    said(
      checkBody(
        { questions: [{ ...QUESTION, ...more }], quiz: settings },
        'quiz'
      )
    );
  assert.equal(quiz({}), 'ok');
  assert.equal(quiz({ right: 'c' }), 'questions.0.right: bad-value');
  assert.equal(
    quiz({ right: undefined }),
    'ok',
    'a draft: Publish asks for it'
  );
  assert.equal(quiz({ type: 'several_answers', right: ['a', 'b'] }), 'ok');
  assert.equal(
    quiz({ type: 'several_answers', right: ['a', 'a'] }),
    'questions.0.right: bad-value'
  );
  assert.equal(
    quiz({ type: 'several_answers', right: [] }),
    'questions.0.right: bad-value'
  );
  const open = { options: undefined };
  assert.equal(quiz({ ...open, type: 'true_false', right: false }), 'ok');
  assert.equal(
    quiz({ ...open, type: 'number', right: { value: 3.5, within: 0.1 } }),
    'ok'
  );
  assert.equal(
    quiz({ ...open, type: 'number', right: { value: 3, within: -1 } }),
    'questions.0.right: bad-value'
  );
  assert.equal(quiz({ ...open, type: 'short_text', right: ['red'] }), 'ok');
  assert.equal(
    quiz({ ...open, type: 'long_text', right: 'an essay' }),
    'questions.0.right: bad-value'
  );
  assert.equal(quiz({ ...open, type: 'long_text', right: undefined }), 'ok');
  assert.equal(
    quiz({ type: 'true_false', right: true }),
    'questions.0.options: unknown-field'
  );
  assert.equal(
    quiz({ ...open, type: 'file', right: undefined }),
    'questions.0.type: not-yet'
  );
  assert.equal(
    quiz(
      {},
      { pass_mark_percent: 70, tries: 2, show_answers: 'never', shuffle: true }
    ),
    'ok'
  );
  assert.equal(
    quiz(
      {},
      {
        pass_mark_percent: 101,
        tries: 0,
        show_answers: 'maybe',
        time_limit_minutes: 5,
      }
    ),
    'quiz.time_limit_minutes: not-yet, quiz.pass_mark_percent: bad-value, quiz.tries: bad-value, quiz.show_answers: unknown-word'
  );
});

test('a stored body: what can not be read keeps its place, and answers stay here', () => {
  const body = readBody(
    JSON.stringify({
      v: 1,
      blocks: [
        { id: 'b1', type: 'text', text: 'Words' },
        { id: 'b2', type: 'hologram' },
        {
          id: 'b3',
          type: 'question',
          question: { ...QUESTION, explanation: 'Since.' },
        },
      ],
      questions: [
        {
          ...QUESTION,
          picture: 'm1',
          options: [
            { id: 'a', text: 'x', picture: 'm1' },
            { id: 'b', text: 'y', picture: 'm2' },
          ],
        },
      ],
    })
  );
  assert.equal(body.readable, false);
  assert.deepEqual(body.blocks[1], { id: 'b2', type: 'unknown' });
  assert.deepEqual(mediaIn(body), [
    { block: 'q1', media: 'm1' },
    { block: 'q1', media: 'm2' },
  ]);
  const sent = JSON.stringify(withoutAnswers(body));
  assert.doesNotMatch(sent, /right|explanation|Since/);
  assert.match(sent, /Which one\?/);
  assert.deepEqual(readBody(null), {
    blocks: [],
    questions: [],
    readable: true,
  });
  assert.equal(readBody('nonsense').readable, false);
});

test('facts: nothing dropped when sent, a proof never shown', () => {
  const facts = {
    level: 'beginner',
    outcomes: ['Paint a tree'],
    materials: [
      { name: 'Paper', link: 'https://example.com/paper', paid_link: true },
    ],
    teachers: [{ name: 'Made Up', about: 'Paints.', picture: 'file-1' }],
    claims: [
      { kind: 'result', text: 'Half of them finish', proof: 'our own count' },
    ],
    trailer_media: 'm1',
  };
  const read = checkFacts(facts);
  assert.ok(read.ok);
  assert.deepEqual(read.value, facts);
  assert.doesNotMatch(JSON.stringify(shownFacts(read.value)), /our own count/);
  assert.equal(
    said(checkFacts({ level: 'expert', rating: 5 })),
    'rating: unknown-field, level: unknown-word'
  );
  assert.equal(
    said(checkFacts({ outcomes: Array(9).fill('x') })),
    'outcomes: too-many'
  );
  assert.deepEqual(readFacts('{"level":"expert","hours":"10","later":1}'), {
    hours: '10',
  });
  assert.deepEqual(readFacts('nonsense'), {});
});

test("a release's outline", () => {
  const outline = {
    title: 'Art',
    language: 'en',
    timezone: 'UTC',
    rules: { finish: [{ t: 'all_required' }], names: ['Week'] },
    items: [
      {
        id: 'a',
        parent: null,
        kind: 'lesson',
        title: 'A',
        version: 'v',
        rules: {},
        seconds: 60,
      },
      {
        id: 'b',
        parent: null,
        kind: 'live_session',
        title: 'B',
        version: 'v',
        rules: { preview: true },
        seconds: null,
      },
    ],
  };
  const read = readOutline(toStored(outline));
  assert.ok(read);
  assert.deepEqual(read.items[0].rules, {
    required: true,
    preview: false,
    availability: [],
  });
  // A kind of a later app: there, named, and shut.
  assert.equal(read.items[1].kind, 'unknown');
  assert.equal(read.items[1].rules.preview, false);
  assert.deepEqual(read.items[1].rules.availability, [{ t: 'unknown' }]);
  // Its section isn't there, or comes later: that one's rules hold for it
  // too, and can't be known.
  const [a, b] = outline.items;
  for (const items of [
    [{ ...a, parent: 'gone' }],
    [{ ...a, parent: 7 }],
    [
      { ...a, parent: 'b' },
      { ...b, kind: 'section' },
    ],
  ])
    assert.deepEqual(
      readOutline(toStored({ ...outline, items }))?.items[0].rules.availability,
      [{ t: 'unknown' }]
    );
  assert.equal(readOutline(toStored({ ...outline, items: [a, a] })), null);
  for (const text of [
    null,
    '[]',
    '{"v":2,"items":[]}',
    '{"items":[7],"title":"a","language":"en","timezone":"UTC"}',
  ])
    assert.equal(readOutline(text), null);
});

test('what was read is sent back as it was, unless it could not be read', () => {
  const terms = {
    access: { t: 'no_end' as const },
    includes: [],
    refund: [],
    use_rights: 'For one person',
  };
  const body = {
    blocks: [{ id: 'b', type: 'text' as const, text: 'Words' }],
    questions: [],
  };
  const read = [readTerms(toStored(terms)), readBody(toStored(body))] as const;
  assert.deepEqual(checkTerms(read[0]), { ok: true, value: terms });
  assert.deepEqual(checkBody(read[1], 'lesson'), { ok: true, value: body });
  // Kept, it says nothing of itself, or the next read would lose the rest.
  assert.deepEqual(readTerms(toStored(read[0])), read[0]);
  assert.doesNotMatch(toStored(read[1]), /readable/);
  const later = '{"v":1,"blocks":[{"id":"b","type":"licence_key"}]}';
  assert.equal(
    said(checkBody(readBody(later), 'lesson')).includes('ok'),
    false
  );
  const extras = '{"v":1,"includes":[{"t":"replays"}],"refund":[]}';
  assert.equal(said(checkTerms(readTerms(extras))), ': unknown-word');
});

test('small things', () => {
  assert.ok(isDay('2028-02-29') && !isDay('2027-02-29') && !isDay('2027-2-9'));
  assert.ok(isMoment('2027-01-04T09:00:00.000Z'));
  assert.ok(
    !isMoment('2027-01-04T09:00:00Z') && !isMoment('2027-02-30T09:00:00.000Z')
  );
  assert.equal(toStored({ b: 1, a: undefined }), '{"v":1,"b":1}');
  assert.equal(said(checkAnswer(['a', 7])), ': bad-value');
  assert.equal(said(checkAnswer(Number.NaN)), ': bad-value');
  assert.equal(said(checkAnswer(false)), 'ok');
  assert.deepEqual(
    readBlockMarks('{"ticks":{"b":["x",1]},"answers":{"q":true,"r":{}}}'),
    {
      ticks: { b: ['x'] },
      answers: { q: true },
    }
  );
  assert.deepEqual(readBlockMarks(null), { ticks: {}, answers: {} });
  // Each word has a release, and this one's are 1.
  assert.ok(words.isWord(words.PRICE_KINDS, 'free'));
  assert.ok(!words.isWord(words.PRICE_KINDS, 'fixed_plan'));
  assert.ok(!words.isWord(words.PRICE_KINDS, 'toString'));
});

test('what an assignment takes, and the team’s own notes', () => {
  const body = { blocks: [], questions: [] };
  const good = checkBody(
    { ...body, task: { answers: ['link'] }, notes: ' Film it ' },
    'assignment'
  );
  assert.ok(good.ok);
  assert.deepEqual(good.value.task, { answers: ['link'] });
  assert.equal(good.value.notes, 'Film it');
  const stored = readBody(toStored(good.value));
  assert.equal(stored.readable, true);
  assert.equal(withoutAnswers(stored).notes, undefined);
  assert.deepEqual(withoutAnswers(stored).task, { answers: ['link'] });
  for (const [task, kind] of [
    [{ answers: [] }, 'assignment'],
    [{ answers: ['film'] }, 'assignment'],
    [{ answers: ['text', 'text'] }, 'assignment'],
    [{ answers: ['text'] }, 'lesson'],
    [{ answers: ['text'] }, 'quiz'],
  ] as const)
    assert.equal(checkBody({ ...body, task }, kind).ok, false);
  assert.equal(
    checkBody({ ...body, notes: 'x'.repeat(5001) }, 'lesson').ok,
    false
  );
});
