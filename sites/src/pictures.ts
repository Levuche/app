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

/**
 * How wide a picture shows at most, for the browser to pick from its
 * srcset: the 576 px column from a tablet up on a column page, the page's
 * width on a page beside (creator-page.tsx), the screen on a phone.
 */
export const pageSizes = (html: string) =>
  html.includes('data-frame="column"')
    ? '(min-width: 768px) 576px, 100vw'
    : '(min-width: 1152px) 1152px, 100vw';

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
  const shows = pageSizes(html);
  let first = true;
  return html.replace(IMG, (tag) => {
    const src = attribute(tag, 'src');
    const id = src && fileId(src, app);
    const size = id ? sizes.get(id) : undefined;
    if (!src || !size || hasAttribute(tag, 'srcset')) return tag;
    const added: string[] = [];
    if (!hasAttribute(tag, 'width') && !hasAttribute(tag, 'height'))
      added.push(`width="${size.width}"`, `height="${size.height}"`);
    const srcSet = pictureSrcSet(src, size.width);
    if (srcSet) {
      added.push(`srcset="${srcSet}"`);
      // A block that set the width it draws at gets copies near that width.
      const drawn = Number(attribute(tag, 'width'));
      if (!hasAttribute(tag, 'sizes'))
        added.push(`sizes="${drawn > 0 ? `${drawn}px` : shows}"`);
    }
    let out = tag;
    if (first) {
      // The first picture is usually the top of the page: the photo or the
      // header's picture. Loading it at once draws the page sooner.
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
