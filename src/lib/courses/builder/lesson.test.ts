// A lesson while it's written: what is saved of it, two people in it at once,
// and moving, copying and taking out its parts. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Block, Question } from '../words.ts';
import {
  asKind,
  checkPart,
  checkQuestion,
  copyOne,
  formOf,
  formProblems,
  type Lesson,
  lessonChanges,
  type LessonForm,
  lessonOf,
  listed,
  mergeLesson,
  mergeOrder,
  moveBy,
  pictureSpot,
  putIn,
  savableLesson,
  standsAfter,
  startPart,
  startQuestion,
  takeOut,
  withFile,
} from './lesson.ts';

const text = (id: string, words = id): Block => ({
  id,
  type: 'text',
  text: words,
});
const lesson = (...blocks: Block[]): Lesson => ({
  title: 'one',
  rules: { required: true, preview: false, availability: [], label: 'Bonus' },
  body: { blocks, questions: [] },
});
const form = (...blocks: Block[]) => formOf(lesson(...blocks), 'lesson');
const order = (one: LessonForm) => listed(one, 'parts').map((part) => part.id);

test('a lesson goes to its form and back unchanged', () => {
  const one = lesson(text('a'), text('b'));
  assert.deepEqual(lessonOf(formOf(one, 'lesson'), 'lesson'), one);
  const quiz: Lesson = {
    ...one,
    body: {
      blocks: [],
      questions: [{ ...startQuestion('true_false', 'q'), text: 'Yes?' }],
      quiz: { pass_mark_percent: 70, show_answers: 'never', shuffle: true },
      notes: 'Mine',
    },
  };
  assert.deepEqual(lessonOf(formOf(quiz, 'quiz'), 'quiz'), quiz);
  assert.deepEqual(
    lessonChanges(formOf(one, 'lesson'), formOf(one, 'lesson'), 'lesson'),
    {}
  );
});

test('a part that isn’t finished keeps only itself from being saved', () => {
  const link: Block = {
    id: 'l',
    type: 'link',
    url: 'https://example.com/',
    text: 'Here',
  };
  const saved = form(text('a'), link);
  const typed = {
    ...saved,
    'part.a': text('a', 'Other words'),
    'part.l': { ...link, url: 'exam' },
  } as LessonForm;
  const ready = savableLesson(typed, saved, 'lesson');
  assert.deepEqual(listed(ready, 'parts'), [text('a', 'Other words'), link]);
  // One never saved isn't sent, and one that was emptied goes.
  const more = putIn(typed, 'parts', startPart('link', 'n'), 'a');
  const half = { ...more, 'part.n': { ...link, id: 'n', text: '' } };
  assert.deepEqual(order(savableLesson(half as LessonForm, saved, 'lesson')), [
    'a',
    'l',
  ]);
  const emptied = { ...typed, 'part.a': text('a', ' ') } as LessonForm;
  assert.deepEqual(order(savableLesson(emptied, saved, 'lesson')), ['l']);
});

test('a title, a mark or a share that can’t be stays as it was', () => {
  const saved = formOf(
    {
      ...lesson(),
      body: {
        blocks: [],
        questions: [],
        quiz: { pass_mark_percent: 70, show_answers: 'never', shuffle: false },
      },
    },
    'quiz'
  );
  const typed: LessonForm = {
    ...saved,
    title: ' ',
    'quiz.pass_mark_percent': 140,
    'quiz.tries': NaN,
    notes: '',
  };
  assert.deepEqual(Object.keys(formProblems(typed, 'quiz')).sort(), [
    'quiz.pass_mark_percent',
    'quiz.tries',
    'title',
  ]);
  const ready = savableLesson(typed, saved, 'quiz');
  assert.equal(ready.title, 'one');
  assert.equal(ready['quiz.pass_mark_percent'], 70);
  assert.ok(!('quiz.tries' in ready) && !('notes' in ready));
});

test('empty lines in a list or a question aren’t kept, and aren’t wrong', () => {
  const list = checkPart({
    id: 'c',
    type: 'checklist',
    items: [
      { id: '1', text: 'Flour' },
      { id: '2', text: ' ' },
    ],
  });
  assert.ok(list.state === 'ready' && list.value.type === 'checklist');
  assert.equal(list.value.items.length, 1);
  const question: Question = {
    id: 'q',
    type: 'one_answer',
    text: 'Which?',
    points: 1,
    options: [
      { id: 'a', text: 'Rye' },
      { id: 'b', text: '' },
    ],
    right: 'b',
  };
  const read = checkQuestion(question);
  assert.ok(read.state === 'ready');
  assert.equal(read.value.right, undefined);
  assert.equal(read.value.options!.length, 1);
  for (const kind of ['one_answer', 'number', 'short_text'] as const)
    assert.equal(checkQuestion(startQuestion(kind)).state, 'empty');
  for (const kind of ['text', 'video', 'link', 'question'] as const)
    assert.equal(checkPart(startPart(kind)).state, 'empty');
  const number = checkQuestion({
    ...startQuestion('number'),
    text: 'How many?',
    right: { value: NaN, within: 0 },
  });
  assert.deepEqual(number, {
    state: 'unfinished',
    problems: [{ at: 'right', what: 'bad-value' }],
  });
});

