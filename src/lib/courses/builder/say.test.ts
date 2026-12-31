// Rules said in a creator's words, and the languages and places offered. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isZone } from '../clocks.ts';
import { isLanguageTag } from '../../language-tag.ts';
import {
  COURSE_LANGUAGES,
  languageName,
  languagesWith,
  zoneName,
  zonesWith,
} from './languages.ts';
import { COURSE_SCREENS, courseScreenAt, courseScreenPath } from './paths.ts';
import { problemAt, problemIn } from './problems.ts';
import { dayWords, momentWords, ruleWords, waitWords } from './say.ts';

const titleOf = (id: string) => ({ a: 'The oven' })[id];
const say = (rule: Parameters<typeof ruleWords>[0]) =>
  ruleWords(rule, titleOf, 'Asia/Kolkata');

test('each rule is one line', () => {
  assert.equal(
    say({ t: 'after_days', days: 1, clock: 'bought' }),
    '1 day after the day they buy it'
  );
  assert.equal(
    say({
      t: 'after_days',
      days: 7,
      clock: 'first_opened',
      at: '09:00',
      weekday: 'monday',
    }),
    '7 days after the day they first open it, on the next Monday at 09:00'
  );
  assert.equal(
    say({ t: 'after_days', days: 0, clock: 'let_in' }),
    'On the day they get in'
  );
  assert.equal(say({ t: 'on_date', date: '2027-03-01' }), 'On 1 Mar 2027');
  assert.equal(
    say({ t: 'on_date', date: '2027-03-01', at: '18:30' }),
    'On 1 Mar 2027 at 18:30'
  );
  // A moment is said on the course's clock, not in UTC.
  assert.equal(
    say({ t: 'on_date', date: '2027-03-01T20:00:00.000Z' }),
    'On 2 Mar 2027 at 01:30'
  );
  assert.equal(say({ t: 'after_item', item: 'a' }), 'After “The oven” is done');
  assert.equal(
    say({ t: 'passed_item', item: 'gone' }),
    'After “a lesson that was deleted” is passed'
  );
  assert.equal(say({ t: 'by_hand' }), 'When you open it for someone');
  assert.match(say({ t: 'unknown' }), /newer Levuche/);
  assert.equal(dayWords('2026-12-07'), '7 Dec 2026');
  assert.equal(
    momentWords('2027-01-05T18:30:00.000Z', 'Asia/Kolkata'),
    '6 Jan 2027'
  );
});

test('what a lesson waits for reads as its rule does', () => {
  assert.equal(
    waitWords({ why: 'after-item', item: 'a' }, titleOf, 'UTC'),
    'After “The oven” is done'
  );
  assert.equal(
    waitWords({ why: 'no-clock', clock: 'run_start' }, titleOf, 'UTC'),
    'On the group’s first day'
  );
  assert.equal(
    waitWords({ why: 'later', at: '2027-01-05T09:00:00.000Z' }, titleOf, 'UTC'),
    'On 5 Jan 2027 at 09:00'
  );
});

test('every language and place offered is one the store takes', () => {
  for (const { tag, name } of COURSE_LANGUAGES) {
    assert.ok(isLanguageTag(tag), tag);
    assert.ok(name);
  }
  assert.equal(
    new Set(COURSE_LANGUAGES.map((one) => one.tag)).size,
    COURSE_LANGUAGES.length
  );
  assert.equal(languageName('hi'), 'Hindi');
  assert.equal(languageName('xx'), 'xx');
  assert.equal(languagesWith('xx')[0].tag, 'xx');
  assert.equal(languagesWith('hi'), COURSE_LANGUAGES);
  assert.equal(
    zoneName('America/Argentina/Buenos_Aires'),
    'Argentina, Buenos Aires, America'
  );
  assert.equal(zoneName('UTC'), 'UTC');
  const zones = zonesWith('Asia/Calcutta');
  assert.ok(zones.some((one) => one.zone === 'Asia/Calcutta'));
  assert.ok(zones.every((one) => isZone(one.zone)));
});

test('a course’s screens have addresses of their own', () => {
  for (const screen of COURSE_SCREENS)
    assert.equal(courseScreenAt(courseScreenPath('w', 'c', screen)), screen);
  assert.equal(
    courseScreenAt('/sites/w/selling/courses/c/lessons/l'),
    'outline'
  );
});

test('a slip is said beside its own box', () => {
  const problems = [
    { at: 'facts.materials.2.link', what: 'bad-value' as const },
    { at: 'title', what: 'missing' as const },
  ];
  assert.equal(problemAt(problems, 'title'), 'Fill this in.');
  assert.match(problemAt(problems, 'facts.materials.2.link')!, /https/);
  assert.match(problemIn(problems, 'facts.materials')!, /https/);
  assert.equal(problemAt(problems, 'facts.materials'), undefined);
  assert.equal(problemAt(undefined, 'title'), undefined);
});
