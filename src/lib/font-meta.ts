/*
 * What an uploaded font file says about itself (app#1146): its family and
 * style names, weight or weights, whether it's italic, its variable axes,
 * which scripts it covers and whether its maker lets it be used on a web
 * page. Read from the file's own tables, so a creator needn't type them:
 *
 * - `name`: the family (name 16, else 1) and style (17, else 2).
 * - `OS/2`: the weight class, the italic bit and `fsType`, the embedding
 *   rights. A font whose fsType says "restricted licence embedding" (or
 *   bitmaps only) can't be put on a web page, so it's refused.
 * - `fvar`: a variable font's axes; a `wght` axis gives its weights.
 * - `cmap`: which of the catalogue's scripts it has letters for.
 *
 * - `glyf`, `loca`, `maxp`: a TrueType font's outlines are walked once
 *   (checkOutlines), so a file whose tables are all there but whose
 *   shapes are scrambled is refused as broken: a browser would refuse to
 *   draw it, and the page would fall back without telling the creator.
 *   This is a sanity check, not the full one: the fonts checker's
 *   container runs OTS, the sanitiser browsers use (app#1145).
 *
 * TrueType and OpenType files are read as they are, WOFF files after
 * inflating each table, WOFF2 files after unpacking their one Brotli
 * stream (the tables read here are never transformed in WOFF2). Font
 * collections aren't taken. Plain functions on bytes, for the Worker, the
 * font processor's fallback (font-processing.ts) and tests.
 */
import { brotliDecompressSync, inflateSync } from 'node:zlib';
import type { FontFormat } from '@levuche/ui';
import { readFontFormat } from './fonts.ts';

/** One axis of a variable font, as its fvar table gives it. */
export type FontAxis = {
  tag: string;
  min: number;
  default: number;
  max: number;
};

/** The scripts the font catalogue knows, and a letter that shows each. */
const SCRIPT_LETTERS = {
  latin: [0x41, 0x61],
  'latin-ext': [0x100, 0x141],
  devanagari: [0x915, 0x928],
  gujarati: [0xa95, 0xaa8],
  bengali: [0x995, 0x9a8],
  tamil: [0xb95, 0xba8],
  arabic: [0x628, 0x645],
  // Hiragana a and the kanji for "day", which every Japanese font has.
  japanese: [0x3042, 0x65e5],
} as const;
export type FontScript = keyof typeof SCRIPT_LETTERS;

/** How the font's maker lets it be embedded, from OS/2 fsType. */
export type FontEmbedding =
  'installable' | 'restricted' | 'preview' | 'editable';

/** What a font file says about itself. */
export type FontInfo = {
  format: FontFormat;
  /** The family name, as the font gives it (tidied), or null if it has none. */
  family: string | null;
  /** The style name, such as "Bold Italic", or null. */
  style: string | null;
  /** The weight, or the range of weights of a variable font. */
  weight: { from: number; to: number };
  italic: boolean;
  axes: FontAxis[];
  scripts: FontScript[];
  embedding: FontEmbedding;
};

/** Why a file can't be read, or can't be used on a page. */
export type FontInfoError = 'wrong-type' | 'broken' | 'restricted';

/** The most a font's tables can come to once unpacked: 32 MB. */
const MAX_TABLE_BYTES = 32 * 1024 * 1024;

/** WOFF2's known table tags, by their index in the table directory. */
const WOFF2_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ',
  'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp',
  'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF',
  'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL',
  'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc',
  'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx',
  'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill',
]; // prettier-ignore

/** The tables this reads; the rest are skipped. */
const WANTED = new Set([
  'name',
  'OS/2',
  'head',
  'fvar',
  'cmap',
  'glyf',
  'loca',
  'maxp',
]);

/**
 * A WOFF2 file's glyf table as WOFF2 packs it (its "transformed" form):
 * kept under this name, as it isn't a glyf table until it's rebuilt.
 */
const PACKED_GLYF = 'glyf (woff2)';

class Broken extends Error {}

const ascii = (b: Uint8Array, i: number, n: number) =>
  String.fromCharCode(...b.subarray(i, i + n));

