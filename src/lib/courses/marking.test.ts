// Right or not, as people type it. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isRight,
  plainAnswer,
  questionTrouble,
  typedNumbers,
} from './marking.ts';

test('a short answer is taken as people type it', () => {
  const question = { type: 'short_text', right: ['Crème brûlée', 'It’s rye'] };
  for (const typed of ['creme brulee', 'rye', '', ' . '])
    assert.equal(isRight(question as never, typed), false, typed);
  for (const typed of [' crème  Brûlée. ', "it's rye", 'IT’S RYE!'])
    assert.equal(isRight(question as never, typed), true, typed);
  assert.equal(plainAnswer('?'), '?');
});

test('a number is read with a comma, a dot and spaces', () => {
  for (const [typed, number] of [
    ['3,5', [3.5]],
    ['3.5', [3.5]],
    ['1 000', [1000]],
    ['1,000', [1, 1000]],
    ['1,000,000', [1000000]],
    ['1,000.5', [1000.5]],
    ['1.000,5', [1000.5]],
    ['−4', [-4]],
    ['4 g', []],
    ['', []],
    ['1e9', []],
  ] as const)
    assert.deepEqual(typedNumbers(typed), number, typed);
  const about = { type: 'number', right: { value: 0.1, within: 0.2 } } as const;
  assert.equal(isRight(about, '0,3'), true);
  assert.equal(isRight(about, 0.31), false);
  assert.equal(isRight(about, null), false);
});

test('several answers: all of them and no other', () => {
  const question = { type: 'several_answers', right: ['a', 'c'] } as const;
  const one = { ...question, right: [...question.right] };
  assert.equal(isRight(one, ['c', 'a']), true);
  assert.equal(isRight(one, ['a']), false);
  assert.equal(isRight(one, ['a', 'b', 'c']), false);
  assert.equal(isRight(one, null), false);
});

test('a person reads a long answer, and true is not false', () => {
  assert.equal(isRight({ type: 'long_text' }, 'Well'), null);
  assert.equal(isRight({ type: 'true_false', right: false }, false), true);
  assert.equal(isRight({ type: 'true_false', right: false }, true), false);
});

test('says why a question can never be answered right', () => {
  const options = [
    { id: 'a', text: 'Rye' },
    { id: 'b', text: 'Wheat' },
  ];
  const ask = (more: object) => questionTrouble(more as never);
  assert.equal(ask({ type: 'one_answer', options, right: 'a' }), null);
  assert.equal(ask({ type: 'one_answer', options }), 'no-right-answer');
  assert.equal(
    ask({ type: 'one_answer', options: [options[0]], right: 'a' }),
    'one-option'
  );
  assert.equal(
    ask({
      type: 'one_answer',
      options: [options[0], { id: 'b', text: ' rye' }],
      right: 'a',
    }),
    'same-options'
  );
  assert.equal(ask({ type: 'true_false', right: false }), null);
  assert.equal(ask({ type: 'short_text', right: [] }), 'no-right-answer');
  assert.equal(ask({ type: 'short_text', right: [' '] }), 'cannot-be-typed');
  assert.equal(ask({ type: 'long_text' }), null);
  assert.equal(ask({ type: 'number', right: { value: 2, within: 0 } }), null);
});
