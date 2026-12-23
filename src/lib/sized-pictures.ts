// Picture sizes on the creator pages the app draws itself (#1202): a
// showcase (/showcase/<token>) and the private draft preview
// (/draft/<token>). A live page gets them from the sites Worker, which
// rewrites its own HTML (sites/src/pictures.ts). The app draws these pages
// with React, so it hands each uploaded picture to ui as an ImageSource
// instead: its width and height, so its space is kept while it loads, and
// the same srcset of smaller copies (picture-sizes.ts), so a phone
// downloads one near the size it shows at. ui works out `sizes` from the
// block's place, as it does for any picture with a srcset.
import type { D1Database } from '@cloudflare/workers-types';
import { blockPanel, isSellingBlock, OFFERED_BLOCKS } from './blocks.ts';
import { isFileId } from './file-id.ts';
import {
  pictureSizes,
  pictureSrcSet,
  type PictureSize,
} from './picture-sizes.ts';
import { appUrl } from './site.ts';

/**
 * Sections whose pictures ui draws only from a plain address, so they're
 * left as saved: a Tech stack logo is an address or your own icon (an
 * ImageSource there would be drawn as an icon and fail), and a QR code's
 * picture takes no srcset. sized-pictures.test.ts draws every section the
 * editor offers and fails on a new one.
 */
export const ADDRESS_ONLY = new Set(['tech-stack', 'qr-code']);

/**
 * Whether `type`'s pictures are sized: a section the editor offers (each
 * drawn with sizes in the test), not a selling section, whose pictures
 * are drawn by the app's own sale cards, and not ADDRESS_ONLY.
 */
const sized = (type: string) =>
  (OFFERED_BLOCKS as readonly string[]).includes(type) &&
  !isSellingBlock(type) &&
  !ADDRESS_ONLY.has(type);

type Field = NonNullable<ReturnType<typeof blockPanel>>['settings'][number];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** The id of an uploaded picture at `src` under `app`, or null. */
export function uploadedId(src: string, app: string): string | null {
  const prefix = `${app.replace(/\/+$/, '')}/files/`;
  if (!src.startsWith(prefix)) return null;
  const id = src.slice(prefix.length);
  return isFileId(id) ? id : null;
}

/** A picture setting's address: a plain address or `{ src, focus }`. */
const addressOf = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null;
  if (isRecord(value) && typeof value.src === 'string')
    return value.src.trim() || null;
  return null;
};

/** Calls `each` with every picture setting in `value`, at any depth. */
export function walk(
  fields: readonly Field[],
  value: Record<string, unknown>,
  each: (picture: unknown) => unknown
): Record<string, unknown> {
  let out = value;
  const set = (name: string, next: unknown) => {
    if (next === value[name]) return;
    if (out === value) out = { ...value };
    out[name] = next;
  };
  for (const field of fields) {
    const own = value[field.name];
    if (own === undefined || own === null) continue;
    if (field.type === 'picture') set(field.name, each(own));
    else if (field.type === 'group' && isRecord(own))
      set(field.name, walk(field.fields, own, each));
    else if (field.type === 'list' && field.fields && Array.isArray(own)) {
      const items = own.map((item) =>
        isRecord(item) ? walk(field.fields!, item, each) : item
      );
      if (items.some((item, at) => item !== own[at])) set(field.name, items);
    }
  }
  return out;
}

/** The uploaded pictures a page's blocks show, each id once. */
export function pagePictureIds(
  blocks: readonly { type: string; props: unknown }[],
  app: string = appUrl
): string[] {
  const ids = new Set<string>();
  for (const block of blocks) {
    const panel = blockPanel(block.type);
    if (!panel || !isRecord(block.props) || !sized(block.type)) continue;
    walk(panel.settings, block.props, (picture) => {
      const src = addressOf(picture);
      const id = src && uploadedId(src, app);
      if (id) ids.add(id);
      return picture;
    });
  }
  return [...ids];
}

/**
 * A block's settings with each uploaded picture whose size is known as an
 * ImageSource: its address, width, height, its srcset where it has smaller
 * copies, and its focal point if it had one. Anything else stays as saved.
 */
export function sizedProps<T extends Record<string, unknown>>(
  type: string,
  props: T,
  sizes: ReadonlyMap<string, PictureSize>,
  app: string = appUrl
): T {
  const panel = blockPanel(type);
  if (!panel || sizes.size === 0 || !sized(type)) return props;
  return walk(panel.settings, props, (picture) => {
    const src = addressOf(picture);
    const id = src && uploadedId(src, app);
    const size = id ? sizes.get(id) : undefined;
    if (!src || !size) return picture;
    const srcSet = pictureSrcSet(src, size.width);
    return {
      src,
      width: size.width,
      height: size.height,
      ...(srcSet ? { srcSet } : {}),
      ...(isRecord(picture) && picture.focus ? { focus: picture.focus } : {}),
    };
  }) as T;
}

/** The sizes of the uploaded pictures `blocks` show, read from `db`. */
export function pagePictureSizes(
  db: D1Database,
  blocks: readonly { type: string; props: unknown }[]
): Promise<Map<string, PictureSize>> {
  return pictureSizes(db, pagePictureIds(blocks));
}
