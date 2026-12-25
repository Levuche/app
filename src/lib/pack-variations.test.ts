// The eleven sections of the Growth, Feeds and Developer packs that creators
// can add: every choice, switch and number their settings offer is tried in
// a real browser by e2e/pack-sections.spec.ts, from e2e/pack-variations.ts.
// A new option fails here until it's tried there too. Run with `npm test`.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ARABIC_SECTIONS,
  LONG_SECTIONS,
  LOOKS,
  LOOK_VARIATIONS,
  OWN_VARIATIONS,
  PACK_SECTIONS,
  type Props,
  TONES,
} from '../../e2e/pack-variations.ts';

const { SITE_LOOK_NAMES, LOOK_SETTINGS } = await import('@levuche/ui');
const { blockPanel, blockProblems, readyProps } = await import('./blocks.ts');
const { LIVE_TYPES } = await import('./live-sections.ts');

type Field = {
  name: string;
  type: string;
  options?: readonly unknown[];
  min?: number;
  max?: number;
};

const TYPES = Object.keys(PACK_SECTIONS);

/** The values of `name` no variation tries. */
const untried = (field: Field, tried: Props[]) => {
  const wanted =
    field.type === 'choice'
      ? field.options!
      : field.type === 'toggle'
        ? [true, false]
        : field.type === 'number'
          ? [field.min, field.max]
          : [];
  return wanted.filter(
    (value) => !tried.some((props) => props[field.name] === value)
  );
};

test('all eleven are here, the ones read from other sites included', () => {
  assert.equal(TYPES.length, 11);
  for (const type of LIVE_TYPES) assert.ok(TYPES.includes(type), type);
  for (const set of [OWN_VARIATIONS, LONG_SECTIONS, ARABIC_SECTIONS])
    assert.deepEqual(Object.keys(set).sort(), [...TYPES].sort());
});

test('every choice, switch and number of each section is tried', () => {
  for (const type of TYPES) {
    const tried = [PACK_SECTIONS[type], ...OWN_VARIATIONS[type]];
    for (const field of blockPanel(type)!.settings as unknown as Field[])
      assert.deepEqual(untried(field, tried), [], `${type}: ${field.name}`);
  }
});

test('every colour, size, corner, side and shadow is tried, on every look', () => {
  assert.deepEqual([...LOOKS], [...SITE_LOOK_NAMES]);
  const tried = [...TONES.map((tone): Props => ({ tone })), ...LOOK_VARIATIONS];
  for (const field of LOOK_SETTINGS as unknown as Field[])
    if (['tone', 'size', 'radius', 'align', 'shadow'].includes(field.name))
      assert.deepEqual(untried(field, tried), [], field.name);
});

test('each sample is one a creator could publish', () => {
  for (const [set, sections] of Object.entries({
    PACK_SECTIONS,
    LONG_SECTIONS,
    ARABIC_SECTIONS,
  }))
    for (const [type, props] of Object.entries(sections)) {
      assert.deepEqual(blockProblems(type, props), [], `${set}: ${type}`);
      assert.deepEqual(readyProps(type, props).missing, [], `${set}: ${type}`);
    }
});
