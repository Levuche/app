/*
 * A showcase link's card in a chat (22 Dec 2026): the title, line and
 * picture a direct message shows for /showcase/<name>/<code>, made for the
 * creator the page was made for, so it reads as made for them and not as
 * an ad. The picture is the same card a live page's link shows
 * (SharePicture, #7): their photo, the name on their page and its tagline,
 * in the page's colours, with "A page made for @handle" where a live
 * page shows its address.
 *
 * Only the showcase's own account and draft are read: never its lead, its
 * notes or any other page. An example (a permanent showcase) and a link
 * that doesn't work keep Levuche's own card (SHOWCASE_WORDS.card).
 *
 * Plain functions with no Next.js or Cloudflare, so they're tested alone;
 * the picture is drawn by src/app/showcase/[token]/card.png/route.tsx.
 */
import { profile, shareCard, shareHash, type ShareCard } from './sharing.ts';
import {
  showcaseCardPath,
  showcaseCardWords,
  type ShowcaseCardWords,
  type ShowcaseFor,
} from './showcase.ts';

/** The parts of a showcase (SharedShowcase) its card is made from. */
export interface CardSource {
  handle: string;
  account: ShowcaseFor;
  draft: {
    theme: Record<string, unknown>;
    pages: {
      path: string;
      blocks: { type: string; props: Record<string, unknown> }[];
    }[];
  };
}

export interface ShowcasePreview {
  words: ShowcaseCardWords;
  /** What the picture is drawn from. */
  card: ShareCard;
  /** The picture's path on the app, with a version of what it shows. */
  picturePath: string;
}

/**
 * The card for a showcase at its link's code `token`, or null when its
 * draft has no home page. The creator's own sharing picture (C17) isn't
 * used: the drawn card is what says it was made for them.
 */
export async function showcasePreview(
  showcase: CardSource,
  token: string
): Promise<ShowcasePreview | null> {
  const home = showcase.draft.pages.find((page) => page.path === '');
  if (!home) return null;
  const words = showcaseCardWords(showcase.account, profile(home).name);
  const drawn = shareCard(home, showcase.draft.theme, {
    handle: showcase.handle,
    base: '',
  });
  // The pill that shows a live page's address says who it was made for:
  // the page isn't live, so its address shows nothing.
  const card: ShareCard = { ...drawn, name: words.name, address: words.title };
  return {
    words,
    card,
    picturePath: showcaseCardPath(token, await shareHash(card)),
  };
}

/** The most of a photo read for the card: a profile photo is far smaller. */
export const MAX_CARD_PHOTO_BYTES = 5 * 1024 * 1024;

/** A photo past this is made smaller first, to keep the card quick. */
const DRAW_AS_IS_BYTES = 1024 * 1024;

/** A JPEG or PNG, read from its first bytes; null for anything else. */
export function photoType(
  bytes: ArrayBuffer
): 'image/jpeg' | 'image/png' | null {
  const head = new Uint8Array(bytes.slice(0, 4));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
    return 'image/jpeg';
  if (
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47
  )
    return 'image/png';
  return null;
}

/** Where the card's photo is read from: the app's pictures, or the web. */
export interface PhotoSources {
  /** The app's address: pictures under its /files/ are read from storage. */
  appUrl: string;
  /** An uploaded picture's bytes by its id, or null. */
  stored(id: string): Promise<ArrayBuffer | null>;
  /** A photo on the web: fetched with a short timeout, never a big one. */
  fetch(src: string): Promise<ArrayBuffer | null>;
  /** The photo as a JPEG 640 px wide (the Images binding), or null. */
  toJpeg(bytes: ArrayBuffer): Promise<ArrayBuffer | null>;
}

const FILE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The id of a picture uploaded to the app, from its address, or null. */
export function uploadedId(src: string, appUrl: string): string | null {
  const start = `${appUrl.replace(/\/$/, '')}/files/`;
  if (!src.startsWith(start)) return null;
  const id = src.slice(start.length);
  return FILE_ID.test(id) ? id : null;
}

function dataUrl(bytes: ArrayBuffer, type: string): string {
  const all = new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < all.length; i += 0x8000)
    binary += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(binary)}`;
}

/**
 * The card's photo as a data: address the picture drawer can read (it
 * draws JPEG and PNG, and leaves a WebP blank), or null, which draws the
 * name's initials. An upload is read from storage; a WebP, or a big
 * photo, is made a JPEG first. Nothing here throws.
 */
export async function cardPhoto(
  src: string | null,
  from: PhotoSources
): Promise<string | null> {
  if (!src?.startsWith('https://') && !(src && uploadedId(src, from.appUrl)))
    return null;
  try {
    const id = uploadedId(src, from.appUrl);
    const bytes = id ? await from.stored(id) : await from.fetch(src);
    if (!bytes || bytes.byteLength > MAX_CARD_PHOTO_BYTES) return null;
    const type = photoType(bytes);
    if (type && bytes.byteLength <= DRAW_AS_IS_BYTES)
      return dataUrl(bytes, type);
    const jpeg = await from.toJpeg(bytes);
    const made = jpeg && photoType(jpeg);
    return jpeg && made ? dataUrl(jpeg, made) : null;
  } catch {
    return null;
  }
}
