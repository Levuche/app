/*
 * A showcase link's card in a chat (22 Dec 2026): the title, line and
 * picture a direct message shows for /showcase/<name>/<code>, made for the
 * creator the page was made for, so it reads as made for them and not as
 * an ad.
 *
 * The picture is, first, the page's own sharing picture (C17, 1200 × 630,
 * set in Settings or by an agent's set_sharing), so the team can make one
 * for each showcase. Without one, it's drawn from the page itself
 * (ShowcaseCardPicture): a phone showing their page, with their photo,
 * name, tagline and the first pictures on it (their own posts, as the
 * team put them on the page), beside "Made for @handle", in the page's
 * colours. A plain template read as an ad (owner, 22 Dec 2026).
 *
 * Only the showcase's own account and draft are read: never its lead, its
 * notes or any other page. An example (a permanent showcase) and a link
 * that doesn't work keep Levuche's own card (SHOWCASE_WORDS.card).
 *
 * Plain functions with no Next.js or Cloudflare, so they're tested alone;
 * the picture is drawn by src/app/showcase/[token]/card.png/route.tsx.
 */
import { profile, readSharingLook } from './sharing.ts';
import {
  leftOutOfShowcase,
  showcaseCardPath,
  showcaseCardWords,
  showcaseHandle,
  type ShowcaseCardWords,
  type ShowcaseFor,
} from './showcase.ts';

/** Bumped when the drawing changes, so every card gets a new address. */
const CARD_DESIGN = 2;

/** How many of the page's pictures the drawn card shows. */
export const CARD_PICTURES = 4;

/** How many of the page's buttons it shows when it has too few pictures. */
export const CARD_BUTTONS = 3;

interface Block {
  type: string;
  props: Record<string, unknown>;
}

/** The parts of a showcase (SharedShowcase) its card is made from. */
export interface CardSource {
  handle: string;
  account: ShowcaseFor;
  draft: {
    theme: Record<string, unknown>;
    settings?: Record<string, unknown>;
    pages: { path: string; blocks: Block[] }[];
  };
}

/** A picture on the page, and the title shown with it, if any. */
export interface PagePicture {
  src: string;
  title: string | null;
}

/** Everything the drawn card is made from. */
export interface ShowcaseCard {
  /** The name on the page, or the account's handle. */
  name: string;
  /** The account, as "@maya.makes". */
  handle: string;
  tagline: string | null;
  /** The profile photo, on https; null shows the name's initials. */
  photo: string | null;
  /** The first pictures on the page, in order, the photo left out. */
  pictures: PagePicture[];
  /** The first buttons' words, for a page with few pictures. */
  buttons: string[];
  /** The page's theme, as saved. */
  theme: Record<string, unknown>;
}

export interface ShowcasePreview {
  words: ShowcaseCardWords;
  /** The page's own sharing picture (C17), sent as it is; else null. */
  own: string | null;
  /** What the picture is drawn from, where there's no own picture. */
  card: ShowcaseCard;
  /** The picture's path on the app, with a version of what it shows. */
  picturePath: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const words = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null;
  const line = value
    .replace(/(\*\*|\*|_)(?=\S)(.+?)\1/g, '$2')
    .replace(/\s+/g, ' ')
    .trim();
  return line ? line.slice(0, max) : null;
};

const webPicture = (value: unknown): string | null =>
  typeof value === 'string' && /^https:\/\/\S+$/i.test(value.trim())
    ? value.trim()
    : null;

/**
 * The pictures and button words on a page's sections, in order: any
 * setting named `src` or `image` that holds a picture on https (a social
 * card's posts, a collection's items, a picture section), with the
 * `title` beside it, and any `label` that has no picture (a link's
 * words). Sections a showcase leaves out are skipped, and so is the
 * profile photo.
 */
export function pageContent(
  blocks: readonly Block[],
  photo: string | null,
  shown: (type: string) => boolean = (type) => !leftOutOfShowcase(type)
): { pictures: PagePicture[]; buttons: string[] } {
  const pictures: PagePicture[] = [];
  const buttons: string[] = [];
  const seen = new Set(photo ? [photo] : []);
  const visit = (value: unknown, depth: number) => {
    if (depth > 6) return;
    if (Array.isArray(value)) {
      for (const one of value) visit(one, depth + 1);
      return;
    }
    if (!isRecord(value)) return;
    const src = webPicture(value.src) ?? webPicture(value.image);
    if (src && !seen.has(src)) {
      seen.add(src);
      pictures.push({ src, title: words(value.title, 40) });
    } else if (!src) {
      const label = words(value.label, 32);
      if (label && !buttons.includes(label)) buttons.push(label);
    }
    for (const [key, inner] of Object.entries(value))
      if (key !== 'customCss' && typeof inner === 'object')
        visit(inner, depth + 1);
  };
  for (const block of blocks)
    if (block.type !== 'creator-header' && shown(block.type))
      visit(block.props, 0);
  return {
    pictures: pictures.slice(0, CARD_PICTURES),
    buttons: buttons.slice(0, CARD_BUTTONS),
  };
}

