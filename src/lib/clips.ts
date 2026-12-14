/*
 * Short video clips for a video background (app#999, ui#367): an MP4 or
 * WebM file of up to MAX_CLIP_BYTES and about MAX_CLIP_SECONDS, kept like
 * an uploaded picture (files.ts). The browser checks a clip before sending
 * it (clip-uploader.ts); everything is read again here from the bytes,
 * since the browser can be told anything.
 *
 * readClip reads the type, size and length from the file's own headers
 * without decoding a frame. cleanClip blanks the parts of a file that can
 * hold where and when it was filmed, or other text about it (an MP4's
 * udta, meta and uuid boxes, a WebM's Tags, Attachments, Title and date),
 * in place and at the same length, so nothing else in the file moves.
 *
 * Plain functions on bytes, so they run in tests and in the Worker alike.
 */
import type { VIDEO_BACKGROUND_TYPES } from '@levuche/ui';

/*
 * ui's limits for a video background (VIDEO_BACKGROUND_TYPES and the
 * MAX_VIDEO_BACKGROUND_ ones), written out here so files.ts, and the tests
 * that load it, don't need ui at run time. clips.test.ts checks they match.
 */

export type ClipType = (typeof VIDEO_BACKGROUND_TYPES)[number];

export const CLIP_TYPES: readonly ClipType[] = ['video/mp4', 'video/webm'];

export const isClipType = (type: unknown): type is ClipType =>
  (CLIP_TYPES as readonly unknown[]).includes(type);

/** The most one clip can be. */
export const MAX_CLIP_BYTES = 8 * 1024 * 1024;

/** How long a clip can be, as the editor says it. */
export const MAX_CLIP_SECONDS = 15;

/**
 * How long a clip may really be: a little over, since a phone's "15
 * second" clip is often a few frames longer.
 */
export const CLIP_SECONDS_ALLOWED = MAX_CLIP_SECONDS + 0.5;

export interface ClipInfo {
  type: ClipType;
  width: number;
  height: number;
  /** How long it plays, in seconds. */
  seconds: number;
}

/** The type the first bytes say, or null for anything else. */
export function clipTypeOf(bytes: Uint8Array): ClipType | null {
  if (bytes.length >= 12 && fourcc(bytes, 4) === 'ftyp') {
    // A QuickTime movie (.mov) starts the same way, but browsers don't all
    // play it; it's saved again as MP4 instead.
    return fourcc(bytes, 8) === 'qt  ' ? null : 'video/mp4';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return 'video/webm';
  return null;
}

/**
 * The clip's type, picture size and length, read from its headers. Null
 * when it isn't an MP4 or WebM file, or any of these can't be read: a
 * file with no length written in it (a recording saved as it was made)
 * can't be checked, so it isn't taken.
 */
export function readClip(bytes: Uint8Array): ClipInfo | null {
  const type = clipTypeOf(bytes);
  if (type === 'video/mp4') return readMp4(bytes);
  if (type === 'video/webm') return readWebm(bytes);
  return null;
}

/**
 * A copy of the clip with its text and place data blanked, the same
 * length as before. Null when the file can't be read through to its end,
 * so nothing unread is kept.
 */
export function cleanClip(
  bytes: Uint8Array,
  type: ClipType
): Uint8Array | null {
  const copy = bytes.slice();
  return (type === 'video/mp4' ? cleanMp4(copy) : cleanWebm(copy))
    ? copy
    : null;
}

/* ---------------------------------------------------------------- MP4 */

const fourcc = (bytes: Uint8Array, at: number) =>
  String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);

const view = (bytes: Uint8Array) =>
  new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

interface Box {
  type: string;
  /** Where the box starts. */
  start: number;
  /** Where its contents start, after the header. */
  body: number;
  /** Where it ends. */
  end: number;
}

/**
 * The boxes between `from` and `to`, in order, or null when one runs past
 * the end or is too short to be a box.
 */
function boxes(bytes: Uint8Array, from: number, to: number): Box[] | null {
  const data = view(bytes);
  const found: Box[] = [];
  let at = from;
  while (at < to) {
    if (to - at < 8) return null;
    let size = data.getUint32(at);
    let header = 8;
    if (size === 1) {
      if (to - at < 16) return null;
      const big = data.getBigUint64(at + 8);
      if (big > BigInt(to - at)) return null;
      size = Number(big);
      header = 16;
    } else if (size === 0) {
      size = to - at;
    }
    if (size < header || at + size > to) return null;
    found.push({
      type: fourcc(bytes, at + 4),
      start: at,
      body: at + header,
      end: at + size,
    });
    at += size;
  }
  return found;
}

const child = (list: Box[] | null, type: string) =>
  list?.find((box) => box.type === type) ?? null;

const inside = (bytes: Uint8Array, box: Box | null) =>
  box ? boxes(bytes, box.body, box.end) : null;

