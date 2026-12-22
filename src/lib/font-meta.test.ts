// What an uploaded font says about itself (app#1146), read from the small
// fonts in src/test/fonts (made by scripts/make-test-fonts.py) in each kind
// of file. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { readFontInfo } = await import('./font-meta.ts');

const font = (name: string) =>
  new Uint8Array(
    readFileSync(new URL(`../test/fonts/${name}`, import.meta.url))
  );

test('a font’s name, weight and style are read from TTF, WOFF and WOFF2 alike', () => {
  for (const [file, format] of [
    ['bold-italic.ttf', 'truetype'],
    ['bold-italic.woff', 'woff'],
    ['bold-italic.woff2', 'woff2'],
  ] as const)
    assert.deepEqual(readFontInfo(font(file)), {
      info: {
        format,
        family: 'Test Sans',
        style: 'Bold Italic',
        weight: { from: 700, to: 700 },
        italic: true,
        axes: [],
        scripts: ['latin', 'latin-ext'],
        embedding: 'installable',
      },
    });
});

test('an OpenType (CFF) font is read as one, and as WOFF2', () => {
  for (const file of ['serif.otf', 'serif.woff2']) {
    const read = readFontInfo(font(file));
    assert.ok('info' in read && !('error' in read), file);
    assert.equal(read.info.family, 'Test Serif');
    assert.equal(read.info.italic, false);
    assert.deepEqual(read.info.weight, { from: 400, to: 400 });
    // Editable embedding is fine for a web page.
    assert.equal(read.info.embedding, 'editable');
  }
  assert.equal(
    (readFontInfo(font('serif.otf')) as { info: { format: string } }).info
      .format,
    'opentype'
  );
});

test('a variable font gives its axes, and its weights from wght', () => {
  for (const file of ['variable.ttf', 'variable.woff2']) {
    const read = readFontInfo(font(file));
    assert.ok('info' in read && !('error' in read), file);
    assert.deepEqual(read.info.weight, { from: 100, to: 900 });
    assert.deepEqual(read.info.axes, [
      { tag: 'wght', min: 100, default: 400, max: 900 },
      { tag: 'wdth', min: 75, default: 100, max: 125 },
    ]);
    assert.deepEqual(read.info.scripts, ['latin', 'devanagari']);
  }
});

test('every catalogue script is found in an uploaded font (#1153)', () => {
  const read = readFontInfo(font('scripts.ttf'));
  assert.ok('info' in read && !('error' in read));
  assert.deepEqual(read.info.scripts, [
    'latin',
    'gujarati',
    'bengali',
    'tamil',
    'arabic',
    'japanese',
  ]);
});

test('a font whose maker doesn’t let it be embedded is refused; preview is fine', () => {
  const locked = readFontInfo(font('restricted.ttf'));
  assert.ok('error' in locked);
  assert.equal(locked.error, 'restricted');
  assert.equal(locked.info?.family, 'Test Locked');
  const preview = readFontInfo(font('preview.ttf'));
  assert.ok(!('error' in preview));
  assert.equal(preview.info.embedding, 'preview');
});

test('anything else is the wrong type, and a cut or damaged font is broken', () => {
  assert.deepEqual(
    readFontInfo(new TextEncoder().encode('<svg/>'.repeat(20))),
    {
      error: 'wrong-type',
    }
  );
  assert.deepEqual(readFontInfo(new Uint8Array(10)), { error: 'wrong-type' });
  // The header is there, but the tables it points to aren't.
  assert.deepEqual(readFontInfo(font('bold-italic.ttf').slice(0, 300)), {
    error: 'broken',
  });
  // A WOFF2 file whose Brotli stream is noise.
  const noisy = font('bold-italic.woff2');
  for (let i = noisy.length - 60; i < noisy.length; i++) noisy[i] ^= 0x5a;
  assert.deepEqual(readFontInfo(noisy), { error: 'broken' });
  // A WOFF file of a font collection isn't taken.
  const collection = font('bold-italic.woff');
  collection.set(new TextEncoder().encode('ttcf'), 4);
  assert.deepEqual(readFontInfo(collection), { error: 'broken' });
});