function view(bytes: Uint8Array) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const need = (at: number, n: number) => {
    if (at < 0 || at + n > bytes.length) throw new Broken();
  };
  return {
    u8: (at: number) => (need(at, 1), data.getUint8(at)),
    u16: (at: number) => (need(at, 2), data.getUint16(at)),
    i16: (at: number) => (need(at, 2), data.getInt16(at)),
    u32: (at: number) => (need(at, 4), data.getUint32(at)),
    fixed: (at: number) => (need(at, 4), data.getInt32(at) / 65536),
    need,
  };
}

/** The tables of a TrueType or OpenType file, by tag. */
function sfntTables(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = view(bytes);
  const count = v.u16(4);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    v.need(at, 16);
    const tag = ascii(bytes, at, 4);
    if (!WANTED.has(tag)) continue;
    const offset = v.u32(at + 8);
    const length = v.u32(at + 12);
    v.need(offset, length);
    tables.set(tag, bytes.subarray(offset, offset + length));
  }
  return tables;
}

/** The tables of a WOFF file, each inflated when it was compressed. */
function woffTables(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = view(bytes);
  if (ascii(bytes, 4, 4) === 'ttcf') throw new Broken();
  const count = v.u16(12);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < count; i++) {
    const at = 44 + i * 20;
    v.need(at, 20);
    const tag = ascii(bytes, at, 4);
    if (!WANTED.has(tag)) continue;
    const offset = v.u32(at + 4);
    const packed = v.u32(at + 8);
    const length = v.u32(at + 12);
    if (length > MAX_TABLE_BYTES || packed > length) throw new Broken();
    v.need(offset, packed);
    const raw = bytes.subarray(offset, offset + packed);
    const table =
      packed === length
        ? raw
        : new Uint8Array(inflateSync(raw, { maxOutputLength: length }));
    if (table.length !== length) throw new Broken();
    tables.set(tag, table);
  }
  return tables;
}

/** A WOFF2 UIntBase128 at `at`: its value and the bytes it took. */
function base128(v: ReturnType<typeof view>, at: number) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    const byte = v.u8(at + i);
    if (i === 0 && byte === 0x80) throw new Broken();
    if (value & 0xfe000000) throw new Broken();
    value = (value << 7) | (byte & 0x7f);
    if (!(byte & 0x80)) return { value: value >>> 0, size: i + 1 };
  }
  throw new Broken();
}

/** The tables of a WOFF2 file, cut from its one unpacked stream. */
function woff2Tables(bytes: Uint8Array): Map<string, Uint8Array> {
  const v = view(bytes);
  if (ascii(bytes, 4, 4) === 'ttcf') throw new Broken();
  const count = v.u16(12);
  const sfntSize = v.u32(16);
  const packed = v.u32(20);
  if (sfntSize > MAX_TABLE_BYTES) throw new Broken();
  const entries: { tag: string; length: number; transformed: boolean }[] = [];
  let at = 48;
  for (let i = 0; i < count; i++) {
    const flags = v.u8(at++);
    const known = flags & 0x3f;
    let tag: string;
    if (known === 63) {
      v.need(at, 4);
      tag = ascii(bytes, at, 4);
      at += 4;
    } else {
      tag = WOFF2_TAGS[known] ?? '';
      if (!tag) throw new Broken();
    }
    const version = flags >> 6;
    const original = base128(v, at);
    at += original.size;
    let length = original.value;
    // glyf and loca are transformed unless their version is 3; any other
    // table is transformed when its version isn't 0.
    const transformed =
      tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0;
    if (transformed) {
      const stored = base128(v, at);
      at += stored.size;
      length = stored.value;
    }
    entries.push({ tag, length, transformed });
  }
  v.need(at, packed);
  const total = entries.reduce((sum, one) => sum + one.length, 0);
  if (total > MAX_TABLE_BYTES) throw new Broken();
  let stream: Uint8Array;
  try {
    stream = new Uint8Array(
      brotliDecompressSync(bytes.subarray(at, at + packed), {
        maxOutputLength: total,
      })
    );
  } catch {
    throw new Broken();
  }
  if (stream.length < total) throw new Broken();
  const tables = new Map<string, Uint8Array>();
  let offset = 0;
  for (const { tag, length, transformed } of entries) {
    if (WANTED.has(tag))
      tables.set(
        tag === 'glyf' && transformed ? PACKED_GLYF : tag,
        stream.subarray(offset, offset + length)
      );
    offset += length;
  }
  return tables;
}

