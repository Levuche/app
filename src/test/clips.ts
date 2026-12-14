/*
 * Small MP4 and WebM files built byte by byte for tests (clips.ts,
 * files.ts, app#999): just the headers a clip is read by, a place written
 * in each, and a few bytes standing in for the film.
 */

const be32 = (n: number) => [
  n >>> 24,
  (n >> 16) & 0xff,
  (n >> 8) & 0xff,
  n & 0xff,
];
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** An MP4 box of `type` holding `body`. */
const box = (type: string, ...body: number[][]) => {
  const inside = body.flat();
  return [...be32(8 + inside.length), ...text(type), ...inside];
};

/** Where an MP4 written by mp4() keeps its place. */
export const MP4_PLACE = '+51.5074-000.1278/';

/** A WebM written by webm() keeps this in its tags. */
export const WEBM_PLACE = 'LOCATION +51.5074-000.1278';

/**
 * An MP4 clip `width` by `height`, `seconds` long, with a place in its
 * udta box and `padding` bytes of film.
 */
export function mp4({
  width = 640,
  height = 360,
  seconds = 6,
  padding = 64,
  brand = 'isom',
} = {}) {
  const timescale = 1000;
  const mvhd = box(
    'mvhd',
    [0, 0, 0, 0],
    be32(0),
    be32(0),
    be32(timescale),
    be32(Math.round(seconds * timescale)),
    new Array(80).fill(0)
  );
  const tkhd = box(
    'tkhd',
    [0, 0, 0, 3],
    new Array(72).fill(0),
    be32(width << 16),
    be32(height << 16)
  );
  const hdlr = box(
    'hdlr',
    [0, 0, 0, 0],
    be32(0),
    text('vide'),
    new Array(12).fill(0),
    text('Video\0')
  );
  const udta = box('udta', box('©xyz', text(MP4_PLACE)));
  const trak = box('trak', tkhd, box('mdia', hdlr));
  return new Uint8Array([
    ...box('ftyp', text(brand), be32(0), text('isommp41')),
    ...box('moov', mvhd, trak, udta),
    ...box('mdat', new Array(padding).fill(7)),
  ]);
}

/** An EBML element: its id's bytes, then its size and body. */
const el = (id: number[], ...body: number[][]) => {
  const inside = body.flat();
  // An 8-byte size, as some muxers write, so blanking can't grow it.
  const size = [0x01, 0, 0, ...be32(0), 0];
  let rest = inside.length;
  for (let n = 7; n >= 1; n--) {
    size[n] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  size[0] = 0x01;
  return [...id, ...size, ...inside];
};

const float64 = (value: number) => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setFloat64(0, value);
  return [...bytes];
};

/** A WebM clip `width` by `height`, `seconds` long, with a place in its tags. */
export function webm({
  width = 640,
  height = 360,
  seconds = 6,
  docType = 'webm',
  withDuration = true,
} = {}) {
  const info = el(
    [0x15, 0x49, 0xa9, 0x66],
    el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]),
    withDuration ? el([0x44, 0x89], float64(seconds * 1000)) : [],
    el([0x7b, 0xa9], text('Holiday at home')),
    el([0x44, 0x61], new Array(8).fill(1))
  );
  const tracks = el(
    [0x16, 0x54, 0xae, 0x6b],
    el(
      [0xae],
      el([0x83], [1]),
      el(
        [0xe0],
        el([0xb0], [width >> 8, width & 0xff]),
        el([0xba], [height >> 8, height & 0xff])
      )
    )
  );
  const cluster = el(
    [0x1f, 0x43, 0xb6, 0x75],
    el([0xe7], [0]),
    new Array(32).fill(7)
  );
  const tags = el([0x12, 0x54, 0xc3, 0x67], el([0x73, 0x73], text(WEBM_PLACE)));
  return new Uint8Array([
    ...el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], text(docType))),
    ...el([0x18, 0x53, 0x80, 0x67], info, tracks, cluster, tags),
  ]);
}

/** Whether `bytes` hold `words` anywhere. */
export const holds = (bytes: Uint8Array, words: string) =>
  new TextDecoder('latin1').decode(bytes).includes(words);
