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

test('the page’s look for every section is checked the same way (#770)', async () => {
  const { pageStyleWarnings } = await import('./style-checks.ts');
  assert.deepEqual(pageStyleWarnings(LIGHT), []);
  const [warning] = pageStyleWarnings({
    ...LIGHT,
    sectionDefaults: { buttonStyle: { fill: '#ffffff', ink: '#dddddd' } },
  });
  assert.equal(warning?.setting, 'buttonStyle');
  assert.match(warning?.message ?? '', /4\.5:1/);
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

test('a card in exact colours whose words are too faint is a warning (#754)', () => {
  const faint = { fill: 'solid', color: '#ffffff', ink: 'light', exact: true };
  const [warning] = styleWarnings({ surface: faint }, LIGHT);
  assert.equal(warning?.setting, 'surface');
  assert.match(warning.message, /4\.5:1/);
  assert.equal(hasStyleChecks({ surface: faint }), true);
  // Either end of a gradient counts: words that suit one end fail the other.
  assert.equal(
    styleWarnings(
      {
        surface: {
          fill: 'gradient',
          color: '#000000',
          color2: '#ffffff',
          exact: true,
        },
      },
      LIGHT
    )[0]?.setting,
    'surface'
  );
  // Levuche adjusts colours that aren't exact, so they say nothing, and so
  // do exact colours that read well and a card with no colour of its own.
  assert.deepEqual(
    styleWarnings({ surface: { ...faint, exact: false } }, LIGHT),
    []
  );
  assert.deepEqual(
    styleWarnings({ surface: { ...faint, ink: 'dark' } }, LIGHT),
    []
  );
  assert.deepEqual(styleWarnings({ surface: { radius: 12 } }, LIGHT), []);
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

test('a card title or detail line too faint on its card is a warning (#748)', () => {
  // White words on a plain light card.
  const [warning] = styleWarnings({ titleStyle: { color: '#ffffff' } }, LIGHT);
  assert.equal(warning?.setting, 'titleStyle');
  assert.match(warning.message, /4\.5:1/);
  assert.equal(hasStyleChecks({ titleStyle: { color: '#fff' } }), true);
  // White on the page's accent in dark: the usual case.
  assert.equal(
    styleWarnings(
      { tone: 'accent', titleStyle: { color: '#ffffff' } },
      { scheme: 'dark' }
    )[0]?.setting,
    'titleStyle'
  );
  // A detail line with only a strength keeps the card's softer words.
  assert.equal(
    styleWarnings({ detailStyle: { opacity: 30 } }, LIGHT)[0]?.setting,
    'detailStyle'
  );
  // Large words only need 3:1; a section's own card style is the fill.
  assert.match(
    styleWarnings(
      {
        surface: { fill: 'solid', color: '#ff9900', exact: true },
        titleStyle: { color: '#ffffff', size: 28, weight: 700 },
      },
      LIGHT
    )[0]?.message ?? '',
    /3:1/
  );
  // Readable words, or a style with no colour or strength, say nothing.
  assert.deepEqual(
    styleWarnings({ titleStyle: { color: '#111111' } }, LIGHT),
    []
  );
  assert.deepEqual(styleWarnings({ titleStyle: { size: 30 } }, LIGHT), []);
  // A page that follows the device is checked both ways.
  assert.match(
    styleWarnings({ titleStyle: { color: '#111111' } }, { scheme: 'auto' })[0]
      ?.message ?? '',
    /in dark/
  );
});

test('a link row style that is hard to read is a warning (#758)', () => {
  // A pale icon on a pale icon tile.
  const [icon] = styleWarnings(
    { iconColor: '#ffe9d6', rowStyle: { icon: '#fff4ea' } },
    LIGHT
  );
  assert.equal(icon?.setting, 'rowStyle');
  assert.match(icon.message, /3:1/);
  assert.equal(hasStyleChecks({ rowStyle: { icon: '#fff' } }), true);
  // A mid-grey fill that neither light nor dark words read on.
  assert.match(
    styleWarnings({ rowStyle: { fill: '#777777' } }, LIGHT)[0]?.message ?? '',
    /4\.5:1/
  );
  // A readable icon, an icon with no tile colour to check against, a
  // readable fill or sizes only say nothing.
  assert.deepEqual(
    styleWarnings(
      { iconColor: '#ffe9d6', rowStyle: { icon: '#3a1a00' } },
      LIGHT
    ),
    []
  );
  assert.deepEqual(styleWarnings({ rowStyle: { icon: '#fff4ea' } }, LIGHT), []);
  assert.deepEqual(styleWarnings({ rowStyle: { fill: '#ffffff' } }, LIGHT), []);
  assert.deepEqual(styleWarnings({ rowStyle: { height: 56 } }, LIGHT), []);
});

test('a see-through row or button fill is read over the card behind it (app#999)', () => {
  // Black at full strength reads with light words; at half strength over
  // the page's pale card it's a mid grey neither words colour reads on.
  assert.deepEqual(styleWarnings({ rowStyle: { fill: '#000000' } }, LIGHT), []);
  const [row] = styleWarnings(
    { rowStyle: { fill: '#000000', fillOpacity: 50 } },
    LIGHT
  );
  assert.equal(row?.setting, 'rowStyle');
  assert.match(row.message, /see-through/);
  // A button's words on a see-through fill, the same way.
  assert.deepEqual(
    styleWarnings({ buttonStyle: { fill: '#000000', ink: '#ffffff' } }, LIGHT),
    []
  );
  const [button] = styleWarnings(
    { buttonStyle: { fill: '#000000', ink: '#ffffff', fillOpacity: 30 } },
    LIGHT
  );
  assert.equal(button?.setting, 'buttonStyle');
});

test('a page font without the page language’s letters is warned about (ui#471)', async () => {
  const { pageFontWarnings, fontScriptWarning } =
    await import('./style-checks.ts');
  const { readDesign, withBodyFont, withHeadingFont } =
    await import('./design.ts');
  const arabic = readDesign({ language: 'ar' });
  // Inter has no Arabic letters; Cairo has; a device font can't be checked.
  const page = withHeadingFont(withBodyFont(arabic, 'g:inter'), 'g:cairo');
  const found = pageFontWarnings(page);
  assert.deepEqual(Object.keys(found), ['body']);
  assert.match(found.body!, /no Arabic letters/);
  assert.deepEqual(pageFontWarnings(readDesign({ language: 'ar' })), {});
  // An English page, or a language without a known script, says nothing.
  assert.deepEqual(
    pageFontWarnings(withBodyFont(readDesign({}), 'g:inter')),
    {}
  );
  assert.equal(fontScriptWarning('g:inter', 'sw'), null);
  assert.match(fontScriptWarning('g:inter', 'ja') ?? '', /Japanese/);
  assert.equal(fontScriptWarning('g:noto-sans-jp', 'ja'), null);
});
