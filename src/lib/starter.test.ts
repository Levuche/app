// The starting layouts a new page picks from (#18). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasOwnContent } from './first-steps.ts';
import {
  DEFAULT_LAYOUT,
  STARTING_LAYOUTS,
  startingLayout,
  starterBlocks,
} from './starter.ts';

test('every starting layout opens with the page name and nothing made up', () => {
  for (const { id, blocks } of STARTING_LAYOUTS) {
    const made = starterBlocks('Sam', id);
    assert.deepEqual(made[0], {
      type: 'creator-header',
      props: { name: 'Sam' },
    });
    assert.deepEqual(
      made.slice(1).map((block) => block.type),
      [...blocks]
    );
    assert.equal(hasOwnContent(made), false, id);
    // Every list is empty, and each block gets its own copy.
    for (const block of made.slice(1))
      for (const value of Object.values(block.props))
        assert.deepEqual(value, [], `${id} ${block.type}`);
  }
  const [a, b] = [starterBlocks('A', 'shop'), starterBlocks('B', 'shop')];
  assert.notEqual(a[2].props, b[2].props);
});

test('a layout the form never offered starts from the default one', () => {
  assert.equal(startingLayout('video'), 'video');
  assert.equal(startingLayout('pack'), DEFAULT_LAYOUT);
  assert.equal(startingLayout(null), DEFAULT_LAYOUT);
  assert.deepEqual(starterBlocks('Sam'), starterBlocks('Sam', DEFAULT_LAYOUT));
  assert.deepEqual(
    starterBlocks('Sam').map((block) => block.type),
    ['creator-header', 'social-icons', 'link-list']
  );
});
