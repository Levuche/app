// Starting a new page from, or applying, one of levuche.com's example
// pages (#171, #580). Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { EXAMPLES, exampleIssues, exampleTheme } = await import('@levuche/ui');
const {
  SAMPLE_PICTURES_ORIGIN,
  blockName,
  exampleCopy,
  exampleFrom,
  exampleLook,
  exampleStartFrom,
  isExampleApply,
  siteStart,
} = await import('./example-start.ts');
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

test('an example starts as a copy of it: sections, sample words, pictures and look (#582)', () => {
  for (const example of EXAMPLES) {
    const start = siteStart('Sam Rivera', example);
    assert.deepEqual(
      start.blocks.map((block) => block.type),
      example.blocks.map((block) => block.type),
      example.slug
    );
    assert.equal(start.blocks[0].props.name, 'Sam Rivera');
    assert.ok(start.theme?.colors?.accent, example.slug);
    assert.equal(start.frame, 'column');
    assert.deepEqual(exampleIssues({ blocks: start.blocks }), [], example.slug);
    // Every other setting is the example's own, pictures from levuche.com.
    start.blocks.forEach((block, index) => {
      const own = example.blocks[index].props;
      for (const [key, value] of Object.entries(block.props)) {
        if (block.type === 'creator-header' && key === 'name') continue;
        const want = JSON.stringify(own[key]).replaceAll(
          '"/examples/',
          `"${SAMPLE_PICTURES_ORIGIN}/examples/`
        );
        assert.equal(JSON.stringify(value), want, `${example.slug} ${key}`);
      }
      assert.ok(!('verified' in block.props), example.slug);
    });
    const saved = JSON.stringify(start.blocks);
    assert.ok(!saved.includes('"/examples/'), example.slug);
  }
  // Sample pictures come from levuche.com, never the dev site.
  assert.equal(SAMPLE_PICTURES_ORIGIN, 'https://levuche.com');
  const withPictures = EXAMPLES.find((example) =>
    JSON.stringify(example.blocks).includes('/examples/')
  );
  assert.ok(withPictures);
  assert.ok(
    JSON.stringify(siteStart('Sam', withPictures).blocks).includes(
      'https://levuche.com/examples/'
    )
  );
});

test('an example’s look only keeps the usual first sections (#582)', () => {
  const [example] = EXAMPLES;
  const start = siteStart('Sam Rivera', example, 'video', 'look');
  assert.deepEqual(start.blocks, starterBlocks('Sam Rivera', 'video'));
  assert.deepEqual(start.theme, exampleTheme(example));
  assert.equal(start.frame, undefined);
  assert.equal(exampleStartFrom('look'), 'look');
  for (const value of ['copy', undefined, '', 'replace', ['look']])
    assert.equal(exampleStartFrom(value), 'copy', String(value));
});

test('applying an example’s look keeps what is the creator’s own (#581)', () => {
  const [example] = EXAMPLES;
  const current = {
    scheme: 'auto',
    colors: { bg: '#000000', accent: '#ff0000' },
    darkColors: { bg: '#111111' },
    textSize: 'large',
    entrance: 'rise',
    language: 'fr',
    customCss: '.x { color: red; }',
  };
  const look = exampleLook(example, current);
  const theme = exampleTheme(example);
  assert.equal(look.scheme, theme.scheme);
  assert.equal(look.colors?.accent, theme.colors?.accent);
  assert.equal(look.colors?.bg, theme.colors?.bg);
  assert.equal(look.darkColors, undefined);
  assert.equal(look.textSize, undefined);
  assert.equal(look.entrance, undefined);
  assert.equal(look.language, 'fr');
  assert.equal(look.customCss, '.x { color: red; }');
  assert.deepEqual(exampleLook(example), exampleLook(example, {}));
});

test('a copy keeps the page’s own header name, or the example’s without one', () => {
  const example = EXAMPLES.find(
    (one) => one.blocks[0].type === 'creator-header'
  );
  assert.ok(example);
  assert.equal(exampleCopy(example, 'Kabir')[0].props.name, 'Kabir');
  assert.equal(
    exampleCopy(example)[0].props.name,
    example.blocks[0].props.name
  );
  for (const how of ['replace', 'look', 'add']) assert.ok(isExampleApply(how));
  for (const how of ['copy', '', undefined, null])
    assert.ok(!isExampleApply(how));
});

test('a block is named in plain words', () => {
  assert.equal(blockName('creator-header'), 'Creator header');
  assert.equal(blockName('faq-list'), 'FAQ list');
});
