// Site-wide sizing (C18): how wide the page grows, the space between its
// sections and exactly how round cards and buttons are. Reading a saved
// theme, a new look, the Design tab's starting values and the theme the
// page gets. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  designSizing,
  designTheme,
  lookDesign,
  readDesign,
  sizingFields,
  usualSizing,
  withLook,
  withSizing,
  withoutSizing,
} = await import('./design.ts');
const { siteThemeAttributes, siteThemeStyle } = await import('@levuche/ui');

test('a saved theme keeps its sizes, rounded and in range', () => {
  const design = readDesign({
    width: 488,
    sectionGap: 12.4,
    radius: 22,
    buttonRadius: 10,
  });
  assert.deepEqual(designSizing(design), {
    width: 488,
    sectionGap: 12,
    radius: 22,
    buttonRadius: 10,
  });
  assert.deepEqual(
    designSizing(readDesign({ width: 99999, sectionGap: -4, radius: 500 })),
    { width: 1440, sectionGap: 0, radius: 48 }
  );
  assert.deepEqual(
    designSizing(
      readDesign({ width: '488', sectionGap: null, radius: Number.NaN })
    ),
    {}
  );
  assert.deepEqual(designSizing(readDesign({})), {});
});

test('a new look keeps the width and gaps, and brings its own corners', () => {
  const sized = withSizing(
    withSizing(
      withSizing(
        withSizing(lookDesign('soft'), 'width', 488),
        'sectionGap',
        12
      ),
      'radius',
      22
    ),
    'buttonRadius',
    10
  );
  const next = withLook(sized, 'night');
  assert.equal(next.look, 'night');
  assert.deepEqual(designSizing(next), { width: 488, sectionGap: 12 });
});

test('withSizing sets one size in range, and undefined goes back to the usual', () => {
  const design = lookDesign('soft');
  assert.equal(withSizing(design, 'width', 100).width, 320);
  // Typing 488 in the box passes through 4 and 48: kept as typed, and the
  // page and the next read bring it to the minimum.
  const typed = withSizing(design, 'width', 4, { typing: true });
  assert.equal(typed.width, 4);
  assert.equal(readDesign(typed).width, 320);
  assert.equal(withSizing(design, 'width', 2000, { typing: true }).width, 1440);
  assert.equal(withSizing(design, 'radius', 22.6).radius, 23);
  const set = withSizing(design, 'sectionGap', 40);
  assert.equal(set.sectionGap, 40);
  assert.equal('sectionGap' in withSizing(set, 'sectionGap', undefined), false);
  const all = withSizing(withSizing(set, 'width', 640), 'buttonRadius', 6);
  assert.deepEqual(designSizing(withoutSizing(all)), {});
});

test('the usual sizes follow the layout and the look’s shapes', () => {
  const soft = lookDesign('soft');
  const column = usualSizing(soft, 'column');
  assert.equal(column.width, 576);
  assert.equal(column.sectionGap, 24);
  const beside = usualSizing(soft, 'beside');
  assert.equal(beside.width, 1152);
  assert.equal(beside.sectionGap, 16);
  assert.ok([4, 16, 28].includes(column.radius));
  assert.ok([4, 12, 9999].includes(column.buttonRadius));
  assert.equal(usualSizing({ ...soft, corners: 'square' }, 'column').radius, 4);
  assert.equal(
    usualSizing({ ...soft, buttonShape: 'rounded' }, 'column').buttonRadius,
    12
  );
});

test('the Design tab’s sliders start at the usual sizes, in range', () => {
  const fields = sizingFields(
    { ...lookDesign('soft'), buttonShape: 'pill' },
    'column'
  );
  assert.deepEqual(
    fields.map((field) => field.name),
    ['width', 'sectionGap', 'radius', 'buttonRadius']
  );
  const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
  assert.equal(byName.width.default, 576);
  assert.equal(byName.sectionGap.default, 24);
  // A pill button is fully round, so its slider starts at the top.
  assert.equal(byName.buttonRadius.default, byName.buttonRadius.max);
});

test('the page gets the sizes as variables, only when set', () => {
  const sized = designTheme(
    withSizing(withSizing(lookDesign('soft'), 'width', 488), 'radius', 22)
  );
  const style = siteThemeStyle(sized) as Record<string, string>;
  assert.equal(style['--site-page-width'], '30.5rem');
  assert.equal(style['--site-radius'], '22px');
  const attributes = siteThemeAttributes(sized) as Record<string, string>;
  assert.equal(attributes['data-page-width'], '');
  assert.equal('data-section-gap' in attributes, false);

  const plain = designTheme(lookDesign('soft'));
  assert.equal('--site-page-width' in siteThemeStyle(plain), false);
  assert.equal('data-page-width' in siteThemeAttributes(plain), false);
});
