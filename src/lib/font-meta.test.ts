// What an uploaded font says about itself (app#1146), read from the small
// fonts in src/test/fonts (made by scripts/make-test-fonts.py) in each kind
// of file. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib';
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

/** Where a TrueType file's table sits: its offset and length. */
function sfntTable(bytes: Uint8Array, tag: string) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < data.getUint16(4); i++) {
    const at = 12 + i * 16;
    if (String.fromCharCode(...bytes.subarray(at, at + 4)) === tag)
      return {
        offset: data.getUint32(at + 8),
        length: data.getUint32(at + 12),
      };
  }
  throw new Error(`no ${tag} table`);
}

test('a font whose tables are there but whose outlines are scrambled is broken', () => {
  // The stress test's file: every table in place, the shapes overwritten.
  // A browser refuses such a font, so the page would fall back unseen.
  for (const file of ['bold-italic.ttf', 'variable.ttf', 'scripts.ttf']) {
    assert.ok('info' in readFontInfo(font(file)), file);
    const scrambled = font(file);
    const glyf = sfntTable(scrambled, 'glyf');
    for (
      let at = glyf.offset + 16;
      at < glyf.offset + glyf.length - 16;
      at += 3
    )
      scrambled[at] ^= 0xa5;
    assert.deepEqual(readFontInfo(scrambled), { error: 'broken' }, file);
  }
  // A glyph that runs past the end of the glyf table.
  const long = font('bold-italic.ttf');
  const loca = sfntTable(long, 'loca');
  long.fill(0xff, loca.offset + loca.length - 2, loca.offset + loca.length);
  assert.deepEqual(readFontInfo(long), { error: 'broken' });
  // PostScript outlines (CFF) have no glyf table and are read as before.
  assert.ok('info' in readFontInfo(font('serif.otf')));
});

test('a WOFF2 font whose packed outlines don’t add up is broken', () => {
  const good = font('bold-italic.woff2');
  assert.ok('info' in readFontInfo(good));
  // The one Brotli stream sits at the end of the file, before at most
  // three bytes of padding: unpack it, change the packed glyf table's
  // glyph count, and pack it again.
  const data = new DataView(good.buffer, good.byteOffset, good.byteLength);
  const packed = data.getUint32(20);
  let start = -1;
  let stream: Uint8Array | null = null;
  for (let pad = 0; pad < 4 && !stream?.length; pad++) {
    try {
      start = good.length - pad - packed;
      stream = new Uint8Array(
        brotliDecompressSync(good.subarray(start, start + packed))
      );
    } catch {
      // Not the start of the stream.
    }
  }
  assert.ok(stream?.length && start > 0);
  // The packed glyf table opens with a reserved word and its options, then
  // the glyph count, which the font's maxp table also gives: find the
  // table by that, and make the two disagree.
  const ttf = font('bold-italic.ttf');
  const maxp = sfntTable(ttf, 'maxp');
  const glyphs = new DataView(ttf.buffer).getUint16(maxp.offset + 4);
  const view = new DataView(
    stream.buffer,
    stream.byteOffset,
    stream.byteLength
  );
  let found = -1;
  for (let at = 0; at + 36 < stream.length && found < 0; at++)
    if (
      view.getUint16(at) === 0 &&
      view.getUint16(at + 4) === glyphs &&
      view.getUint32(at + 8) === glyphs * 2
    )
      found = at;
  assert.ok(found >= 0, 'the packed glyf table is in the stream');
  const repack = (unpacked: Uint8Array) => {
    const again = new Uint8Array(brotliCompressSync(unpacked));
    const file = new Uint8Array(start + again.length);
    file.set(good.subarray(0, start));
    file.set(again, start);
    // The header says how long the file and its stream are.
    new DataView(file.buffer).setUint32(8, file.length);
    new DataView(file.buffer).setUint32(20, again.length);
    return file;
  };
  // Packed again unchanged, it still reads: only the count breaks it.
  assert.ok('info' in readFontInfo(repack(stream)));
  view.setUint16(found + 4, glyphs + 1);
  const bad = repack(stream);
  assert.deepEqual(readFontInfo(bad), { error: 'broken' });
});