/**
 * One glyph of a glyf table, walked the way a browser reads it: a simple
 * glyph's contours end in rising order and its flags and coordinates fit
 * in its bytes; a composite glyph's parts do too. Throws when they don't.
 */
function checkGlyph(glyph: Uint8Array) {
  // Fewer than a header's bytes is padding some tools leave; nothing to read.
  if (glyph.length < 10) return;
  const v = view(glyph);
  const contours = v.i16(0);
  if (contours < -1) throw new Broken();
  if (contours === -1) {
    let at = 10;
    let flags: number;
    do {
      flags = v.u16(at);
      // The part's glyph, then its place as bytes or words.
      at += 4 + (flags & 0x0001 ? 4 : 2);
      // A scale, an x and y scale, or a two by two.
      if (flags & 0x0008) at += 2;
      else if (flags & 0x0040) at += 4;
      else if (flags & 0x0080) at += 8;
      v.need(at, 0);
    } while (flags & 0x0020);
    if (flags & 0x0100) v.need(at + 2, v.u16(at));
    return;
  }
  let last = -1;
  for (let i = 0; i < contours; i++) {
    const end = v.u16(10 + i * 2);
    if (end < last) throw new Broken();
    last = end;
  }
  const points = contours ? last + 1 : 0;
  let at = 10 + contours * 2;
  at += 2 + v.u16(at);
  let read = 0;
  let coordinates = 0;
  while (read < points) {
    const flag = v.u8(at++);
    const times = flag & 0x08 ? 1 + v.u8(at++) : 1;
    // Each coordinate is a byte, nothing (the same as the last) or a word.
    const x = flag & 0x02 ? 1 : flag & 0x10 ? 0 : 2;
    const y = flag & 0x04 ? 1 : flag & 0x20 ? 0 : 2;
    coordinates += times * (x + y);
    read += times;
  }
  if (read !== points) throw new Broken();
  v.need(at, coordinates);
}

/** A WOFF2 255UInt16 at `at`: its value and the bytes it took. */
function short255(v: ReturnType<typeof view>, at: number) {
  const code = v.u8(at);
  if (code === 253) return { value: v.u16(at + 1), size: 3 };
  if (code === 255) return { value: 253 + v.u8(at + 1), size: 2 };
  if (code === 254) return { value: 506 + v.u8(at + 1), size: 2 };
  return { value: code, size: 1 };
}

/**
 * A WOFF2 file's packed glyf table: its streams fit in it, it has as many
 * glyphs as the font says, and its simple glyphs' points come to the
 * flags it holds, one each. Throws when they don't.
 */
function checkPackedGlyf(packed: Uint8Array, glyphs: number) {
  const v = view(packed);
  if (v.u16(4) !== glyphs) throw new Broken();
  const sizes = [0, 1, 2, 3, 4, 5, 6].map((i) => v.u32(8 + i * 4));
  const [contourBytes, pointBytes, flagBytes] = sizes;
  if (36 + sizes.reduce((sum, size) => sum + size, 0) > packed.length)
    throw new Broken();
  if (contourBytes !== glyphs * 2) throw new Broken();
  const pointsAt = 36 + contourBytes;
  const pointsEnd = pointsAt + pointBytes;
  let at = pointsAt;
  let points = 0;
  for (let i = 0; i < glyphs; i++) {
    const contours = v.i16(36 + i * 2);
    if (contours < -1) throw new Broken();
    for (let c = 0; c < contours; c++) {
      if (at >= pointsEnd) throw new Broken();
      const read = short255(v, at);
      at += read.size;
      points += read.value;
    }
  }
  if (at > pointsEnd || points !== flagBytes) throw new Broken();
}

/**
 * Walks a TrueType font's outlines (a font with `glyf`): every glyph sits
 * inside the glyf table, in order, and reads as a glyph (checkGlyph), or
 * the packed form WOFF2 keeps adds up (checkPackedGlyf). A font with
 * PostScript outlines (`CFF `) has no glyf table and isn't walked.
 */
