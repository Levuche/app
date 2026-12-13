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

test('when sections appear: as ui words it, kept only off its default (ui#317, #766)', async () => {
  const { DESIGN_MOTION_CHOICES, designMotionChoice, withMotionChoice } =
    await import('./design.ts');
  const { PAGE_MOTION_SETTINGS } = await import('@levuche/ui');
  const when = DESIGN_MOTION_CHOICES.find((one) => one.name === 'entranceWhen');
  const setting = PAGE_MOTION_SETTINGS.find(
    (one) => one.name === 'entranceWhen'
  );
  assert.ok(when && setting);
  assert.equal(when.label, setting.label);
  assert.deepEqual(
    when.options.map((one) => one.id),
    [...setting.options]
  );

  // A page that never picked one draws as before: no attribute, nothing saved.
  const design = lookDesign('clean');
  assert.equal(designMotionChoice(design, 'entranceWhen'), 'open');
  assert.equal(
    (siteThemeAttributes(designTheme(design)) as Record<string, unknown>)[
      'data-entrance-when'
    ],
    undefined
  );

  const scrolling = withMotionChoice(design, 'entranceWhen', 'scroll');
  assert.equal(scrolling.entranceWhen, 'scroll');
  assert.equal(
    (siteThemeAttributes(designTheme(scrolling)) as Record<string, unknown>)[
      'data-entrance-when'
    ],
    'scroll'
  );
  assert.equal(readDesign(scrolling).entranceWhen, 'scroll');
  // A new look keeps it, since it isn't part of a look.
  assert.equal(withLook(scrolling, 'bold').entranceWhen, 'scroll');
  // Back to its default, it's left out again; anything unknown is dropped.
  assert.equal(
    'entranceWhen' in withMotionChoice(scrolling, 'entranceWhen', 'open'),
    false
  );
  assert.equal(readDesign({ entranceWhen: 'open' }).entranceWhen, undefined);
  assert.equal(readDesign({ entranceWhen: 'later' }).entranceWhen, undefined);
});

test('what a tap does: as ui words it, kept only off its default (ui#318, #767)', async () => {
  const { DESIGN_MOTION_CHOICES, designMotionChoice, withMotionChoice } =
    await import('./design.ts');
  const { PAGE_MOTION_SETTINGS } = await import('@levuche/ui');
  const tap = DESIGN_MOTION_CHOICES.find((one) => one.name === 'tap');
  const setting = PAGE_MOTION_SETTINGS.find((one) => one.name === 'tap');
  assert.ok(tap && setting);
  assert.equal(tap.label, setting.label);
  assert.deepEqual(
    tap.options.map((one) => one.id),
    [...setting.options]
  );

  // A page that never picked one taps as before: no attribute, nothing saved.
  const design = lookDesign('clean');
  assert.equal(designMotionChoice(design, 'tap'), 'auto');
  assert.equal(
    (siteThemeAttributes(designTheme(design)) as Record<string, unknown>)[
      'data-tap'
    ],
    undefined
  );

  const pressing = withMotionChoice(design, 'tap', 'press');
  assert.equal(pressing.tap, 'press');
  assert.equal(
    (siteThemeAttributes(designTheme(pressing)) as Record<string, unknown>)[
      'data-tap'
    ],
    'press'
  );
  assert.equal(readDesign(pressing).tap, 'press');
  assert.equal(withLook(pressing, 'bold').tap, 'press');
  assert.equal('tap' in withMotionChoice(pressing, 'tap', 'auto'), false);
  assert.equal(readDesign({ tap: 'auto' }).tap, undefined);
  assert.equal(readDesign({ tap: 'wobble' }).tap, undefined);
});

test('Catch the eye: on unless the page turns it off, as ui words it (ui#319, #785)', async () => {
  const { DESIGN_MOTION_CHOICES, designMotionChoice, withMotionChoice } =
    await import('./design.ts');
  const { PAGE_MOTION_SETTINGS } = await import('@levuche/ui');
  const choice = DESIGN_MOTION_CHOICES.find((one) => one.name === 'attention');
  const setting = PAGE_MOTION_SETTINGS.find((one) => one.name === 'attention');
  assert.ok(choice && setting);
  assert.equal(choice.label, setting.label);
  assert.deepEqual(
    choice.options.map((one) => one.id),
    [...setting.options]
  );
  // The positions of the page's other motion choices stay as they were.
  assert.deepEqual(
    DESIGN_MOTION_CHOICES.map((one) => one.name),
    ['entranceWhen', 'tap', 'attention']
  );

  // A page that never turned it off plays as before: nothing saved or drawn.
  const design = lookDesign('clean');
  assert.equal(designMotionChoice(design, 'attention'), 'on');
  assert.equal(
    (siteThemeAttributes(designTheme(design)) as Record<string, unknown>)[
      'data-attention-off'
    ],
    undefined
  );

  // Off stills every section's effect on the page.
  const still = withMotionChoice(design, 'attention', 'off');
  assert.equal(still.attention, 'off');
  assert.equal(
    (siteThemeAttributes(designTheme(still)) as Record<string, unknown>)[
      'data-attention-off'
    ],
    ''
  );
  assert.equal(readDesign(still).attention, 'off');
  assert.equal(withLook(still, 'bold').attention, 'off');
  assert.equal(
    'attention' in withMotionChoice(still, 'attention', 'on'),
    false
  );
  assert.equal(readDesign({ attention: 'on' }).attention, undefined);
  assert.equal(readDesign({ attention: 'loud' }).attention, undefined);
});
