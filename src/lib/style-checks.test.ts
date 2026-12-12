// The checks on a section's own style groups (#753): what the Style tab
// shows under a group and what update_section answers. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { hasStyleChecks, styleWarnings } = await import('./style-checks.ts');
const { designColors } = await import('./design.ts');
const { SCHEME_COLORS } = await import('@levuche/ui');

const colors = (design: object, version: 'light' | 'dark') => ({
  ...SCHEME_COLORS[version],
  ...designColors(design, version),
});

const LIGHT = { scheme: 'light' } as const;

test('button words that don’t reach 4.5:1 on their fill are a warning (#753)', () => {
  const [warning] = styleWarnings(
    { buttonStyle: { fill: '#ffffff', ink: '#dddddd' } },
    LIGHT
  );
  assert.equal(warning.setting, 'buttonStyle');
  assert.match(warning.message, /4\.5:1/);
  // Colours far apart, or no colours of its own, say nothing.
  assert.deepEqual(
    styleWarnings({ buttonStyle: { fill: '#111111', ink: '#ffffff' } }, LIGHT),
    []
  );
  assert.deepEqual(styleWarnings({ buttonStyle: { height: 48 } }, LIGHT), []);
  // A section that never sets it says nothing, and the design isn't needed.
  assert.deepEqual(styleWarnings({ title: 'Hi' }, LIGHT), []);
  assert.equal(hasStyleChecks({ title: 'Hi' }), false);
  assert.equal(hasStyleChecks({ buttonStyle: { fill: '#fff' } }), true);
});

test('a colour the section leaves out is the page’s (#753)', () => {
  const { onAccent } = colors(LIGHT, 'light');
  assert.ok(onAccent);
  // The page's own button words, on a fill of the same colour.
  const [warning] = styleWarnings({ buttonStyle: { fill: onAccent } }, LIGHT);
  assert.equal(warning?.setting, 'buttonStyle');
});

test('a list item’s style group is checked by its path (#753)', () => {
  const warnings = styleWarnings(
    {
      items: [
        { title: 'One' },
        { title: 'Two', buttonStyle: { fill: '#000000', ink: '#222222' } },
      ],
    },
    LIGHT
  );
  assert.deepEqual(
    warnings.map((one) => one.setting),
    ['items.1.buttonStyle']
  );
  assert.equal(
    hasStyleChecks({ items: [{ buttonStyle: { fill: '#000' } }] }),
    true
  );
});

test('a page that follows the device is checked light and dark (#753)', () => {
  const auto = { scheme: 'auto' } as const;
  const light = colors(auto, 'light').onAccent;
  const dark = colors(auto, 'dark').onAccent;
  assert.ok(light && dark && light !== dark);
  // Words in the light page's button colour, on its own colour, fail only light.
  const [warning] = styleWarnings({ buttonStyle: { fill: light } }, auto);
  assert.match(warning?.message ?? '', /on your page in light/);
});

test('a price pill whose words are too faint on its fill is a warning (#760)', () => {
  const faint = { shape: 'pill', fill: '#ffffff', ink: '#dddddd' };
  const [warning] = styleWarnings({ priceStyle: faint }, LIGHT);
  assert.equal(warning?.setting, 'priceStyle');
  assert.match(warning.message, /4\.5:1/);
  assert.equal(hasStyleChecks({ priceStyle: faint }), true);
  // Readable words, only one colour set, or prices under the words say nothing.
  assert.deepEqual(
    styleWarnings({ priceStyle: { ...faint, ink: '#111111' } }, LIGHT),
    []
  );
  assert.deepEqual(
    styleWarnings({ priceStyle: { shape: 'pill', fill: '#ffffff' } }, LIGHT),
    []
  );
  assert.deepEqual(styleWarnings({ priceStyle: { shape: 'line' } }, LIGHT), []);
});
