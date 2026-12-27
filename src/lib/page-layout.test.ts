// Where a block added to a page lands on each screen: the arrangement the
// editor's preview and the page draw with (#12). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { besideLayouts, profileOnTop, staysInView, DESKTOP_PAGE_WIDTH } =
  await import('./page-layout.ts');
const { GRID_COLUMNS, GRID_SCREENS, fitLayout } = await import('@levuche/ui');

type Item = { i: string; x: number; y: number; w: number; h: number };

const overlaps = (a: Item, b: Item) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function assertFits(layout: Item[], ids: string[], what: string) {
  assert.deepEqual(layout.map((item) => item.i).sort(), [...ids].sort(), what);
  for (const item of layout) {
    assert.ok(item.x >= 0 && item.x + item.w <= GRID_COLUMNS, what);
    for (const other of layout)
      if (other !== item)
        assert.ok(!overlaps(item, other), `${what}: ${item.i} on ${other.i}`);
  }
}

const page = [
  { i: 'profile', kind: 'profile' as const },
  { i: 'links', kind: 'links' as const },
];
const pasted = { i: 'video', kind: 'media' as const };

test('a pasted block gets its own place on every screen', () => {
  const blocks = [...page, pasted];
  const layouts = besideLayouts(blocks);
  for (const screen of GRID_SCREENS)
    assertFits(layouts[screen] ?? [], ['profile', 'links', 'video'], screen);
});

test('a creator’s own arrangement keeps its blocks and takes the new one', () => {
  const blocks = [...page, pasted];
  for (const screen of GRID_SCREENS) {
    // Arranged before the paste: the new block isn't in it yet.
    const before = besideLayouts(page)[screen] ?? [];
    const after = fitLayout(before, blocks, screen);
    assertFits(after, ['profile', 'links', 'video'], screen);
    for (const item of before)
      assert.deepEqual(
        after.find((placed) => placed.i === item.i),
        item,
        `${screen}: ${item.i} stays where it was`
      );
  }
});

test('profile on top: centred above the rest, which keeps the grid (#534)', () => {
  const blocks = [
    { i: 'me', kind: 'profile' as const },
    { i: 'links', kind: 'link' as const },
    { i: 'card', kind: 'card' as const },
    { i: 'tile', kind: 'tile' as const },
  ];
  const ids = blocks.map((block) => block.i);
  for (const screen of ['tablet', 'desktop'] as const) {
    const layout = profileOnTop(blocks, screen);
    assertFits(layout, ids, screen);
    const me = layout.find((item) => item.i === 'me')!;
    // In the middle, at the top, with everything else under it.
    assert.equal(me.y, 0, screen);
    assert.equal(me.x, (GRID_COLUMNS - me.w) / 2, screen);
    for (const item of layout)
      if (item.i !== 'me') assert.ok(item.y >= me.h, `${screen} ${item.i}`);
    // The grid would keep it as it is.
    assert.deepEqual(fitLayout(layout, blocks, screen), layout, screen);
    // It scrolls with the page there, and stays in view in a side column.
    assert.equal(staysInView('me', { [screen]: layout }), false, screen);
  }
  assert.equal(staysInView('me', besideLayouts(blocks)), true);
  assert.equal(DESKTOP_PAGE_WIDTH, 1024);
});

test('a profile with sections under it scrolls with the page (#637)', () => {
  // A page of tiles: the profile in the first four columns, a tile beside
  // it and another under it in the same columns.
  const tiles = [
    { i: 'me', x: 0, y: 0, w: 4, h: 6 },
    { i: 'beside', x: 4, y: 0, w: 6, h: 6 },
    { i: 'under', x: 0, y: 6, w: 4, h: 3 },
  ];
  for (const screen of ['tablet', 'desktop'] as const)
    assert.equal(staysInView('me', { [screen]: tiles }), false, screen);
  // Nothing under it: it stays, as in the side column.
  const column = tiles.filter((item) => item.i !== 'under');
  assert.equal(staysInView('me', { desktop: column, tablet: column }), true);
  // Another side block under it (social icons in the side column) doesn't
  // count: the column stays in view together.
  assert.equal(
    staysInView('me', { desktop: tiles, tablet: tiles }, new Set(['under'])),
    true
  );
  // Under it but in other columns is fine too.
  const apart = [
    { i: 'me', x: 0, y: 0, w: 4, h: 6 },
    { i: 'under', x: 4, y: 6, w: 6, h: 3 },
  ];
  assert.equal(staysInView('me', { desktop: apart, tablet: apart }), true);
});

test('a page with only a profile and a link or two is one centred column (ui#303)', () => {
  const profile = { i: 'profile', kind: 'profile' as const };
  const icons = { i: 'icons', kind: 'link' as const };
  const button = { i: 'button', kind: 'link' as const };
  for (const blocks of [
    [profile, icons],
    [profile, icons, button],
  ]) {
    const layouts = besideLayouts(blocks);
    for (const screen of ['tablet', 'desktop'] as const) {
      const layout = layouts[screen] ?? [];
      assertFits(
        layout,
        blocks.map((block) => block.i),
        screen
      );
      for (const item of layout) {
        assert.equal(item.x * 2 + item.w, GRID_COLUMNS, `${screen}: ${item.i}`);
        assert.equal(item.w, layout[0].w, `${screen}: ${item.i}`);
      }
    }
    // In the middle there's nothing beside it to scroll past.
    assert.equal(staysInView('profile', layouts, new Set(['profile'])), false);
  }

  // One section more, and the profile is in its column on the left again.
  const more = besideLayouts([profile, icons, button, pasted]);
  const place = more.desktop?.find((item) => item.i === 'profile');
  assert.equal(place?.x, 0);
  assert.equal(staysInView('profile', more, new Set(['profile'])), true);
});
