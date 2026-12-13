// Picture sizes on creator pages (#24): each uploaded picture drawn as an
// <img> gets its own width and height, so its space is kept while it loads,
// and a srcset of its smaller copies (src/lib/picture-sizes.ts), so a phone
// downloads one near the size it shows at. The first one on the page loads
// at once; the rest wait until they're near the screen, as before.
//
// Like pings.ts, this reads our own React output (renderToStaticMarkup:
// every attribute double-quoted and escaped), so a small scanner is exact.
// Only <img> tags are touched: a background picture is CSS and stays as it
// is, and an <img> that already has a srcset (a block that set its own) is
// left alone.
import type { D1Database } from '@cloudflare/workers-types';
import { isFileId } from '../../src/lib/files.ts';
import { pictureSrcSet } from '../../src/lib/picture-sizes.ts';

export interface PictureSize {
  width: number;
  height: number;
}

const IMG = /<img\b[^>]*>/g;

/** The value of `name` on one tag, still escaped, or null. */
const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? null;

const hasAttribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}(=|\\s|/?>)`, 'i').test(tag);

/** The id of an uploaded picture at `src`, or null for any other address. */
function fileId(src: string, app: string): string | null {
  const prefix = `${app.replace(/\/$/, '')}/files/`;
  if (!src.startsWith(prefix)) return null;
  const id = src.slice(prefix.length);
  return isFileId(id) ? id : null;
}

/** The uploaded pictures `html` draws as an <img>, each once. */
export function pictureIds(html: string, app: string): string[] {
  const ids = new Set<string>();
  for (const [tag] of html.matchAll(IMG)) {
    const src = attribute(tag, 'src');
    const id = src && fileId(src, app);
    if (id) ids.add(id);
  }
  return [...ids];
}

/*
 * How wide a picture shows, for the browser to pick from its srcset. Worked
 * out from the page's own markup (@levuche/ui 0.22), so a picture in a grid
 * tile isn't offered as if it filled the page:
 *
 * - The frame. A page beside (SiteGrid) is at most 72rem (1152 px) wide, or
 *   the theme's --site-page-width. A column page is 420 px on a phone and
 *   576 px from a 768 px screen, or the theme's width.
 * - The block's place on a page beside: 10 columns with 16 px between them,
 *   and a span for the phone, tablet (page from 672 px) and desktop (page
 *   from 896 px), written on each block as --grid-p-col and so on.
 * - A list of items ([data-items]): the screen shows --items-phone side by
 *   side below 640 px, --items-tablet from 640 px and --items-computer from
 *   1024 px.
 *
 * The space around the page and between items isn't counted, so a width is
 * a little over, never under: the browser then picks the next copy up, not
 * a blurry one.
 */

/** Page width in px, from the theme's --site-page-width, or null. */
function themeWidth(html: string): number | null {
  const rem = /--site-page-width:\s*([\d.]+)rem/.exec(html)?.[1];
  const px = rem ? Number(rem) * 16 : NaN;
  return px > 0 ? px : null;
}

interface Frame {
  column: boolean;
  /** The widest the page gets, in px. */
  width: number;
  /** A column page's width below 768 px, unless the theme sets one. */
  phone?: number;
}

/** The page's frame, read once per page. */
export function pageFrame(html: string): Frame {
  const theme = themeWidth(html);
  if (html.includes('data-frame="column"'))
    return theme
      ? { column: true, width: theme }
      : { column: true, width: 576, phone: 420 };
  return { column: false, width: theme ?? 1152 };
}

/** A block's span (of 10 columns) on each screen of a page beside. */
export interface Place {
  phone: number;
  tablet: number;
  desktop: number;
}

/** Items side by side on each screen, in a list of items. */
export interface Counts {
  phone: number;
  tablet: number;
  computer: number;
}

const GRID_COLUMNS = 10;
const GRID_GAP = 16;
const span = (style: string, screen: string) => {
  const n = Number(
    new RegExp(`--grid-${screen}-col:\\s*[^;]*span\\s*(\\d+)`).exec(style)?.[1]
  );
  return n >= 1 && n <= GRID_COLUMNS ? n : GRID_COLUMNS;
};
const count = (style: string, screen: string) => {
  const n = Number(new RegExp(`--items-${screen}:\\s*(\\d+)`).exec(style)?.[1]);
  return n >= 1 ? n : 1;
};

export const placeOf = (style: string): Place => ({
  phone: span(style, 'p'),
  tablet: span(style, 't'),
  desktop: span(style, 'd'),
});

export const countsOf = (style: string): Counts => ({
  phone: count(style, 'phone'),
  tablet: count(style, 'tablet'),
  computer: count(style, 'computer'),
});

const round = (n: number, places = 0) => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/**
 * The `sizes` for a picture in `frame`, in a block at `place` (a page
 * beside) and in a list of `counts` items, if either.
 */
export function sizesFor(
  frame: Frame,
  place: Place | null,
  counts: Counts | null
): string {
  const { width } = frame;
  const steps = new Set([0, width]);
  if (frame.column && frame.phone)
    [frame.phone, 768].forEach((s) => steps.add(s));
  if (!frame.column && place) [672, 896].forEach((s) => steps.add(s));
  if (counts) [640, 1024].forEach((s) => steps.add(s));
  const from = [...steps].sort((a, b) => b - a);

  // The picture's width on a screen `screen` px wide, as px when the page
  // has stopped growing there, else as a share of the screen.
  const at = (screen: number) => {
    const n = !counts
      ? 1
      : screen >= 1024
        ? counts.computer
        : screen >= 640
          ? counts.tablet
          : counts.phone;
    let most = width;
    if (frame.column && frame.phone && screen < 768) most = frame.phone;
    const fixed = screen >= most;
    if (frame.column || !place) {
      return fixed ? `${round(most / n)}px` : `${round(100 / n, 2)}vw`;
    }
    const page = Math.min(screen, width);
    const s =
      page >= 896 ? place.desktop : page >= 672 ? place.tablet : place.phone;
    // A block spanning s of 10 columns on a page p px wide:
    // (p - 9 gaps) * s / 10 + (s - 1) gaps.
    const gaps = GRID_COLUMNS - 1;
    if (fixed)
      return `${round(((width - gaps * GRID_GAP) * s) / GRID_COLUMNS / n + ((s - 1) * GRID_GAP) / n)}px`;
    const share = s / GRID_COLUMNS / n;
    const px = ((s - 1) * GRID_GAP) / n - gaps * GRID_GAP * share;
    const vw = `${round(100 * share, 2)}vw`;
    if (round(px) === 0) return vw;
    return `calc(${vw} ${px < 0 ? '-' : '+'} ${round(Math.abs(px))}px)`;
  };

  // Widest screen first; neighbours that come to the same width are one.
  const parts: [number, string][] = [];
  for (const screen of from) {
    const shows = at(screen);
    if (parts.length && parts[parts.length - 1][1] === shows)
      parts[parts.length - 1][0] = screen;
    else parts.push([screen, shows]);
  }
  return parts
    .map(([screen, shows]) =>
      screen === 0 ? shows : `(min-width: ${screen}px) ${shows}`
    )
    .join(', ');
}

/** Of `starts` (in page order), the last that starts before `at`. */
function lastBefore(starts: readonly RegExpMatchArray[], at: number) {
  let found: RegExpMatchArray | null = null;
  for (const match of starts) {
    if ((match.index ?? 0) >= at) break;
    found = match;
  }
  return found;
}

const CELL = /<div\b[^>]*\sdata-grid-block="[^"]*"[^>]*>/g;
const LIST = /<ul\b[^>]*\sdata-items="[^"]*"[^>]*>/g;
const TRACK = /<div\b[^>]*\sdata-items-track=""[^>]*>/g;

/** Where the picture at `at` sits: its block's place and its list's counts. */
function whereIs(
  html: string,
  at: number,
  marks: {
    cells: RegExpMatchArray[];
    lists: RegExpMatchArray[];
    tracks: RegExpMatchArray[];
  }
): { place: Place | null; counts: Counts | null } {
  const cell = lastBefore(marks.cells, at);
  // Blocks sit side by side in one grid, so the last one opened holds the
  // picture, unless the page's <main> closed in between (the footer).
  const place =
    cell && !html.slice(cell.index, at).includes('</main>')
      ? placeOf(attribute(cell[0], 'style') ?? '')
      : null;
  const list = lastBefore(marks.lists, at);
  let counts: Counts | null = null;
  if (list && !html.slice(list.index, at).includes('</ul>')) {
    // A swipe row writes its counts on the track around the list.
    const holder =
      attribute(list[0], 'data-items') === 'carousel'
        ? lastBefore(marks.tracks, list.index ?? 0)
        : list;
    counts = countsOf(attribute(holder?.[0] ?? '', 'style') ?? '');
  }
  return { place, counts };
}

/** A picture this narrow or narrower (a block's own width) isn't the page's main one. */
const SMALL = 200;

/**
 * `html` with each uploaded picture's <img> given its size and srcset from
 * `sizes` (by picture id). A picture missing from `sizes` is left as it is.
 */
export function sizePictures(
  html: string,
  app: string,
  sizes: ReadonlyMap<string, PictureSize>
): string {
  if (sizes.size === 0) return html;
  const frame = pageFrame(html);
  const marks = {
    cells: [...html.matchAll(CELL)],
    lists: [...html.matchAll(LIST)],
    tracks: [...html.matchAll(TRACK)],
  };
  let first = true;
  return html.replace(IMG, (tag, at: number) => {
    const src = attribute(tag, 'src');
    const id = src && fileId(src, app);
    const size = id ? sizes.get(id) : undefined;
    if (!src || !size || hasAttribute(tag, 'srcset')) return tag;
    const added: string[] = [];
    if (!hasAttribute(tag, 'width') && !hasAttribute(tag, 'height'))
      added.push(`width="${size.width}"`, `height="${size.height}"`);
    // A block that set the width it draws at (a profile photo) gets copies
    // near that width.
    const drawn = Number(attribute(tag, 'width'));
    const srcSet = pictureSrcSet(src, size.width);
    if (srcSet) {
      added.push(`srcset="${srcSet}"`);
      if (!hasAttribute(tag, 'sizes')) {
        const { place, counts } = whereIs(html, at, marks);
        added.push(
          `sizes="${drawn > 0 ? `${drawn}px` : sizesFor(frame, place, counts)}"`
        );
      }
    }
    let out = tag;
    if (first && !(drawn > 0 && drawn <= SMALL)) {
      // The first large picture is usually the top of the page: the header's
      // picture or the first photo. Loading it at once draws the page sooner.
      // A small one before it (a profile photo) doesn't take its place.
      out = out
        .replace(/\sloading="lazy"/i, ' loading="eager"')
        .replace(/\sfetchpriority="[^"]*"/i, '');
      added.push('fetchpriority="high"');
      first = false;
    }
    if (added.length === 0) return out;
    const end = out.endsWith('/>') ? out.length - 2 : out.length - 1;
    return `${out.slice(0, end).trimEnd()} ${added.join(' ')}${out.slice(end)}`;
  });
}

/**
 * The width and height of each of `ids`, read in one query, from the
 * nearest read replica where there is one. Empty when the database can't
 * say: the page is then drawn without them, as before.
 */
export async function pictureSizes(
  db: D1Database,
  ids: readonly string[]
): Promise<Map<string, PictureSize>> {
  const sizes = new Map<string, PictureSize>();
  if (ids.length === 0) return sizes;
  try {
    const reader =
      (
        db as D1Database & {
          withSession?: (constraint: string) => Pick<D1Database, 'prepare'>;
        }
      ).withSession?.('first-unconstrained') ?? db;
    // D1 takes up to 100 values in one statement.
    for (let at = 0; at < ids.length; at += 100) {
      const some = ids.slice(at, at + 100);
      const { results } = await reader
        .prepare(
          `SELECT id, width, height FROM files WHERE id IN (${some.map((_, n) => `?${n + 1}`).join(', ')})`
        )
        .bind(...some)
        .all<{ id: string; width: number; height: number }>();
      for (const row of results)
        sizes.set(row.id, { width: row.width, height: row.height });
    }
  } catch (error) {
    console.error('Picture sizes were not read', error);
  }
  return sizes;
}

/** `html` with its uploaded pictures sized (sizePictures), read from `db`. */
export async function withPictureSizes(
  html: string,
  app: string,
  db: D1Database
): Promise<string> {
  const ids = pictureIds(html, app);
  if (ids.length === 0) return html;
  return sizePictures(html, app, await pictureSizes(db, ids));
}
