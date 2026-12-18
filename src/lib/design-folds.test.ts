import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DESIGN_FOLDS_KEY as TESTS_KEY,
  DESIGN_FOLDS_OPEN as TESTS_OPEN,
} from '../../e2e/design-folds.ts';
import {
  DESIGN_FOLDS,
  DESIGN_FOLDS_ALL_OPEN,
  DESIGN_FOLDS_KEY,
  designFoldOpen,
  readDesignFolds,
  withDesignFold,
} from './design-folds.ts';

test('the Design tab starts with Look open and the rest folded (#706)', () => {
  const open = DESIGN_FOLDS.filter((fold) => designFoldOpen({}, fold.name));
  assert.deepEqual(
    open.map((fold) => fold.name),
    ['look']
  );
});

test('a group with a warning inside starts open, until the creator folds it', () => {
  assert.equal(designFoldOpen({}, 'every-section', true), true);
  assert.equal(
    designFoldOpen({ 'every-section': false }, 'every-section', true),
    false
  );
});

test('the groups a creator opened or closed are kept as they left them', () => {
  let kept = withDesignFold({}, 'colours', true);
  kept = withDesignFold(readDesignFolds(kept), 'look', false);
  const folds = readDesignFolds(kept);
  assert.deepEqual(folds, { colours: true, look: false });
  assert.equal(designFoldOpen(folds, 'colours'), true);
  assert.equal(designFoldOpen(folds, 'look'), false);
  assert.equal(designFoldOpen(folds, 'background'), false);
});

test('what the device kept is read with care', () => {
  assert.deepEqual(readDesignFolds(null), {});
  assert.deepEqual(readDesignFolds(''), {});
  assert.deepEqual(readDesignFolds('not json'), {});
  assert.deepEqual(readDesignFolds('[true]'), {});
  assert.deepEqual(readDesignFolds('"look"'), {});
  assert.deepEqual(
    readDesignFolds('{"colours":"yes","layout":true,"other":true}'),
    { layout: true }
  );
});

test('every group has a name and a line of its own, and all of them can be kept open', () => {
  const names = DESIGN_FOLDS.map((fold) => fold.name);
  assert.equal(new Set(names).size, names.length);
  assert.equal(
    new Set(DESIGN_FOLDS.map((fold) => fold.title)).size,
    names.length
  );
  for (const fold of DESIGN_FOLDS) {
    assert.ok(fold.about.length > 0 && fold.about.length <= 50, fold.name);
    assert.doesNotMatch(fold.about, /\.$/);
  }
  const all = readDesignFolds(DESIGN_FOLDS_ALL_OPEN);
  assert.deepEqual(Object.keys(all), names);
  assert.ok(names.every((name) => designFoldOpen(all, name)));
});

test('the browser tests start with every group open, by the app’s own key and names', () => {
  assert.equal(TESTS_KEY, DESIGN_FOLDS_KEY);
  assert.equal(TESTS_OPEN, DESIGN_FOLDS_ALL_OPEN);
});