/** A short hash of what the picture shows, for its address. */
async function cardHash(value: unknown): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([CARD_DESIGN, value]))
  );
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/**
 * The card for a showcase at its link's code `token`, or null when its
 * draft has no home page. `shown` says which sections the link shows.
 */
export async function showcasePreview(
  showcase: CardSource,
  token: string,
  shown?: (type: string) => boolean
): Promise<ShowcasePreview | null> {
  const home = showcase.draft.pages.find((page) => page.path === '');
  if (!home) return null;
  const { name, tagline, photo } = profile(home);
  const cardWords = showcaseCardWords(showcase.account, name);
  const own = readSharingLook(showcase.draft.settings).picture;
  const card: ShowcaseCard = {
    name: cardWords.name,
    handle: showcaseHandle(showcase.account),
    tagline,
    photo,
    ...pageContent(home.blocks, photo, shown),
    theme: isRecord(showcase.draft.theme) ? showcase.draft.theme : {},
  };
  return {
    words: cardWords,
    own: own?.startsWith('https://') ? own : null,
    card,
    picturePath: showcaseCardPath(token, await cardHash([own, card])),
  };
}

/** The most of a photo read for the card: a profile photo is far smaller. */
export const MAX_CARD_PHOTO_BYTES = 5 * 1024 * 1024;

/** A photo past this is made smaller first, to keep the card quick. */
const DRAW_AS_IS_BYTES = 400 * 1024;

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

/** Where the card's pictures are read from: the app's pictures, or the web. */
export interface PhotoSources {
  /** The app's address: pictures under its /files/ are read from storage. */
  appUrl: string;
  /** An uploaded picture's bytes by its id, or null. */
  stored(id: string): Promise<ArrayBuffer | null>;
  /** A picture on the web: fetched with a short timeout, never a big one. */
  fetch(src: string): Promise<ArrayBuffer | null>;
  /**
   * The picture as a JPEG `width` px wide, or cut to `width` × `height`
   * (cover), by the Images binding; null where it can't be made.
   */
  toJpeg(
    bytes: ArrayBuffer,
    size: { width: number; height?: number }
  ): Promise<ArrayBuffer | null>;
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

/** A picture's bytes from storage or the web, or null. Never throws. */
async function readPicture(
  src: string | null,
  from: PhotoSources
): Promise<ArrayBuffer | null> {
  if (!src) return null;
  const id = uploadedId(src, from.appUrl);
  if (!id && !src.startsWith('https://')) return null;
  try {
    const bytes = id ? await from.stored(id) : await from.fetch(src);
    return bytes && bytes.byteLength <= MAX_CARD_PHOTO_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * A picture as a data: address the picture drawer can read (it draws JPEG
 * and PNG, and leaves a WebP blank), `width` px wide at most, or null:
 * the card then leaves it out, or shows the name's initials for the photo.
 * An upload is read from storage; a WebP, or a big picture, is made a JPEG
 * first. Nothing here throws.
 */
export async function cardPhoto(
  src: string | null,
  from: PhotoSources,
  width = 400
): Promise<string | null> {
  const bytes = await readPicture(src, from);
  if (!bytes) return null;
  try {
    const type = photoType(bytes);
    if (type && bytes.byteLength <= DRAW_AS_IS_BYTES)
      return dataUrl(bytes, type);
    const jpeg = await from.toJpeg(bytes, { width });
    const made = jpeg && photoType(jpeg);
    return jpeg && made ? dataUrl(jpeg, made) : null;
  } catch {
    return null;
  }
}

/**
 * The page's own sharing picture as chat apps are sent it: a JPEG cut to
 * 1200 × 630 by the Images binding, as a live page's is (C17), or as it
 * is where it's already a JPEG or PNG. Null where it can't be read, and
 * the drawn card stands in.
 */
export async function ownPicture(
  src: string,
  from: PhotoSources
): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  const bytes = await readPicture(src, from);
  if (!bytes) return null;
  try {
    const made = await from.toJpeg(bytes, { width: 1200, height: 630 });
    if (made && photoType(made)) return { bytes: made, type: 'image/jpeg' };
  } catch {
    // Sent as it is below, where it can be.
  }
  const type = photoType(bytes);
  return type ? { bytes, type } : null;
}