function checkOutlines(tables: Map<string, Uint8Array>) {
  const glyf = tables.get('glyf');
  const packed = tables.get(PACKED_GLYF);
  const loca = tables.get('loca');
  if (!glyf && !packed && !loca) return;
  const maxp = tables.get('maxp');
  const head = tables.get('head');
  if (!maxp || !head) throw new Broken();
  const glyphs = view(maxp).u16(4);
  if (packed) return checkPackedGlyf(packed, glyphs);
  if (!glyf || !loca) throw new Broken();
  const long = view(head).i16(50) === 1;
  const l = view(loca);
  let from = 0;
  for (let i = 0; i <= glyphs; i++) {
    const to = long ? l.u32(i * 4) : l.u16(i * 2) * 2;
    if (to < from || to > glyf.length) throw new Broken();
    if (i > 0 && to > from) checkGlyph(glyf.subarray(from, to));
    from = to;
  }
}

/** A name record's text: UTF-16 for Windows and Unicode, Latin-1 for Mac. */
function nameText(record: Uint8Array, platform: number): string {
  if (platform === 0 || platform === 3) {
    let text = '';
    for (let i = 0; i + 1 < record.length; i += 2)
      text += String.fromCharCode((record[i] << 8) | record[i + 1]);
    return text;
  }
  return String.fromCharCode(...record);
}

/** The best text for each name id: English Windows first, then any. */
function readNames(table: Uint8Array): Map<number, string> {
  const v = view(table);
  const count = v.u16(2);
  const strings = v.u16(4);
  const found = new Map<number, { text: string; rank: number }>();
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    const platform = v.u16(at);
    const encoding = v.u16(at + 2);
    const language = v.u16(at + 4);
    const id = v.u16(at + 6);
    const length = v.u16(at + 8);
    const offset = strings + v.u16(at + 10);
    if (offset + length > table.length) continue;
    // Windows Unicode English, then other Windows Unicode, then Mac Roman
    // English, then Unicode platform; symbol and other encodings are left.
    const rank =
      platform === 3 && (encoding === 1 || encoding === 10)
        ? language === 0x409
          ? 0
          : 1
        : platform === 1 && encoding === 0 && language === 0
          ? 2
          : platform === 0
            ? 3
            : -1;
    if (rank < 0) continue;
    const best = found.get(id);
    if (best && best.rank <= rank) continue;
    found.set(id, {
      text: nameText(table.subarray(offset, offset + length), platform),
      rank,
    });
  }
  return new Map([...found].map(([id, { text }]) => [id, text]));
}

/** A name as a page can use it: printable, single-spaced, up to 64 letters. */
function tidyName(text: string | undefined): string | null {
  if (!text) return null;
  // Control characters out, spaces single, and only what a CSS family name
  // can safely hold; anything else becomes a space.
  // Letters keep the marks that join them (a Hindi vowel sign, an accent
  // typed apart), put together where they can be.
  const tidy = text
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} \-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64)
    .trim();
  return tidy || null;
}

/** Whether a cmap subtable (format 4 or 12) maps `code` to a glyph. */
function cmapHas(table: Uint8Array, offset: number, code: number): boolean {
  const v = view(table);
  const format = v.u16(offset);
  if (format === 4) {
    if (code > 0xffff) return false;
    const segments = v.u16(offset + 6) / 2;
    const ends = offset + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    for (let i = 0; i < segments; i++) {
      const end = v.u16(ends + i * 2);
      if (code > end) continue;
      const start = v.u16(starts + i * 2);
      if (code < start) return false;
      const rangeOffset = v.u16(ranges + i * 2);
      if (rangeOffset === 0)
        return ((code + v.i16(deltas + i * 2)) & 0xffff) !== 0;
      const glyphAt = ranges + i * 2 + rangeOffset + (code - start) * 2;
      const glyph = v.u16(glyphAt);
      return glyph !== 0 && ((glyph + v.i16(deltas + i * 2)) & 0xffff) !== 0;
    }
    return false;
  }
  if (format === 12) {
    const groups = v.u32(offset + 12);
    for (let i = 0; i < groups; i++) {
      const at = offset + 16 + i * 12;
      const start = v.u32(at);
      const end = v.u32(at + 4);
      if (code >= start && code <= end)
        return v.u32(at + 8) + (code - start) !== 0;
    }
    return false;
  }
  return false;
}

