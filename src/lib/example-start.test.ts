// Starting a new page from one of levuche.com's example pages (#171). Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { EXAMPLES, exampleIssues } = await import('@levuche/ui');
const { blockName, exampleFrom, siteStart } =
  await import('./example-start.ts');
const { starterBlocks } = await import('./starter.ts');

test('?example= names a category and a slug, and nothing else', () => {
  const [first] = EXAMPLES;
  assert.equal(exampleFrom(`${first.category}/${first.slug}`), first);
  assert.equal(exampleFrom(` ${first.category}/${first.slug} `), first);
  for (const value of [
    undefined,
    '',
    first.slug,
    `${first.category}/nobody-here`,
    `${first.category}/${first.slug}/more`,
    '../food/x',
    ['food', first.slug],
  ]) {
    assert.equal(exampleFrom(value), undefined, String(value));
  }
});

test('no example starts the usual way, with the layout they picked', () => {
  assert.deepEqual(siteStart('Sam Rivera'), {
    blocks: starterBlocks('Sam Rivera'),
  });
  assert.deepEqual(siteStart('Sam Rivera', undefined, 'video'), {
    blocks: starterBlocks('Sam Rivera', 'video'),
  });
});

test('an example starts with its sections and theme, and none of its words', () => {
  for (const example of EXAMPLES) {
    const start = siteStart('Sam Rivera', example);
    assert.deepEqual(
      start.blocks.map((block) => block.type),
      example.blocks.map((block) => block.type),
      example.slug
    );
    assert.equal(start.blocks[0].props.name, 'Sam Rivera');
    assert.ok(start.theme?.colors?.accent, example.slug);
    assert.deepEqual(exampleIssues({ blocks: start.blocks }), [], example.slug);
    const saved = JSON.stringify(start.blocks);
    assert.ok(!saved.includes(example.name), example.slug);
    assert.ok(!saved.includes(example.tagline), example.slug);
    assert.ok(!saved.includes('example.com'), example.slug);
    assert.ok(!saved.includes('/examples/'), example.slug);
  }
});

test('a block is named in plain words', () => {
  assert.equal(blockName('creator-header'), 'Creator header');
  assert.equal(blockName('faq-list'), 'FAQ list');
});
