// Smaller copies of uploaded pictures (#24), so a phone downloads a picture
// near the size it shows at rather than the whole upload. The picture route
// (src/app/files/[id]/route.ts) makes a copy with the Images binding when
// asked for one of these widths; creator pages (sites/src/pictures.ts) list
// them in each picture's srcset. Cloudflare Images' free plan counts each
// picture at each width once a month (5,000 a month, all formats of one
// width counting once), so the widths are few and fixed. There is no 1,200
// px copy: the editor sends pictures as WebP at most 2,000 px wide
// (pictureSide in pictures.ts), and a 1,200 px copy of one measured only
// about 4% smaller than the original, so it spent a free resize for almost
// nothing.

/** The widths a picture is offered at, smallest first. */
export const PICTURE_WIDTHS = [400, 800] as const;

/** Whether `width` is one of PICTURE_WIDTHS. */
export const isPictureWidth = (width: number) =>
  (PICTURE_WIDTHS as readonly number[]).includes(width);

/** The query parameter that asks the picture route for a width. */
export const WIDTH_PARAM = 'w';

/**
 * A copy is offered only when it saves a fair share of the original's
 * width: a 900 px picture isn't offered at 800.
 */
const SMALLER_BY = 0.85;

/** The widths a picture `original` px wide is offered at, besides itself. */
export const smallerWidths = (original: number): number[] =>
  PICTURE_WIDTHS.filter((width) => width <= original * SMALLER_BY);

/**
 * The width a request for a picture `original` px wide asks for, or null
 * for the original: any value other than one of PICTURE_WIDTHS, or one
 * that isn't smaller, gets the original, so no other width can be made.
 */
export function askedWidth(
  value: string | null,
  original: number
): number | null {
  if (value === null) return null;
  const width = Number(value);
  return smallerWidths(original).includes(width) ? width : null;
}

export type CopyType = 'image/avif' | 'image/webp' | 'image/jpeg' | 'image/png';

/**
 * The format a copy is made in for a browser whose Accept header is
 * `accept`: AVIF where it says so, then WebP, then the upload's own format.
 */
export function copyType(accept: string | null, type: string): CopyType {
  const header = (accept ?? '').toLowerCase();
  if (header.includes('image/avif')) return 'image/avif';
  if (header.includes('image/webp') || type === 'image/webp')
    return 'image/webp';
  return type === 'image/png' ? 'image/png' : 'image/jpeg';
}

/** A picture's address at `width`. */
export const widthUrl = (src: string, width: number) =>
  `${src}?${WIDTH_PARAM}=${width}`;

/**
 * The srcset for a picture at `src`, `width` px wide: its smaller copies
 * and the original. Empty when there are no smaller copies.
 */
export function pictureSrcSet(src: string, width: number): string {
  const smaller = smallerWidths(width);
  if (smaller.length === 0) return '';
  return [
    ...smaller.map((each) => `${widthUrl(src, each)} ${each}w`),
    `${src} ${width}w`,
  ].join(', ');
}
