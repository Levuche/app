// How the page moves (C12): how its sections appear as it opens
// (SiteTheme.entrance) and what links do under the pointer
// (SiteTheme.hover), as the Design tab and set_design change them. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  DESIGN_ENTRANCES,
  DESIGN_HOVERS,
  designEntrance,
  designHover,
  designTheme,
  lookDesign,
  readDesign,
  withEntrance,
  withHover,
  withLook,
} = await import('./design.ts');
const { siteThemeAttributes, SITE_ENTRANCES, SITE_HOVERS } =
  await import('@levuche/ui');

test('the tab offers every entrance and hover ui draws, with plain words', () => {
  assert.deepEqual(
    DESIGN_ENTRANCES.map((one) => one.id),
    [...SITE_ENTRANCES]
  );
  assert.deepEqual(
    DESIGN_HOVERS.map((one) => one.id),
    [...SITE_HOVERS]
  );
  for (const one of [...DESIGN_ENTRANCES, ...DESIGN_HOVERS]) {
    assert.ok(one.label.length > 0, one.id);
    assert.ok(one.hint.endsWith('.'), one.id);
  }
});

test('a saved entrance is kept, and none or anything else is dropped', () => {
  assert.equal(readDesign({ entrance: 'stagger' }).entrance, 'stagger');
  assert.equal(readDesign({ entrance: 'fade' }).entrance, 'fade');
  assert.equal(readDesign({ entrance: 'none' }).entrance, undefined);
  assert.equal(readDesign({ entrance: 'spin' }).entrance, undefined);
  assert.equal(readDesign({ entrance: 3 }).entrance, undefined);
});

test('a page that never picked one has no entrance, so it draws as before', () => {
  const design = lookDesign('clean');
  assert.equal(designEntrance(design), 'none');
  assert.equal(
    siteThemeAttributes(designTheme(design))['data-entrance' as never],
    undefined
  );
});

test('picking an entrance reaches the page, and none takes it off', () => {
  const rising = withEntrance(lookDesign('clean'), 'rise');
  assert.equal(designEntrance(rising), 'rise');
  assert.equal(
    (siteThemeAttributes(designTheme(rising)) as Record<string, unknown>)[
      'data-entrance'
    ],
    'rise'
  );
  const still = withEntrance(rising, 'none');
  assert.equal('entrance' in still, false);
});

test('a new look keeps the entrance and brings its own hover', () => {
  const design = withHover(
    withEntrance(lookDesign('clean'), 'stagger'),
    'glow'
  );
  assert.equal(designHover(design), 'glow');
  const next = withLook(design, 'clean');
  assert.equal(next.entrance, 'stagger');
  assert.equal(designHover(next), 'lift');
});

test('the hover is the design’s own, else its look’s, else lift', () => {
  assert.equal(designHover({}), 'lift');
  const zoom = withHover({}, 'zoom');
  assert.equal(designHover(zoom), 'zoom');
  assert.equal(
    (siteThemeAttributes(designTheme(zoom)) as Record<string, unknown>)[
      'data-hover'
    ],
    'zoom'
  );
  assert.equal(readDesign({ hover: 'tint' }).hover, 'tint');
  assert.equal(readDesign({ hover: 'wobble' }).hover, undefined);
});
