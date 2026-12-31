// Moving things about in a course's outline. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  besides,
  dropAt,
  dropPlace,
  insert,
  type Item,
  mayGo,
  moved,
  movesOf,
  type Place,
  placeOf,
  rowsOf,
  sameShape,
  sectionsFor,
  without,
} from './outline.ts';

/** 'A(a1 a2 B(b1)) c' as a list: big letters are sections. */
function listOf(text: string): (Item & { title: string })[] {
  const line: (string | null)[] = [null];
  let last: string | null = null;
  return (text.match(/[A-Za-z]\d?|[()]/g) ?? []).flatMap((one) => {
    if (one === '(') line.push(last);
    else if (one === ')') line.pop();
    else {
      last = one;
      return [
        {
          id: one,
          parent: line.at(-1)!,
          kind: /[A-Z]/.test(one) ? 'section' : 'lesson',
          title: one,
        },
      ];
    }
    return [];
  });
}
function drawn(items: readonly Item[], parent: string | null = null): string {
  return items
    .filter((one) => one.parent === parent)
    .map((one) => {
      const inside = drawn(items, one.id);
      return inside ? `${one.id}(${inside})` : one.id;
    })
    .join(' ');
}
const go = (
  text: string,
  id: string,
  key: keyof ReturnType<typeof movesOf>
) => {
  const items = listOf(text);
  const to = movesOf(items, id)[key];
  return to && drawn(moved(items, id, to));
};

test('up and down pass brothers, then step out of the section', () => {
  assert.equal(go('a b c', 'b', 'up'), 'b a c');
  assert.equal(go('a b c', 'b', 'down'), 'a c b');
  assert.equal(go('a A(b c) d', 'b', 'up'), 'a b A(c) d');
  assert.equal(go('a A(b c) d', 'c', 'down'), 'a A(b) c d');
  assert.equal(go('a b', 'a', 'up'), null);
  assert.equal(go('a b', 'b', 'down'), null);
  // A section takes all in it along.
  assert.equal(go('A(a b) B(c)', 'B', 'up'), 'B(c) A(a b)');
});

test('into the section above, else the one below, and out again', () => {
  assert.equal(go('A(a) b', 'b', 'in'), 'A(a b)');
  assert.equal(go('b A(a)', 'b', 'in'), 'A(b a)');
  assert.equal(go('a b', 'b', 'in'), null);
  assert.equal(go('A(a b) c', 'a', 'out'), 'A(b) a c');
  assert.equal(go('a', 'a', 'out'), null);
});

test('never more than three levels, and never into itself', () => {
  // C holds a lesson, so it takes two levels.
  assert.equal(go('A(B(b) C(c))', 'C', 'in'), null);
  assert.equal(go('A(a) C(c)', 'C', 'in'), 'A(a C(c))');
  const items = listOf('A(B(b))');
  assert.equal(mayGo(items, 'A', { parent: 'B', after: 'b' }), false);
  assert.equal(mayGo(items, 'A', { parent: 'A', after: null }), false);
  assert.equal(mayGo(items, 'b', { parent: 'b', after: null }), false);
  // A brother that stands somewhere else.
  assert.equal(mayGo(items, 'b', { parent: 'A', after: 'b' }), false);
  assert.equal(mayGo(items, 'nobody', { parent: null, after: null }), false);
});

test('every move can be undone', () => {
  const items = listOf('a A(b B(c d) e) C f');
  for (const { id } of items) {
    const was = placeOf(items, id)!;
    for (const to of Object.values(movesOf(items, id))) {
      if (!to) continue;
      const after = moved(items, id, to);
      assert.ok(!sameShape(after, items), `${id} moved`);
      assert.ok(sameShape(moved(after, id, was), items), `${id} back`);
    }
  }
});

