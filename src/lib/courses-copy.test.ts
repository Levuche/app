// Every word on the course screens: everyday words, no promise the law or
// Levuche can't keep. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COURSE_WORDS } from './courses-copy.ts';
import * as words from './courses/words.ts';

/** Every string, with each function called on made-up values. */
function strings(value: unknown, at = ''): [string, string][] {
  if (typeof value === 'string') return [[at, value]];
  if (typeof value === 'function')
    return [
      ['[A]', '[B]', '[C]', '[D]'],
      [1, 1, 1, 1],
      [3, 3, 3, null],
    ].flatMap((input) =>
      strings((value as (...all: unknown[]) => unknown)(...input), `${at}()`)
    );
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([key, one]) =>
      strings(one, at ? `${at}.${key}` : key)
    );
  return [];
}
const ALL = strings(COURSE_WORDS);

test('no hard, promised or misleading word', () => {
  const BANNED: [string, RegExp][] = [
    // How long access lasts is a tier's to say, in full.
    ['lifetime', /lifetime|for ?ever/i],
    // A certificate from a course is none of these.
    ['degree', /\b(degree|diploma|accredit)/i],
    ['approval', /\bapprov/i],
    ['Buildbase', /build ?base/i],
    ['site or block', /\b(your|this|the|a) (site|block)\b/i],
    ['student', /\bstudents?\b/i],
    ['draft number', /\b(rev|draft_rev|json|slug|sync)\b/i],
    ['a price', /[$€£₹]\s?\d/],
    ['a dash as a stop', / [–—-] |—/],
    ['three dots', /\.\.\./],
    ['a straight quote', /["']/],
  ];
  const found = ALL.flatMap(([at, text]) =>
    BANNED.filter(([, rule]) => rule.test(text)).map(
      ([name]) => `${at}: ${name}: ${text}`
    )
  );
  assert.deepEqual(found, []);
});

test('every word a course may use now has a name', () => {
  const now = (stages: Readonly<Record<string, number>>) =>
    Object.keys(stages)
      .filter((word) => stages[word] === words.RELEASE)
      .sort();
  for (const [stages, names] of [
    [words.SUBJECTS, COURSE_WORDS.subjects],
    [words.PURPOSES, COURSE_WORDS.purposes],
    [words.TEACHING_KINDS, COURSE_WORDS.kinds],
    [words.TEACHER_CONTACTS, COURSE_WORDS.contacts],
    [words.LEARNER_AGES, COURSE_WORDS.ages],
    [words.AVAILABILITY_KINDS, COURSE_WORDS.opens.kinds],
    [words.COMPLETION_KINDS, COURSE_WORDS.completion],
  ] as const)
    assert.deepEqual(Object.keys(names).sort(), now(stages));
  assert.deepEqual(Object.keys(COURSE_WORDS.states), [...words.COURSE_STATES]);
  // What the team must check first is said on New course.
  assert.deepEqual([...words.SUBJECTS_TO_CHECK].sort(), [
    'health',
    'law_and_tax',
    'money_and_investing',
  ]);
  assert.match(COURSE_WORDS.create.closed.body, /health, law and money/);
});

test('one lesson is not "1 lessons"', () => {
  const wrong = ALL.filter(([, text]) =>
    /\b1 (lessons|sections|days|files)\b/.test(text)
  );
  assert.deepEqual(wrong, []);
});
