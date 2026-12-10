// Style presets (#730): which settings a preset carries, picking one, the
// settings a section sets its own way, a change to the preset reaching the
// sections that follow it, and names. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  followPreset,
  freeName,
  overrides,
  presetKeys,
  presetNameProblem,
  presetProps,
  resetToPreset,
  takesPresets,
  withPreset,
  MAX_PRESET_NAME,
} = await import('./style-presets.ts');
const { blockPanel } = await import('./blocks.ts');
const { settingPanel } = await import('./setting-panels.ts');

const TYPE = 'link-card';

test('a preset carries the Style tab and nothing else', () => {
  const keys = presetKeys(TYPE);
  assert.ok(keys.length > 0, 'a link card has a Style tab');
  const panel = blockPanel(TYPE)!;
  for (const field of [...panel.settings, ...panel.look])
    assert.equal(
      keys.includes(field.name),
      settingPanel(field) === 'style',
      field.name
    );
  assert.ok(!keys.includes('title') && !keys.includes('href'));
  assert.equal(takesPresets('not-a-section'), false);
});

test('picking a preset keeps the words and takes the look', () => {
  const [look] = presetKeys(TYPE);
  const section = { title: 'Presets', href: 'https://example.com' };
  const preset = presetProps(TYPE, { ...section, [look]: 'x' });
  assert.deepEqual(preset, { [look]: 'x' }, 'only the look is kept');
  const picked = withPreset(TYPE, section, preset);
  assert.deepEqual(picked, { ...section, [look]: 'x' });
  // A look setting the preset leaves unset is unset on the section too.
  assert.deepEqual(withPreset(TYPE, picked, {}), section);
  assert.deepEqual(overrides(TYPE, picked, preset), []);
});

test('a section’s own value is an override, and can go back', () => {
  const [one, two] = presetKeys(TYPE);
  const preset = { [one]: 'a', [two]: 'b' };
  const section = { title: 'T', [one]: 'mine', [two]: 'b' };
  assert.deepEqual(overrides(TYPE, section, preset), [one]);
  assert.deepEqual(resetToPreset(section, preset, one), {
    title: 'T',
    [one]: 'a',
    [two]: 'b',
  });
  assert.deepEqual(resetToPreset(section, {}, one), { title: 'T', [two]: 'b' });
});

test('a changed preset reaches its sections, but not their overrides', () => {
  const [one, two] = presetKeys(TYPE);
  const was = { [one]: 'a', [two]: 'b' };
  const now = { [one]: 'A', [two]: 'B' };
  const following = { title: 'T', [one]: 'a', [two]: 'b' };
  assert.deepEqual(followPreset(TYPE, following, was, now), {
    title: 'T',
    [one]: 'A',
    [two]: 'B',
  });
  const own = { title: 'T', [one]: 'mine', [two]: 'b' };
  assert.deepEqual(followPreset(TYPE, own, was, now), {
    title: 'T',
    [one]: 'mine',
    [two]: 'B',
  });
  assert.equal(followPreset(TYPE, following, was, was), null, 'no change');
  assert.deepEqual(followPreset(TYPE, following, was, { [one]: 'a' }), {
    title: 'T',
    [one]: 'a',
  });
});

test('names are checked, and a copy gets a free one', () => {
  assert.equal(presetNameProblem('Orange card'), null);
  assert.ok(presetNameProblem('  '));
  assert.ok(presetNameProblem(42));
  assert.ok(presetNameProblem('x'.repeat(MAX_PRESET_NAME + 1)));
  assert.equal(freeName('Card', new Set()), 'Card');
  assert.equal(freeName('Card', new Set(['Card', 'Card 2'])), 'Card 3');
  const long = 'x'.repeat(MAX_PRESET_NAME);
  assert.equal(freeName(long, new Set([long])).length, MAX_PRESET_NAME);
});
