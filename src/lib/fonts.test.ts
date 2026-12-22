// Fonts creators upload (C11): what counts as a font file, and the
// addresses fonts are served at. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { cleanFontName, fontFace } = await import('./font-faces.ts');
const { readDesign } = await import('./design.ts');
const { fontUrl, isFontAddress, readFontFile, readFontFormat } =
  await import('./fonts.ts');
const { appUrl } = await import('./site.ts');
const { blockPanel } = await import('./blocks.ts');
const { FONT_CATALOGUE, SITE_FONTS } = await import('@levuche/ui');

const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
const be32 = (n: number) => [
  n >>> 24,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** An SFNT header (TrueType or OpenType) with `tables` table records. */
function sfnt(start: number[], tables = 2) {
  return new Uint8Array([
    ...start,
    ...be16(tables),
    ...new Array(6).fill(0),
    ...new Array(tables * 16).fill(1),
    ...new Array(16).fill(0),
  ]);
}

/** A WOFF or WOFF2 header that gives its own length. */
function woff(tag: string, length = 64, tables = 3) {
  const bytes = new Uint8Array(length);
  bytes.set([...text(tag), 0, 1, 0, 0, ...be32(length), ...be16(tables)]);
  return bytes;
}

const ID = '0f8b6c2e-6e8a-4c1b-9d55-1d2c3b4a5f60';

test('font files are known by their first bytes', () => {
  assert.equal(readFontFormat(woff('wOF2')), 'woff2');
  assert.equal(readFontFormat(woff('wOFF')), 'woff');
  assert.equal(readFontFormat(sfnt(be32(0x00010000))), 'truetype');
  assert.equal(readFontFormat(sfnt(text('true'))), 'truetype');
  assert.equal(readFontFormat(sfnt(text('OTTO'))), 'opentype');
});

test('anything else, or a broken header, is not a font', () => {
  const png = new Uint8Array(64);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const svg = new Uint8Array(
    text('<svg xmlns="http://www.w3.org/2000/svg">' + ' '.repeat(40))
  );
  for (const [name, bytes] of [
    ['png', png],
    ['svg', svg],
    ['empty', new Uint8Array()],
    ['too short', woff('wOF2', 64).subarray(0, 20)],
    // A WOFF2 whose header says it is longer or shorter than it is.
    [
      'wrong length',
      (() => {
        const bytes = woff('wOF2', 64);
        bytes.set(be32(99), 8);
        return bytes;
      })(),
    ],
    ['no tables', woff('wOFF', 64, 0)],
    ['a font file with no tables', sfnt(text('OTTO'), 0)],
    [
      'tables past the end',
      (() => {
        const bytes = sfnt(text('OTTO'), 2);
        bytes.set(be16(500), 4);
        return bytes;
      })(),
    ],
  ] as const)
    assert.equal(readFontFormat(bytes), null, name);
});

test('a font is served at its id and its kind’s ending, on the app', () => {
  assert.equal(
    fontUrl('https://app.levuche.com/', ID, 'woff2'),
    `https://app.levuche.com/fonts/${ID}.woff2`
  );
  assert.deepEqual(readFontFile(`${ID}.otf`), { id: ID, format: 'opentype' });
  assert.deepEqual(readFontFile(`${ID}.ttf`), { id: ID, format: 'truetype' });
  for (const name of [
    `${ID}.svg`,
    `${ID}.woff2.js`,
    `../${ID}.woff2`,
    `${ID.toUpperCase()}.woff2`,
    'font.woff2',
  ])
    assert.equal(readFontFile(name), null, name);
  assert.equal(isFontAddress(`${appUrl}/fonts/${ID}.woff2`), true);
  // On fonts.levuche.page (app#1148), under u/ only.
  assert.equal(isFontAddress(`https://fonts.levuche.page/u/${ID}.ttf`), true);
  for (const address of [
    `https://example.com/fonts/${ID}.woff2`,
    `${appUrl}/files/${ID}`,
    `${appUrl}/fonts/${ID}.woff2?x=1`,
    `${appUrl}/fonts/../${ID}.woff2`,
    `https://fonts.levuche.page/inter/${ID}.woff2`,
    `https://fonts.levuche.page/u/../${ID}.woff2`,
    `http://fonts.levuche.page/u/${ID}.woff2`,
    null,
  ])
    assert.equal(isFontAddress(address), false, String(address));
});

test('a font’s name is tidied, and refused when it could break CSS', () => {
  assert.equal(cleanFontName('  Inter   Tight '), 'Inter Tight');
  assert.equal(cleanFontName('Noto Sans Devanagari'), 'Noto Sans Devanagari');
  for (const name of [
    '',
    ' ',
    'A"}body{x',
    "A'",
    'A;',
    'A, serif',
    'x'.repeat(41),
    3,
  ])
    assert.equal(cleanFontName(name), null, String(name));
});

test('a kept file becomes a face with its weight and style', () => {
  assert.deepEqual(
    fontFace({ id: ID, format: 'woff2', family: 'Inter', weight: 'variable' }),
    {
      family: 'Inter',
      src: `${appUrl}/fonts/${ID}.woff2`,
      format: 'woff2',
      weight: 100,
      weightTo: 900,
      style: 'normal',
    }
  );
  const bold = fontFace({
    id: ID,
    format: 'truetype',
    family: 'Inter',
    weight: '700',
    italic: true,
  });
  assert.equal(bold.weight, 700);
  assert.equal(bold.weightTo, 700);
  assert.equal(bold.style, 'italic');
  // On fonts.levuche.page when the bucket keeps it there (app#1148), and a
  // design keeps it.
  const there = fontFace({
    id: ID,
    format: 'truetype',
    family: 'Inter',
    weight: '700',
    public: true,
  });
  assert.equal(there.src, `https://fonts.levuche.page/u/${ID}.ttf`);
  assert.deepEqual(readDesign({ fonts: [there] }).fonts, [there]);
});

test('a section picks its own heading font from the list, or keeps the page’s', () => {
  const field = blockPanel('text-block')?.look.find(
    (one) => one.name === 'headingFont'
  );
  assert.ok(field);
  assert.equal(field.type, 'choice');
  assert.equal(field.label, 'Heading font');
  assert.equal(field.default, undefined);
  // Device fonts as their lists, as saved before, then the free catalogue
  // as references (app#1138).
  assert.deepEqual(field.options, [
    ...SITE_FONTS.map((font) => font.stack),
    ...FONT_CATALOGUE.map((family) => `g:${family.id}`),
  ]);
  const labels = field.optionLabels as Record<string, string>;
  assert.equal(labels[SITE_FONTS[0].stack], SITE_FONTS[0].label);
  assert.equal(labels['g:inter'], 'Inter');
  // The section's own font for words is picked the same way.
  const font = blockPanel('text-block')?.look.find(
    (one) => one.name === 'font'
  );
  assert.ok(font);
  assert.equal(font.label, 'Font');
  assert.deepEqual(font.type === 'choice' && font.options, field.options);
});
