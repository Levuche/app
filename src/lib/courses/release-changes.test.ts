// What a publish changes, said lesson by lesson. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseChanges } from './release-changes.ts';
import type { ReleaseItem } from './words.ts';

const item = (id: string, more: Partial<ReleaseItem> = {}): ReleaseItem => ({
  id,
  parent: null,
  kind: 'lesson',
  title: id,
  version: 'v1',
  seconds: null,
  ...more,
  rules: { required: true, preview: false, availability: [], ...more.rules },
});
const said = (
  before: ReleaseItem[],
  now: ReleaseItem[],
  inside: string[] = []
) =>
  releaseChanges(before, now, (one) => inside.includes(one.id)).map(
    (one) => `${one.item}:${one.what.join('+')}`
  );

test('nothing changed says nothing', () => {
  const all = [item('a'), item('b')];
  assert.deepEqual(said(all, structuredClone(all)), []);
  // "Right away" is the same as no rule.
  assert.deepEqual(
    said(
      [item('a')],
      [
        item('a', {
          rules: {
            preview: false,
            required: true,
            availability: [{ t: 'now' }],
          },
        }),
      ]
    ),
    []
  );
});

test('new, changed, renamed and removed', () => {
  assert.deepEqual(
    said(
      [item('a'), item('b'), item('gone')],
      [item('a'), item('b', { title: 'B' }), item('c')],
      ['a']
    ),
    ['a:inside', 'b:title', 'c:new', 'gone:removed']
  );
  const [renamed] = releaseChanges(
    [item('b')],
    [item('b', { title: 'B' })],
    () => false
  );
  assert.equal(renamed.was, 'b');
});

test('one lesson that moved is one line, not five', () => {
  const order = (ids: string) => [...ids].map((id) => item(id));
  assert.deepEqual(said(order('abcde'), order('bcdea')), ['a:moved']);
  assert.deepEqual(said(order('abcde'), order('aebcd')), ['e:moved']);
  // What was added or taken out moves nobody else.
  assert.deepEqual(said(order('abc'), order('xac')), ['x:new', 'b:removed']);
});

test('into another section is a move; its rules are told apart', () => {
  const section = item('s', { kind: 'section' });
  const open = { required: true, preview: false };
  assert.deepEqual(
    said(
      [section, item('a'), item('b'), item('c')],
      [
        section,
        item('a', { parent: 's' }),
        item('b', { rules: { ...open, availability: [{ t: 'by_hand' }] } }),
        item('c', {
          rules: { required: false, preview: true, availability: [] },
        }),
      ]
    ),
    ['a:moved', 'b:opens', 'c:settings']
  );
});
