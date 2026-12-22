/*
 * Fonts creators upload for their pages (C11): what's accepted, how big,
 * and where each is served. Only font files are kept, read from their first
 * bytes rather than from the name or type the browser gives, and each is
 * served from the app's own storage at /fonts/<id>.<ending>
 * (src/app/fonts/[file]/route.ts), never from another site.
 *
 * Plain functions on bytes and words, so they run in the Worker and in tests,
 * with nothing from @levuche/ui but its types (font-faces.ts has the rest).
 */
import type { FontFormat } from '@levuche/ui';
import { CATALOGUE_FONT_ORIGIN } from './font-origin.ts';
import { appUrl } from './site.ts';

/** The most one font file can be: enough for a variable font of a script. */
export const MAX_FONT_BYTES = 2 * 1024 * 1024;

/**
 * The most font families a page keeps (app#1147), as @levuche/ui's
 * MAX_FONT_FAMILIES. The 21st is refused with a way to contact us.
 */
export const MAX_SITE_FONT_FAMILIES = 20;

/**
 * The most font files a site keeps, used or waiting to be removed: four
 * styles of each family, as @levuche/ui's MAX_FONT_FACES.
 */
export const MAX_SITE_FONTS = MAX_SITE_FONT_FAMILIES * 4;

/**
 * The most a font file can be when it's sent (app#1144), before it's made
 * smaller: a desktop TTF or OTF is often several megabytes.
 */
export const MAX_FONT_UPLOAD_BYTES = 10 * 1024 * 1024;

/** The most fonts a page can upload in an hour (app#1147), against abuse. */
export const FONT_UPLOADS_PER_HOUR = 30;

/** Where a creator who needs more fonts can ask for them. */
export const CONTACT_URL = 'https://levuche.com/contact';

/** Each kind of font file: its ending and the type it's served as. */
export const FONT_FILES: Record<FontFormat, { ending: string; type: string }> =
  {
    woff2: { ending: 'woff2', type: 'font/woff2' },
    woff: { ending: 'woff', type: 'font/woff' },
    truetype: { ending: 'ttf', type: 'font/ttf' },
    opentype: { ending: 'otf', type: 'font/otf' },
  };

/** The endings a creator can pick, for the file chooser. */
export const FONT_ACCEPT = '.woff2,.woff,.ttf,.otf';

/**
 * The weights an uploaded file can be for: one weight, or every weight for
 * a variable font.
 */
export const FONT_WEIGHTS = [
  {
    id: 'variable',
    label: 'Every weight (a variable font)',
    from: 100,
    to: 900,
  },
  { id: '100', label: 'Thin (100)', from: 100, to: 100 },
  { id: '200', label: 'Extra light (200)', from: 200, to: 200 },
  { id: '300', label: 'Light (300)', from: 300, to: 300 },
  { id: '400', label: 'Regular (400)', from: 400, to: 400 },
  { id: '500', label: 'Medium (500)', from: 500, to: 500 },
  { id: '600', label: 'Semibold (600)', from: 600, to: 600 },
  { id: '700', label: 'Bold (700)', from: 700, to: 700 },
  { id: '800', label: 'Extra bold (800)', from: 800, to: 800 },
  { id: '900', label: 'Black (900)', from: 900, to: 900 },
] as const;
export type FontWeightId = (typeof FONT_WEIGHTS)[number]['id'];

const ascii = (b: Uint8Array, i: number, n: number) =>
  String.fromCharCode(...b.subarray(i, i + n));
const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32 = (b: Uint8Array, i: number) =>
  ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;

/**
 * What kind of font file `bytes` is, from its header, or null for anything
 * that isn't one: a WOFF or WOFF2 file whose header gives its own length,
 * or a TrueType or OpenType file with a sane number of tables.
 */
export function readFontFormat(bytes: Uint8Array): FontFormat | null {
  if (bytes.length < 44) return null;
  const tag = ascii(bytes, 0, 4);
  if (tag === 'wOF2' || tag === 'wOFF') {
    // The header holds the file's whole length, and at least one table.
    if (u32(bytes, 8) !== bytes.length || u16(bytes, 12) < 1) return null;
    return tag === 'wOF2' ? 'woff2' : 'woff';
  }
  const tables = u16(bytes, 4);
  if (tables < 1 || tables > 128 || 12 + tables * 16 > bytes.length)
    return null;
  if (tag === 'OTTO') return 'opentype';
  if (u32(bytes, 0) === 0x00010000 || tag === 'true') return 'truetype';
  return null;
}

/** The file name a font is served under: its id and its kind's ending. */
export const fontFile = (id: string, format: FontFormat) =>
  `${id}.${FONT_FILES[format].ending}`;

/** The address a font is served at, under the app's own address. */
export const fontUrl = (base: string, id: string, format: FontFormat) =>
  `${base.replace(/\/$/, '')}/fonts/${fontFile(id, format)}`;

const FILE =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(woff2|woff|ttf|otf)$/;

/** The id and kind in a font's file name, or null for any other name. */
export function readFontFile(
  name: string
): { id: string; format: FontFormat } | null {
  const match = FILE.exec(name);
  if (!match) return null;
  const format = (Object.keys(FONT_FILES) as FontFormat[]).find(
    (one) => FONT_FILES[one].ending === match[2]
  );
  return format ? { id: match[1], format } : null;
}

/**
 * Where an uploaded font is kept for fonts.levuche.page (app#1148): the
 * levuche-fonts bucket that serves the free catalogue, under `u/`, so a page
 * loads it without starting the app. Catalogue files are under their
 * family's id, which is never `u`.
 */
export const publicFontKey = (id: string, format: FontFormat) =>
  `u/${fontFile(id, format)}`;

/** Every key a font with this id can have under `u/`, whatever its kind. */
export const publicFontKeys = (id: string) =>
  (Object.keys(FONT_FILES) as FontFormat[]).map((one) =>
    publicFontKey(id, one)
  );

/** The address an uploaded font is served at on fonts.levuche.page. */
export const publicFontUrl = (id: string, format: FontFormat) =>
  `${CATALOGUE_FONT_ORIGIN}/${publicFontKey(id, format)}`;

/**
 * Whether `value` is the address of a font uploaded to this app: under the
 * app's own `/fonts/`, as every font kept before app#1148 is, or under
 * fonts.levuche.page's `u/`.
 */
export function isFontAddress(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  for (const start of [`${appUrl}/fonts/`, `${CATALOGUE_FONT_ORIGIN}/u/`])
    if (value.startsWith(start) && readFontFile(value.slice(start.length)))
      return true;
  return false;
}
