// The Design tab's sizes in words (#706): the usual size is always one of
// them, picking it saves nothing, and an exact number stays as it was. Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { SITE_LOOK_NAMES } = await import('@levuche/ui');
const { designSizing, SIZING_KEYS, sizingFields, withLook, withSizing } =
  await import('./design.ts');
const { SIZE_HELP, SIZE_STEPS, sizeStep, withSizeStep } =
  await import('./size-steps.ts');

const FRAMES = ['beside', 'column'] as const;

test('every look starts at a word, never at Custom, with nothing saved', () => {
  for (const look of SITE_LOOK_NAMES)
    for (const frame of FRAMES) {
      const design = withLook({}, look);
      for (const key of SIZING_KEYS)
        assert.notEqual(
          sizeStep(design, frame, key),
          'custom',
          `${look} ${frame} ${key}`
        );
      assert.equal(sizeStep(design, frame, 'width'), 'medium');
      assert.equal(sizeStep(design, frame, 'sectionGap'), 'medium');
    }
});

test('each word sets its size, in range, and reads back as itself', () => {
  for (const frame of FRAMES)
    for (const key of SIZING_KEYS) {
      const field = sizingFields({}, frame).find((one) => one.name === key)!;
      const px = SIZE_STEPS.map((step) => {
        const design = withSizeStep({}, frame, key, step);
        assert.equal(sizeStep(design, frame, key), step, `${key} ${step}`);
        return designSizing(design)[key] ?? (field.default as number);
      });
      assert.ok(px[0] < px[1] && px[1] < px[2], `${key} ${px.join(' ')}`);
      assert.ok(px[0] >= field.min! && px[2] <= field.max!, key);
    }
});

test('the size a page has anyway saves nothing', () => {
  const wide = withSizeStep({}, 'column', 'width', 'large');
  assert.equal(designSizing(wide).width, 768);
  assert.deepEqual(withSizeStep(wide, 'column', 'width', 'medium'), {});
});

test('an exact number from before is Custom, and stays until another is picked', () => {
  const before = withSizing({}, 'width', 488);
  assert.equal(sizeStep(before, 'column', 'width'), 'custom');
  // Another size changes; this one doesn't.
  const after = withSizeStep(before, 'column', 'sectionGap', 'small');
  assert.equal(designSizing(after).width, 488);
  assert.equal(designSizing(after).sectionGap, 12);
});

test('the words on the panel hold no pixels', () => {
  for (const key of SIZING_KEYS) assert.doesNotMatch(SIZE_HELP[key], /\d|px/);
});