test('a drop goes before, after or into what it is over', () => {
  const drop = (
    id: string,
    over: string,
    where: 'before' | 'after' | 'inside'
  ) => {
    const items = listOf('a A(b c) d');
    const to = dropPlace(items, id, over, where);
    return to && drawn(moved(items, id, to));
  };
  assert.equal(drop('d', 'a', 'before'), 'd a A(b c)');
  assert.equal(drop('a', 'b', 'after'), 'A(b a c) d');
  assert.equal(drop('a', 'A', 'inside'), 'A(b c a) d');
  assert.equal(drop('A', 'b', 'after'), null);
  assert.equal(drop('a', 'd', 'inside'), null);
  // Where it stands already is no move.
  assert.equal(drop('a', 'A', 'before'), null);
  assert.equal(drop('a', 'a', 'after'), null);
  assert.equal(drop('c', 'A', 'inside'), null);
  assert.equal(dropAt('section', 5, 40), 'before');
  assert.equal(dropAt('section', 20, 40), 'inside');
  assert.equal(dropAt('section', 38, 40), 'after');
  assert.equal(dropAt('lesson', 19, 40), 'before');
  assert.equal(dropAt('lesson', 21, 40), 'after');
});

test('a new lesson goes into the chosen section, a new section beside it', () => {
  const items = listOf('A(a) b');
  const at = (id: string | null, kind: string): Place =>
    besides(items, id, kind);
  assert.deepEqual(at('A', 'lesson'), { parent: 'A', after: 'a' });
  assert.deepEqual(at('A', 'section'), { parent: null, after: 'A' });
  assert.deepEqual(at('a', 'quiz'), { parent: 'A', after: 'a' });
  assert.deepEqual(at(null, 'lesson'), { parent: null, after: 'b' });
  assert.deepEqual(besides([], null, 'lesson'), { parent: null, after: null });
});

test('what is put in, taken out and folded', () => {
  const items = listOf('A(a B(b)) c');
  const more = [{ id: 'x', parent: 'A', kind: 'lesson', title: 'x' }];
  assert.equal(
    drawn(insert(items, more, { parent: 'A', after: 'B' })),
    'A(a B(b) x) c'
  );
  assert.equal(
    drawn(insert(items, more, { parent: 'A', after: null })),
    'A(x a B(b)) c'
  );
  assert.equal(drawn(without(items, 'A')), 'c');
  const rows = rowsOf(items, new Set(['B']));
  assert.deepEqual(
    rows.map((row) => [row.item.id, row.level, row.steps, row.open]),
    [
      ['A', 1, 2, true],
      ['a', 2, 0, true],
      ['B', 2, 1, false],
      ['c', 1, 0, true],
    ]
  );
  assert.deepEqual(
    rowsOf(items, new Set(['A'])).map((row) => row.item.id),
    ['A', 'c']
  );
});

test('the list of places to move to holds only where it may go', () => {
  const items = listOf('A(a B(b)) C c');
  assert.deepEqual(
    sectionsFor(items, 'c').map((one) => one.names.join('/')),
    ['A', 'A/B', 'C']
  );
  assert.deepEqual(
    sectionsFor(items, 'a').map((one) => one.names.join('/')),
    ['', 'A', 'A/B', 'C']
  );
  assert.deepEqual(
    sectionsFor(items, 'A').map((one) => one.names.join('/')),
    [''] // Three levels deep already.
  );
});

test('six hundred lessons are laid out in a blink', () => {
  const items: (Item & { title: string })[] = [];
  for (let week = 0; week < 52; week++) {
    items.push({ id: `w${week}`, parent: null, kind: 'section', title: '' });
    for (let n = 0; n < 12; n++)
      items.push({
        id: `w${week}-${n}`,
        parent: `w${week}`,
        kind: 'lesson',
        title: '',
      });
  }
  const start = performance.now();
  for (let i = 0; i < 20; i++) {
    const to = movesOf(items, 'w51-11').up!;
    rowsOf(moved(items, 'w51-11', to), new Set());
  }
  assert.ok(performance.now() - start < 1000);
});