/** A 64-bit count, as a number, or Infinity when it's too big for one. */
const big = (data: DataView, at: number) => {
  const value = data.getBigUint64(at);
  return value > BigInt(Number.MAX_SAFE_INTEGER) ? Infinity : Number(value);
};

function readMp4(bytes: Uint8Array): ClipInfo | null {
  const top = boxes(bytes, 0, bytes.length);
  const moov = child(top, 'moov');
  if (!top || !moov || !child(top, 'mdat')) return null;
  const parts = inside(bytes, moov);
  const mvhd = child(parts, 'mvhd');
  if (!parts || !mvhd) return null;
  const data = view(bytes);

  const version = bytes[mvhd.body];
  const need = version === 1 ? 32 : 20;
  if (mvhd.end - mvhd.body < need) return null;
  const timescale = data.getUint32(mvhd.body + (version === 1 ? 20 : 12));
  let duration =
    version === 1 ? big(data, mvhd.body + 24) : data.getUint32(mvhd.body + 16);
  // A fragmented file may leave the movie's length blank, or all ones, and
  // give it in mvex/mehd instead.
  if (duration === 0 || duration === 0xffffffff || duration === Infinity) {
    const mehd = child(inside(bytes, child(parts, 'mvex')), 'mehd');
    duration = 0;
    if (mehd && mehd.end - mehd.body >= 8) {
      duration =
        bytes[mehd.body] === 1 && mehd.end - mehd.body >= 12
          ? big(data, mehd.body + 4)
          : data.getUint32(mehd.body + 4);
    }
  }
  if (!timescale || !duration || !Number.isFinite(duration)) return null;

  for (const trak of parts.filter((box) => box.type === 'trak')) {
    const pieces = inside(bytes, trak);
    const tkhd = child(pieces, 'tkhd');
    const hdlr = child(inside(bytes, child(pieces, 'mdia')), 'hdlr');
    if (!tkhd || !hdlr || hdlr.end - hdlr.body < 12) continue;
    if (fourcc(bytes, hdlr.body + 8) !== 'vide') continue;
    const at = tkhd.body + (bytes[tkhd.body] === 1 ? 88 : 76);
    if (tkhd.end < at + 8) return null;
    const width = data.getUint32(at) >>> 16;
    const height = data.getUint32(at + 4) >>> 16;
    if (width < 1 || height < 1) return null;
    return {
      type: 'video/mp4',
      width,
      height,
      seconds: duration / timescale,
    };
  }
  return null;
}

/** Boxes that hold text about a file, not the film itself. */
const MP4_NOTES = new Set(['udta', 'meta', 'uuid', 'XMP_']);

/** A box made into padding: renamed `free`, its contents zeroed. */
function blankBox(bytes: Uint8Array, box: Box) {
  bytes.set([0x66, 0x72, 0x65, 0x65], box.start + 4);
  bytes.fill(0, box.body, box.end);
}

function cleanMp4(bytes: Uint8Array): boolean {
  const top = boxes(bytes, 0, bytes.length);
  if (!top) return false;
  const blankIn = (list: Box[]) => {
    for (const box of list) if (MP4_NOTES.has(box.type)) blankBox(bytes, box);
  };
  blankIn(top);
  for (const moov of top.filter((box) => box.type === 'moov')) {
    const parts = inside(bytes, moov);
    if (!parts) return false;
    blankIn(parts);
    for (const trak of parts.filter((box) => box.type === 'trak')) {
      const pieces = inside(bytes, trak);
      if (!pieces) return false;
      blankIn(pieces);
      // A track's media box can carry a language name and handler text
      // only, so it stays; its own udta, if any, goes.
      const mdia = inside(bytes, child(pieces, 'mdia'));
      if (mdia) blankIn(mdia);
    }
  }
  return true;
}

/* --------------------------------------------------------------- WebM */

const EBML = 0x1a45dfa3;
const DOC_TYPE = 0x4282;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const TIMECODE_SCALE = 0x2ad7b1;
const DURATION = 0x4489;
const TITLE = 0x7ba9;
const DATE_UTC = 0x4461;
const TRACKS = 0x1654ae6b;
const TRACK_ENTRY = 0xae;
const TRACK_TYPE = 0x83;
const VIDEO = 0xe0;
const PIXEL_WIDTH = 0xb0;
const PIXEL_HEIGHT = 0xba;
const TAGS = 0x1254c367;
const ATTACHMENTS = 0x1941a469;

interface Element {
  id: number;
  start: number;
  body: number;
  /** Where it ends; null for a size left unknown. */
  end: number | null;
}

