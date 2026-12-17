// Which tab each setting of an open section sits on (#175). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { OFFERED_BLOCKS, blockPanel } = await import('./blocks.ts');
const { PANELS, panelOfPath, settingPanel, splitByPanel } =
  await import('./setting-panels.ts');

test('every setting of every section is on exactly one tab', () => {
  for (const type of OFFERED_BLOCKS) {
    const info = blockPanel(type);
    assert.ok(info, type);
    const tabs = splitByPanel(info.settings, info.look);
    const placed = tabs.flatMap((t) => [...t.settings, ...t.look]);
    assert.equal(
      placed.length,
      info.settings.length + info.look.length,
      `${type}: a setting is on no tab, or on two`
    );
    for (const field of [...info.settings, ...info.look])
      assert.ok(PANELS.includes(settingPanel(field)), `${type}.${field.name}`);
  }
});

test('a needed setting is never tucked away on More', () => {
  for (const type of OFFERED_BLOCKS) {
    for (const field of blockPanel(type)!.settings) {
      if (field.required)
        assert.notEqual(settingPanel(field), 'more', `${type}.${field.name}`);
    }
  }
});

test('every section but Space has a Content tab, drawn first', () => {
  const without = OFFERED_BLOCKS.filter((type) => {
    const info = blockPanel(type)!;
    return splitByPanel(info.settings, info.look)[0].panel !== 'content';
  });
  // Space is only its height and line, so it opens on Style.
  assert.deepEqual(without, ['spacer']);
});

test("Profile's settings sit where the plan says", () => {
  const info = blockPanel('creator-header')!;
  const names = (panel: string) =>
    splitByPanel(info.settings, info.look)
      .find((t) => t.panel === panel)!
      .settings.map((f) => f.name);
  assert.deepEqual(names('content'), [
    'name',
    'tagline',
    'highlight',
    'avatar',
    'verified',
    'verifiedLabel',
    'badge',
    'wordRing',
  ]);
  assert.ok(names('style').includes('nameColor'));
  assert.ok(names('style').includes('wordRingSpeed'));
  // The tick's words show under the tick (#177), so More has only Hide on.
  assert.deepEqual(names('more'), []);
});

test('the shared look is on Style, and Show in a pop-up, page states, Hide on and custom style on More', () => {
  const info = blockPanel('text-block')!;
  const tabs = splitByPanel(info.settings, info.look);
  assert.deepEqual(
    tabs.map((t) => [t.panel, t.look.map((f) => f.name)]),
    [
      ['content', []],
      [
        'style',
        [
          'tone',
          'size',
          'radius',
          'align',
          'shadow',
          'background',
          'surface',
          'tag',
          'presence',
          'motion',
          'itemEntrance',
          'attention',
          'hover',
          'cardHover',
          'buttonHover',
          'rowHover',
          'tap',
          'font',
          'headingFont',
          'textStyles',
          'highlightColor',
          'space',
        ],
      ],
      ['more', ['overlay', 'showWhen', 'hideOn', 'customCss']],
    ]
  );
});

test('a path finds the tab of its top setting', () => {
  assert.equal(panelOfPath('creator-header', 'name'), 'content');
  assert.equal(panelOfPath('creator-header', 'nameColor'), 'style');
  assert.equal(panelOfPath('link-list', 'links.0.label'), 'content');
  assert.equal(panelOfPath('link-list', 'hideOn'), 'more');
  assert.equal(panelOfPath('link-list', 'nothing'), undefined);
});