/** The catalogue's scripts the font has letters for, from its cmap. */
function readScripts(table: Uint8Array | undefined): FontScript[] {
  if (!table) return [];
  const v = view(table);
  const count = v.u16(2);
  // The fullest Unicode subtable: format 12 if there is one, else format 4.
  let best: { offset: number; format: number } | null = null;
  for (let i = 0; i < count; i++) {
    const at = 4 + i * 8;
    const platform = v.u16(at);
    const encoding = v.u16(at + 2);
    const offset = v.u32(at + 4);
    if (!(
      platform === 0 ||
      (platform === 3 && (encoding === 1 || encoding === 10))
    ))
      continue;
    const format = v.u16(offset);
    if (format !== 4 && format !== 12) continue;
    if (!best || (format === 12 && best.format !== 12))
      best = { offset, format };
  }
  if (!best) return [];
  const offset = best.offset;
  return (Object.keys(SCRIPT_LETTERS) as FontScript[]).filter((script) =>
    SCRIPT_LETTERS[script].every((code) => cmapHas(table, offset, code))
  );
}

/** The embedding rights in fsType (OpenType spec, OS/2). */
function readEmbedding(fsType: number): FontEmbedding {
  // Bitmap-only embedding can't carry outlines, so it's as good as none.
  if (fsType & 0x0200) return 'restricted';
  // Bits 1 to 3: when more than one is set, the least strict counts.
  if (fsType & 0x0008) return 'editable';
  if (fsType & 0x0004) return 'preview';
  if (fsType & 0x0002) return 'restricted';
  return 'installable';
}

const clampWeight = (weight: number) =>
  Math.min(1000, Math.max(1, Math.round(weight)));

/**
 * What `bytes` says about itself, or why it can't be used: `wrong-type`
 * for anything that isn't a font file, `broken` for one whose tables can't
 * be read, `restricted` for one whose maker doesn't let it be embedded.
 */
export function readFontInfo(
  bytes: Uint8Array
): { info: FontInfo } | { error: FontInfoError; info?: FontInfo } {
  const format = readFontFormat(bytes);
  if (!format) return { error: 'wrong-type' };
  let tables: Map<string, Uint8Array>;
  try {
    tables =
      format === 'woff2'
        ? woff2Tables(bytes)
        : format === 'woff'
          ? woffTables(bytes)
          : sfntTables(bytes);
  } catch {
    return { error: 'broken' };
  }
  const name = tables.get('name');
  const os2 = tables.get('OS/2');
  const head = tables.get('head');
  if (!name || !os2 || !head || !tables.get('cmap')) return { error: 'broken' };
  try {
    checkOutlines(tables);
    const names = readNames(name);
    const o = view(os2);
    const h = view(head);
    let weight = { from: clampWeight(o.u16(4)), to: clampWeight(o.u16(4)) };
    const fsType = o.u16(8);
    const italic = !!(o.u16(62) & 0x01) || !!(h.u16(44) & 0x02);
    const axes: FontAxis[] = [];
    const fvar = tables.get('fvar');
    if (fvar) {
      const f = view(fvar);
      const start = f.u16(4);
      const count = f.u16(8);
      const size = f.u16(10);
      for (let i = 0; i < Math.min(count, 32); i++) {
        const at = start + i * size;
        f.need(at, 20);
        axes.push({
          tag: ascii(fvar, at, 4),
          min: f.fixed(at + 4),
          default: f.fixed(at + 8),
          max: f.fixed(at + 12),
        });
      }
      const wght = axes.find((axis) => axis.tag === 'wght');
      if (wght && wght.min <= wght.max)
        weight = { from: clampWeight(wght.min), to: clampWeight(wght.max) };
    }
    const info: FontInfo = {
      format,
      family: tidyName(names.get(16) ?? names.get(1)),
      style: tidyName(names.get(17) ?? names.get(2)),
      weight,
      italic,
      axes,
      scripts: readScripts(tables.get('cmap')),
      embedding: readEmbedding(fsType),
    };
    if (info.embedding === 'restricted') return { error: 'restricted', info };
    return { info };
  } catch {
    return { error: 'broken' };
  }
}