/** A variable-length number at `at`: its value and length, or null. */
function vint(bytes: Uint8Array, at: number, keepMarker: boolean) {
  const first = bytes[at];
  if (first === undefined || first === 0) return null;
  const length = Math.clz32(first) - 23;
  if (at + length > bytes.length) return null;
  let value = keepMarker ? first : first & (0xff >> length);
  let allOnes = (first & (0xff >> length)) === 0xff >> length;
  for (let n = 1; n < length; n++) {
    value = value * 256 + bytes[at + n];
    if (bytes[at + n] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: !keepMarker && allOnes };
}

/** The element at `at`, or null when its header can't be read. */
function element(bytes: Uint8Array, at: number, to: number): Element | null {
  const id = vint(bytes, at, true);
  if (!id || id.length > 4) return null;
  const size = vint(bytes, at + id.length, false);
  if (!size) return null;
  const body = at + id.length + size.length;
  if (size.unknown) return { id: id.value, start: at, body, end: null };
  const end = body + size.value;
  if (end > to) return null;
  return { id: id.value, start: at, body, end };
}

/**
 * The elements between `from` and `to`, or null when one can't be read or
 * has no size written, so the rest can't be found.
 */
function elements(
  bytes: Uint8Array,
  from: number,
  to: number
): Element[] | null {
  const found: Element[] = [];
  let at = from;
  while (at < to) {
    const one = element(bytes, at, to);
    if (!one || one.end === null) return null;
    found.push(one);
    at = one.end;
  }
  return found;
}

const unsigned = (bytes: Uint8Array, one: Element | undefined) => {
  if (!one || one.end === null || one.end - one.body > 6) return null;
  let value = 0;
  for (let at = one.body; at < one.end; at++) value = value * 256 + bytes[at];
  return value;
};

const float = (bytes: Uint8Array, one: Element | undefined) => {
  if (!one || one.end === null) return null;
  const data = view(bytes);
  if (one.end - one.body === 4) return data.getFloat32(one.body);
  if (one.end - one.body === 8) return data.getFloat64(one.body);
  return null;
};

const find = (list: Element[] | null, id: number) =>
  list?.find((one) => one.id === id);

/** The segment's own elements, or null for a file that isn't a WebM. */
function webmParts(bytes: Uint8Array) {
  const head = element(bytes, 0, bytes.length);
  if (!head || head.id !== EBML || head.end === null) return null;
  const docType = find(elements(bytes, head.body, head.end), DOC_TYPE);
  if (!docType || docType.end === null) return null;
  const name = String.fromCharCode(
    ...bytes.subarray(docType.body, docType.end)
  ).replace(/\0+$/, '');
  if (name !== 'webm') return null;
  const segment = element(bytes, head.end, bytes.length);
  if (!segment || segment.id !== SEGMENT) return null;
  return elements(bytes, segment.body, segment.end ?? bytes.length);
}

function readWebm(bytes: Uint8Array): ClipInfo | null {
  const parts = webmParts(bytes);
  const info = find(parts, INFO);
  const tracks = find(parts, TRACKS);
  if (!parts || !info?.end || !tracks?.end) return null;

  const infoParts = elements(bytes, info.body, info.end);
  const scale = unsigned(bytes, find(infoParts, TIMECODE_SCALE)) ?? 1_000_000;
  const length = float(bytes, find(infoParts, DURATION));
  if (!length || !Number.isFinite(length) || length <= 0 || !scale) return null;

  for (const entry of elements(bytes, tracks.body, tracks.end) ?? []) {
    if (entry.id !== TRACK_ENTRY || entry.end === null) continue;
    const fields = elements(bytes, entry.body, entry.end);
    if (unsigned(bytes, find(fields, TRACK_TYPE)) !== 1) continue;
    const video = find(fields, VIDEO);
    if (!video?.end) return null;
    const sizes = elements(bytes, video.body, video.end);
    const width = unsigned(bytes, find(sizes, PIXEL_WIDTH)) ?? 0;
    const height = unsigned(bytes, find(sizes, PIXEL_HEIGHT)) ?? 0;
    if (width < 1 || height < 1) return null;
    return {
      type: 'video/webm',
      width,
      height,
      seconds: (length * scale) / 1e9,
    };
  }
  return null;
}

/**
 * An element made into padding (an EBML Void), the same length as before,
 * its contents zeroed.
 */
function voidElement(bytes: Uint8Array, one: Element) {
  const total = (one.end as number) - one.start;
  const sizeLength = Math.min(8, total - 1);
  const size = total - 1 - sizeLength;
  bytes.fill(0, one.start, one.start + total);
  bytes[one.start] = 0xec;
  // The size, with its length marker, in `sizeLength` bytes.
  let rest = size;
  for (let n = sizeLength - 1; n >= 0; n--) {
    bytes[one.start + 1 + n] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  bytes[one.start + 1] |= 0x80 >> (sizeLength - 1);
}

function cleanWebm(bytes: Uint8Array): boolean {
  const parts = webmParts(bytes);
  if (!parts) return false;
  for (const one of parts) {
    if (one.id === TAGS || one.id === ATTACHMENTS) voidElement(bytes, one);
    if (one.id === INFO && one.end !== null) {
      const fields = elements(bytes, one.body, one.end);
      if (!fields) return false;
      for (const field of fields)
        if (field.id === TITLE || field.id === DATE_UTC)
          voidElement(bytes, field);
    }
  }
  return true;
}
