import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buttonBase, buttonLooks, buttonSizes, lookOf } from './app-ui.ts';

const buttonClasses = (
  look: Parameters<typeof lookOf>[0] = 'primary',
  extra = '',
  size: keyof typeof buttonSizes = 'md'
) =>
  [...buttonBase, buttonSizes[size], buttonLooks[lookOf(look)], extra].join(
    ' '
  );

test('older button names keep working under the new looks', () => {
  assert.equal(lookOf('outline'), 'secondary');
  assert.equal(lookOf('quiet'), 'ghost');
  assert.equal(lookOf('danger'), 'danger');
  assert.equal(lookOf('primary'), 'primary');
});

test('buttons are 32 px by default, 28 small and 40 large, never pills', () => {
  assert.match(buttonClasses(), /\bh-app-control\b/);
  assert.match(buttonClasses('outline', '', 'sm'), /\bh-app-control-sm\b/);
  assert.match(buttonClasses('ghost', '', 'lg'), /\bh-app-control-lg\b/);
  assert.doesNotMatch(buttonClasses(), /rounded-full/);
});

test('every button presses, rings for the keyboard and dims when disabled', () => {
  for (const look of [
    'primary',
    'secondary',
    'ghost',
    'danger',
    'danger-fill',
  ] as const) {
    const classes = buttonClasses(look);
    assert.match(classes, /active:scale-\[0\.97\]/);
    assert.match(classes, /focus-visible:outline-2/);
    assert.match(classes, /disabled:opacity-45/);
    assert.match(classes, /motion-reduce:active:scale-100/);
  }
});

test('extra classes win over the look', () => {
  assert.match(
    buttonClasses('primary', 'w-full self-start'),
    /w-full self-start/
  );
});
