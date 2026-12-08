// Arranging sections on the grid (#9). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  type Limits,
  nudge,
  placeBelow,
  placeSection,
  placeWords,
  readArrangement,
  samePlaces,
  settle,
  tileSizes,
} from './arrange.ts';

const any: Limits = { minW: 1, maxW: 10, minH: 1, maxH: 20 };

// A profile on the left, a list and a card stacked on the right.
const page = [
  { i: 'profile', x: 0, y: 0, w: 4, h: 6 },
  { i: 'links', x: 4, y: 0, w: 6, h: 3 },
  { i: 'card', x: 4, y: 3, w: 6, h: 2 },
];

test('only whole places inside the grid, for this page’s sections, are kept', () => {
  const ids = ['profile', 'links', 'card'];
  assert.deepEqual(readArrangement(page, ids), page);
  assert.deepEqual(readArrangement([], ids), []);
  for (const bad of [
    null,
    'x',
    [{ ...page[0], i: 'someone-else' }],
    [page[0], page[0]],
    [{ ...page[0], x: 8 }],
    [{ ...page[0], w: 0 }],
    [{ ...page[0], y: -1 }],
    [{ ...page[0], h: 1.5 }],
    [{ ...page[0], x: '0' }],
    [...page, { i: 'card', x: 0, y: 9, w: 1, h: 1 }],
  ])
    assert.equal(readArrangement(bad, ids), null, JSON.stringify(bad));
});

test('sections rise as far as they can, in their order from the top', () => {
  assert.deepEqual(
    settle([
      { i: 'a', x: 0, y: 4, w: 10, h: 2 },
      { i: 'b', x: 0, y: 9, w: 5, h: 1 },
      { i: 'c', x: 5, y: 9.5, w: 5, h: 3 },
    ]),
    [
      { i: 'a', x: 0, y: 0, w: 10, h: 2 },
      { i: 'b', x: 0, y: 2, w: 5, h: 1 },
      { i: 'c', x: 5, y: 2, w: 5, h: 3 },
    ]
  );
});

test('moving down goes past the next section, and up comes back', () => {
  const down = nudge(page, 'links', 'down', any);
  assert.deepEqual(down, [
    { i: 'profile', x: 0, y: 0, w: 4, h: 6 },
    { i: 'card', x: 4, y: 0, w: 6, h: 2 },
    { i: 'links', x: 4, y: 2, w: 6, h: 3 },
  ]);
  assert.ok(samePlaces(nudge(down, 'links', 'up', any), page));
  // Nothing below, nothing above: it stays.
  assert.ok(samePlaces(nudge(page, 'card', 'down', any), page));
  assert.ok(samePlaces(nudge(page, 'links', 'up', any), page));
});

test('a narrower section moved beside another rises next to it', () => {
  let places = nudge(page, 'card', 'narrower', any);
  places = nudge(places, 'links', 'narrower', any);
  places = nudge(places, 'links', 'narrower', any);
  places = nudge(places, 'links', 'narrower', any);
  assert.deepEqual(
    places.find((item) => item.i === 'links'),
    { i: 'links', x: 4, y: 0, w: 3, h: 3 }
  );
  // The card, five wide, goes right until it fits beside the list.
  places = placeSection(places, 'card', { w: 3 }, any);
  places = nudge(places, 'card', 'right', any);
  places = nudge(places, 'card', 'right', any);
  places = nudge(places, 'card', 'right', any);
  assert.deepEqual(
    places.find((item) => item.i === 'card'),
    { i: 'card', x: 7, y: 0, w: 3, h: 2 }
  );
});

test('sizes stay inside the section’s limits and the grid', () => {
  const card: Limits = { minW: 4, maxW: 6, minH: 2, maxH: 3 };
  let places = placeSection(page, 'card', { w: 1, h: 9 }, card);
  assert.deepEqual(
    places.find((item) => item.i === 'card'),
    {
      i: 'card',
      x: 4,
      y: 3,
      w: 4,
      h: 3,
    }
  );
  places = placeSection(places, 'card', { x: 12 }, card);
  assert.equal(places.find((item) => item.i === 'card')?.x, 6);
  places = nudge(places, 'card', 'wider', card);
  places = nudge(places, 'card', 'wider', card);
  places = nudge(places, 'card', 'wider', card);
  const wide = places.find((item) => item.i === 'card');
  assert.equal(wide?.w, 6);
  assert.equal((wide?.x ?? 0) + (wide?.w ?? 0) <= 10, true);
});

test('a place reads out in words', () => {
  assert.equal(
    placeWords('Links', { i: 'links', x: 4, y: 0, w: 6, h: 1 }),
    'Links: column 5, row 1, 6 columns wide, 1 row tall.'
  );
});

test('a section added below another lands right under it, and the rest make room', () => {
  const added = { i: 'video', x: 0, y: 99, w: 6, h: 2 };
  assert.deepEqual(placeBelow(page, added, 'links'), [
    { i: 'profile', x: 0, y: 0, w: 4, h: 6 },
    { i: 'links', x: 4, y: 0, w: 6, h: 3 },
    { i: 'video', x: 4, y: 3, w: 6, h: 2 },
    { i: 'card', x: 4, y: 5, w: 6, h: 2 },
  ]);
  // A copy of the profile, as wide as it, goes under it on the left.
  const copy = { i: 'copy', x: 0, y: 99, w: 4, h: 6 };
  assert.deepEqual(
    placeBelow(page, copy, 'profile').find((item) => item.i === 'copy'),
    { i: 'copy', x: 0, y: 6, w: 4, h: 6 }
  );
  // Too wide to start where the section above does: it keeps to the grid.
  const wide = { i: 'wide', x: 0, y: 99, w: 8, h: 1 };
  assert.deepEqual(
    placeBelow(page, wide, 'links').find((item) => item.i === 'wide'),
    { i: 'wide', x: 2, y: 6, w: 8, h: 1 }
  );
  // With nothing to go under on this screen, it goes at the bottom.
  assert.deepEqual(placeBelow(page, { ...added, x: 0 }, 'gone').at(-1), {
    i: 'video',
    x: 0,
    y: 6,
    w: 6,
    h: 2,
  });
});

test('one-press sizes keep to what a section allows (#532)', () => {
  // A computer's small tile is 2 columns, a phone's and a tablet's is 5.
  assert.deepEqual(tileSizes('desktop', any), [
    { size: 'small', w: 2, h: 3 },
    { size: 'wide', w: 4, h: 3 },
    { size: 'tall', w: 2, h: 6 },
    { size: 'large', w: 4, h: 6 },
  ]);
  assert.deepEqual(
    tileSizes('phone', any).map(({ w, h }) => [w, h]),
    [
      [5, 3],
      [10, 3],
      [5, 6],
      [10, 6],
    ]
  );
  // A section that can't be that narrow or that tall isn't offered it.
  assert.deepEqual(
    tileSizes('desktop', { minW: 3, maxW: 10, minH: 1, maxH: 4 }).map(
      (one) => one.size
    ),
    ['wide']
  );
  assert.deepEqual(tileSizes('desktop', { ...any, minW: 5 }), []);
});