test('two people in one lesson keep what each did', () => {
  const seen = form(text('a'), text('b'));
  const mine = putIn(seen, 'parts', text('m'), 'b');
  const theirs = {
    ...putIn(seen, 'parts', text('t'), 'a'),
    'part.a': text('a', 'theirs'),
  } as LessonForm;
  const { value, clash } = mergeLesson(seen, mine, theirs);
  assert.deepEqual(clash, []);
  assert.deepEqual(listed(value, 'parts'), [
    text('a', 'theirs'),
    text('t'),
    text('b'),
    text('m'),
  ]);
});

test('only the same part changed by both is asked about', () => {
  const seen = form(text('a'), text('b'));
  const mine = { ...seen, 'part.a': text('a', 'mine') } as LessonForm;
  const theirs = takeOut(
    { ...seen, 'part.a': text('a', 'theirs') } as LessonForm,
    'parts',
    'b'
  );
  const both = mergeLesson(seen, mine, theirs);
  assert.deepEqual(both.clash, ['part.a']);
  assert.deepEqual(listed(both.value, 'parts'), [text('a', 'mine')]);
  // Taken out here, written in there: that's a choice too.
  const out = mergeLesson(seen, takeOut(seen, 'parts', 'a'), theirs);
  assert.deepEqual(out.clash, ['part.a']);
});

test('the order of both, with the one who moved leading', () => {
  const abc = ['a', 'b', 'c'];
  assert.deepEqual(mergeOrder(abc, ['c', 'a', 'b'], ['a', 'x', 'b', 'c']), [
    'c',
    'a',
    'x',
    'b',
  ]);
  assert.deepEqual(mergeOrder(abc, abc, ['b', 'a', 'c']), ['b', 'a', 'c']);
  assert.deepEqual(mergeOrder([], ['m'], ['t']), ['m', 't']);
});

test('moving, copying, taking out and putting back', () => {
  const one = form(text('a'), text('b'), text('c'));
  assert.deepEqual(order(moveBy(one, 'parts', 'a', 1)!), ['b', 'a', 'c']);
  assert.deepEqual(order(moveBy(one, 'parts', 'c', -1)!), ['a', 'c', 'b']);
  assert.deepEqual(order(moveBy(one, 'parts', 'b', -1)!), ['b', 'a', 'c']);
  assert.equal(moveBy(one, 'parts', 'a', -1), null);
  const after = standsAfter(one, 'parts', 'b');
  const gone = takeOut(one, 'parts', 'b');
  assert.deepEqual(order(gone), ['a', 'c']);
  assert.deepEqual(putIn(gone, 'parts', text('b'), after), one);
  const copy = copyOne(one, 'parts', 'a')!;
  assert.deepEqual(order(copy.form), ['a', copy.id, 'b', 'c']);
  assert.equal(copyOne(one, 'parts', 'nope'), null);
});

test('another kind of question keeps its words, and answers that fit', () => {
  const one: Question = {
    ...startQuestion('one_answer', 'q'),
    text: 'Which?',
    points: 3,
    hint: 'Smell it',
  };
  one.right = one.options![1].id;
  const several = asKind(one, 'several_answers');
  assert.deepEqual(several.right, [one.right]);
  assert.deepEqual(several.options, one.options);
  assert.equal(asKind(several, 'one_answer').right, one.right);
  const long = asKind(one, 'long_text');
  assert.ok(!('right' in long) && !('options' in long));
  assert.equal(long.points, 3);
  assert.equal(long.hint, 'Smell it');
});

test('a file goes where it was chosen: a part, a question, an answer', () => {
  const question: Question = {
    id: 'q',
    type: 'one_answer',
    text: 'Which?',
    points: 1,
    options: [{ id: 'o', text: 'This' }],
  };
  const one = formOf(
    {
      ...lesson(startPart('pdf', 'p'), { id: 's', type: 'question', question }),
      body: {
        blocks: [
          startPart('pdf', 'p'),
          { id: 's', type: 'question', question: { ...question, id: 'qs' } },
        ],
        questions: [question],
      },
    },
    'quiz'
  );
  const said = (spot: string, kind: 'pdf' | 'picture') =>
    JSON.stringify(withFile(one, spot, kind, 'm') ?? null);
  assert.match(said('p', 'pdf'), /"part.p":\{[^}]*"media":"m"/);
  assert.match(
    said(pictureSpot('q'), 'picture'),
    /"question.q":\{.*"picture":"m"/
  );
  assert.match(
    said(pictureSpot('qs', 'o'), 'picture'),
    /"part.s":\{.*"id":"o","text":"This","picture":"m"/
  );
  for (const [spot, kind] of [
    ['p', 'picture'],
    ['gone', 'pdf'],
    [pictureSpot('q', 'x'), 'picture'],
  ] as const)
    assert.equal(withFile(one, spot, kind, 'm'), null);
});
