// Starting a new page from, or applying, one of levuche.com's example
// pages (#171, #580). Run
// with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  COLUMN_EXAMPLES,
  EXAMPLES,
  EXAMPLE_THEMES,
  exampleIssues,
  exampleTheme,
} = await import('@levuche/ui');
const {
  SAMPLE_PICTURES_ORIGIN,
  blockName,
  exampleArrangement,
  exampleCopy,
  exampleCopyTheme,
  exampleFrom,
  exampleLook,
  exampleStartFrom,
  exampleThemeOn,
  isExampleApply,
  siteStart,
} = await import('./example-start.ts');
const { starterBlocks } = await import('./starter.ts');
const { lookDesign, withLook } = await import('./design.ts');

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
    assert.equal(start.frame, example.grid ? 'beside' : 'column');
    assert.equal(start.copied, example);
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

test('a page of tiles is copied with its arrangement and even rows (#536)', () => {
  const tiles = EXAMPLES.filter((example) => example.grid);
  // 20 pages of tiles, and ui's five pages in columns (Levuche/ui#510).
  assert.equal(tiles.length, 25);
  for (const example of tiles) {
    const start = siteStart('Sam Rivera', example);
    assert.equal((start.theme as { rows?: string }).rows, 'even', example.slug);
    assert.equal(exampleCopyTheme(example).rows, 'even');
    const blocks = start.blocks.map((block, at) => ({
      id: `b${at}`,
      ...block,
    }));
    const arranged = exampleArrangement(example, blocks);
    assert.ok(arranged, example.slug);
    for (const screen of ['phone', 'tablet', 'desktop'] as const) {
      // Every section keeps the place levuche.com draws it at: the grid's
      // places already fit each kind's limits and don't overlap.
      assert.deepEqual(
        [...arranged[screen]].sort((a, b) =>
          a.i.localeCompare(b.i, 'en', { numeric: true })
        ),
        example.grid![screen].map((place, at) => ({ i: `b${at}`, ...place })),
        `${example.slug} ${screen}`
      );
    }
    // Sections that aren't the example's, one for one, get no arrangement.
    assert.equal(exampleArrangement(example, blocks.slice(1)), undefined);
  }
});

test('a page in columns starts from levuche.com with its own columns on each screen (Levuche/ui#510)', () => {
  const pages = Object.values(COLUMN_EXAMPLES).flat();
  assert.equal(pages.length, 5);
  for (const page of pages) {
    const example = exampleFrom(`${page.category}/${page.slug}`);
    assert.ok(example, page.slug);
    assert.equal(example.slug, page.slug);
    const start = siteStart('Sam Rivera', example);
    const blocks = start.blocks.map((block, at) => ({
      id: `b${at}`,
      ...block,
    }));
    const arranged = exampleArrangement(example, blocks);
    assert.ok(arranged, page.slug);
    // A different arrangement on a computer than on a phone.
    assert.notDeepEqual(arranged.desktop, arranged.phone, page.slug);
  }
});

test('an example without a grid has no arrangement and keeps auto rows', () => {
  const plain = EXAMPLES.find((example) => !example.grid)!;
  assert.equal(exampleArrangement(plain, []), undefined);
  assert.equal(exampleCopyTheme(plain).rows, undefined);
  assert.equal(siteStart('Sam', plain).frame, 'column');
});

test('a page with an example’s theme and no look names that theme (#701)', () => {
  // Every theme is told from the others, as a look or as a copy.
  for (const theme of EXAMPLE_THEMES) {
    const example = { theme: theme.id };
    assert.equal(exampleThemeOn(exampleLook(example))?.id, theme.id, theme.id);
    assert.equal(
      exampleThemeOn(exampleCopyTheme(example))?.id,
      theme.id,
      theme.id
    );
  }
  // A page with one of the six looks, or no design yet, has no example theme.
  assert.equal(exampleThemeOn({}), null);
  assert.equal(exampleThemeOn(lookDesign('terminal')), null);
  const [first] = EXAMPLE_THEMES;
  const started = exampleLook({ theme: first.id });
  assert.equal(exampleThemeOn(withLook(started, 'night')), null);
  // Their own main colours over the theme's are no longer the theme.
  assert.equal(
    exampleThemeOn({
      ...started,
      colors: { ...started.colors, bg: '#123456', accent: '#654321' },
    }),
    null
  );
});
