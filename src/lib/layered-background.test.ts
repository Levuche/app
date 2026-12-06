// A page background of several layers (C10): dots over a glow from one
// corner, glows from two corners, a pattern over a dimmed picture. Read
// back safely from a saved theme, kept readable on every look, and a page
// saved before stays as it was. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const {
  DESIGN_SCHEMES,
  designLayers,
  designPageBackground,
  designTheme,
  lookDesign,
  PAGE_BACKGROUNDS,
  readDesign,
  withPageBackground,
  withPageLayers,
  withScheme,
} = await import('./design.ts');
const { designProblems, draftFiles } = await import('./publish.ts');
const { fileUrl } = await import('./files.ts');
const { appUrl } = await import('./site.ts');
const { pageBackgroundIssues, pageBackgroundProps, SITE_LOOK_NAMES } =
  await import('@levuche/ui');

const DOTS_AND_GLOW = [
  { type: 'pattern', pattern: 'dots', color: 'text', opacity: 10 },
  {
    type: 'glow',
    ownColor: '#f4a582',
    corner: 'top-end',
    size: 120,
    strength: 30,
  },
] as const;

const PICTURE = fileUrl(appUrl, '0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10');

test('a saved list of layers is read back as the page draws it', () => {
  const design = readDesign({
    colors: { bg: '#f6f0e6' },
    background: { type: 'layers', layers: DOTS_AND_GLOW },
  });
  assert.equal(design.background?.type, 'layers');
  assert.deepEqual(
    designLayers(design)?.map((one) => one.type),
    ['pattern', 'glow']
  );
  assert.equal(designPageBackground(design), 'layers');
  const props = pageBackgroundProps(design.background);
  assert.equal(props['data-page-background'], 'layers');
  assert.match(
    String(props.style?.['--page-layers' as never]),
    /radial-gradient/
  );
});

test('unsafe colours and pictures from elsewhere are left out of the layers', () => {
  const design = readDesign({
    background: {
      type: 'layers',
      layers: [
        { type: 'glow', ownColor: 'red;background:url(https://x.example)' },
        { type: 'image', src: 'javascript:alert(1)' },
        { type: 'image', src: 'http://tracker.example/pixel.png' },
        { type: 'pattern', pattern: 'grid' },
      ],
    },
  });
  const layers = designLayers(design);
  assert.deepEqual(
    layers?.map((one) => one.type),
    ['glow', 'pattern']
  );
  assert.equal(
    layers?.[0]?.type === 'glow' ? layers[0].ownColor : 'none',
    undefined
  );
  // Nothing the page can draw: no background at all.
  assert.equal(
    readDesign({
      background: { type: 'layers', layers: [{ type: 'image', src: 'x' }] },
    }).background,
    undefined
  );
  assert.equal(
    readDesign({ background: { type: 'layers', layers: 'dots' } }).background,
    undefined
  );
});

test('the ready-made dots and a glow is readable on every look, light and dark', () => {
  assert.ok(PAGE_BACKGROUNDS.some((one) => one.id === 'dots-glow'));
  for (const name of SITE_LOOK_NAMES) {
    for (const { id } of DESIGN_SCHEMES) {
      const design = withPageBackground(
        withScheme(lookDesign(name), id),
        'dots-glow'
      );
      assert.equal(designPageBackground(design), 'dots-glow', `${name} ${id}`);
      assert.deepEqual(designProblems(design), [], `${name} ${id}`);
    }
  }
});

test('a creator’s own layers are made gentle enough to read words on', () => {
  for (const name of SITE_LOOK_NAMES) {
    for (const { id } of DESIGN_SCHEMES) {
      const design = withPageLayers(withScheme(lookDesign(name), id), [
        { type: 'glow', corner: 'top-start', strength: 40, size: 200 },
        { type: 'glow', corner: 'bottom-end', strength: 40, size: 200 },
        { type: 'image', src: PICTURE, dim: 20 },
      ]);
      assert.equal(designPageBackground(design), 'layers', `${name} ${id}`);
      assert.deepEqual(
        pageBackgroundIssues(designTheme(design)),
        [],
        `${name} ${id}`
      );
    }
  }
});

test('a list with nothing the page can draw leaves the design as it was', () => {
  const design = lookDesign('clean');
  assert.equal(withPageLayers(design, []), design);
  assert.equal(
    withPageLayers(design, [{ type: 'image', src: 'ftp://x' } as never]),
    design
  );
});

test('a picture among the layers is one the Publish screen looks for', () => {
  const design = withPageLayers({}, [
    { type: 'pattern', pattern: 'dots' },
    { type: 'image', src: PICTURE, dim: 70 },
  ]);
  const files = draftFiles({ theme: design, pages: [] } as never);
  assert.deepEqual(files, ['0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10']);
});

test('a page saved before keeps its background exactly', () => {
  for (const one of PAGE_BACKGROUNDS) {
    if (!one.background || one.background.type === 'layers') continue;
    const saved = { colors: { bg: '#ffffff' }, background: one.background };
    const read = readDesign(JSON.parse(JSON.stringify(saved)));
    assert.deepEqual(
      pageBackgroundProps(read.background),
      pageBackgroundProps(saved.background),
      one.id
    );
    assert.notEqual(designPageBackground(read), 'layers', one.id);
  }
  const picture = readDesign({
    background: { type: 'image', src: PICTURE, dim: 70 },
  });
  assert.equal(designPageBackground(picture), 'picture');
  assert.equal(designLayers(picture), undefined);
});
