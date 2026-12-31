// A course's answers one by one, and its finish rules as they're picked. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkCourseRules, type FinishRule } from '../words.ts';
import type { Details } from './actions.ts';
import { merge3 } from './autosave.ts';
import {
  detailChanges,
  type DetailFields,
  detailProblems,
  detailsFrom,
  fieldsOf,
  savable,
} from './details.ts';
import { type Finish, finishOf, rulesOf } from './finish.ts';

const DETAILS: Details = {
  title: 'Bread',
  summary: null,
  language: 'en',
  timezone: 'UTC',
  subject: 'cooking',
  purpose: 'hobby',
  learnerAge: 'adults',
  ageFrom: null,
  ageTo: null,
  teachingKind: 'recorded',
  teacherContact: 'none',
  facts: { outcomes: ['Bake'], hours: '3 hours' },
  rules: { finish: [{ t: 'all_required' }], names: [] },
};

test('apart and together again', () => {
  const fields = fieldsOf(DETAILS);
  assert.deepEqual(fields['facts.outcomes'], ['Bake']);
  assert.deepEqual(fields['rules.finish'], [{ t: 'all_required' }]);
  assert.deepEqual(detailsFrom(fields), DETAILS);
});

test('only the columns that differ are sent, with what was seen there', () => {
  const seen = fieldsOf(DETAILS);
  assert.deepEqual(detailChanges(seen, seen), { changes: {}, seen: {} });
  const next: DetailFields = { ...seen, 'facts.level': 'all', title: 'Rye' };
  assert.deepEqual(detailChanges(next, seen), {
    changes: {
      title: 'Rye',
      facts: { outcomes: ['Bake'], hours: '3 hours', level: 'all' },
    },
    seen: { title: 'Bread', facts: DETAILS.facts },
  });
  // The same answers in another order are the same.
  const turned = fieldsOf({
    ...DETAILS,
    facts: { hours: '3 hours', outcomes: ['Bake'] },
  });
  assert.deepEqual(detailChanges(turned, seen).changes, {});
});

test('one unfinished answer keeps only itself from being saved', () => {
  const saved = fieldsOf(DETAILS);
  const typed: DetailFields = {
    ...saved,
    'facts.materials': [{ name: '' }],
    'facts.hours': '',
    'facts.outcomes': ['Bake', ''],
    'facts.who_for': 'Beginners',
    title: ' ',
    ageFrom: 400,
  };
  assert.deepEqual(detailProblems(typed), {
    title: [{ at: 'title', what: 'missing' }],
    'facts.materials': [{ at: 'materials.0.name', what: 'missing' }],
    'facts.outcomes': [{ at: 'outcomes.1', what: 'missing' }],
    ageFrom: [{ at: 'ageFrom', what: 'bad-value' }],
  });
  const next = savable(typed, saved);
  assert.deepEqual(detailsFrom(next).facts, {
    outcomes: ['Bake'],
    who_for: 'Beginners',
  });
  assert.equal(next.title, 'Bread');
  assert.equal(next.ageFrom, null);
});

test('two people with different answers both keep theirs', () => {
  const seen = fieldsOf(DETAILS);
  const { value, clash } = merge3<DetailFields>(
    seen,
    { ...seen, 'facts.who_for': 'Mine' },
    fieldsOf({ ...DETAILS, facts: { hours: '4 hours' } })
  );
  assert.deepEqual(clash, []);
  assert.deepEqual(detailsFrom(value).facts, {
    hours: '4 hours',
    who_for: 'Mine',
  });
});

test('finish rules are what was picked, and read back the same', () => {
  const picks: [Finish, FinishRule[]][] = [
    [{ way: 'all', percent: 80, items: [] }, [{ t: 'all_required' }]],
    [
      { way: 'percent', percent: 70, items: ['a'] },
      [
        { t: 'percent_required', percent: 70 },
        { t: 'named_items', items: ['a'] },
      ],
    ],
    [
      { way: 'named', percent: 80, items: ['a', 'b'] },
      [{ t: 'named_items', items: ['a', 'b'] }],
    ],
    [{ way: 'none', percent: 80, items: [] }, [{ t: 'none' }]],
  ];
  for (const [pick, rules] of picks) {
    assert.deepEqual(rulesOf(pick), rules);
    assert.deepEqual(finishOf(rules), pick);
    assert.ok(checkCourseRules({ finish: rules, names: [] }).ok);
  }
  // Picked, and no lesson yet: it isn't saved like that.
  const none = rulesOf({ way: 'named', percent: 80, items: [] });
  assert.equal(checkCourseRules({ finish: none, names: [] }).ok, false);
});

test('rules this app can’t show whole are not drawn as others', () => {
  assert.equal(finishOf([{ t: 'unknown' }]), null);
  assert.equal(finishOf([]), null);
  assert.equal(
    finishOf([
      { t: 'percent_required', percent: 10 },
      { t: 'percent_required', percent: 20 },
    ]),
    null
  );
});
