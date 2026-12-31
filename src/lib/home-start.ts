/*
 * A page a visitor made on levuche.com's home page ("Keep this page"): what
 * they typed, picked and put in order there, carried into the app and made
 * into their real page.
 *
 * The home page opens /new?quick=1&made=1#made=<text>. The page itself is
 * after the `#`, so it stays in the visitor's browser: it reaches no server
 * log, referrer or ad tag until they press on. `made=1` tells /new, which
 * can't see the `#`, that there is one to wait for. The browser keeps it for
 * the tab while they sign in (home-start-keep.ts), then sends it with the
 * quick copy (quickCopy in new/actions.ts).
 *
 * It is the editor's own sections, with their settings, a design and where
 * each section sits on a computer. The website writes it (Levuche/website,
 * src/lib/home/hand-off.ts). Anyone could write one by hand, so it is read as
 * strictly as a form: here, no address of any kind but Levuche's own
 * pictures and samples, made-up ones to replace and how people reach its
 * owner (REACH), and no CSS; then each section by the
 * editor's own checks (`check`, savedProps in blocks.ts) and the design by
 * readDesign.
 *
 * Plain data and functions, so they run in tests.
 */
import type { SiteLookName } from '@levuche/ui';
import type { SiteSnapshot } from './db.ts';
import { isSampleLink } from './sample-addresses.ts';
import { PRODUCTION_WEBSITE_URL, websiteUrl } from './site.ts';

const LOOKS = [
  'clean',
  'soft',
  'bold',
  'night',
  'paper',
  'terminal',
] as const satisfies readonly SiteLookName[];

type Props = Record<string, unknown>;
type Place = { x: number; y: number; w: number; h: number };

export interface HomeStart {
  name: string;
  /** They typed the name, so they get its own address when it's free. */
  named: boolean;
  /** The address the home page showed them, not checked here. */
  address: string;
  /** A ready-made look, in place of `theme`. */
  look?: SiteLookName;
  /** Colours and fonts. Read it with readDesign before it is saved. */
  theme: Props;
  /** The sections in order. Read each with savedProps before it is saved. */
  blocks: { type: string; props: Props }[];
  /** Where the first sections sit on a computer, one each. */
  places: Place[];
}

/** The longest text the home page sends, encoded. */
export const HOME_START_MAX = 24_000;

/** The most sections it can put on a page. */
const MAX_SECTIONS = 24;

/**
 * The home page's own pictures, and its sample clip and song: on levuche.com,
 * or on the website this app goes with (dev.levuche.com on dev).
 */
const FILE =
  /^\/(?:home\/pages\/[a-z0-9-]{1,40}\.webp|examples\/sample-(?:video\.mp4|song\.mp3))$/;
const isOurFile = (value: string) =>
  [PRODUCTION_WEBSITE_URL, websiteUrl].some(
    (site) =>
      value.startsWith(`${site}/`) && FILE.test(value.slice(site.length))
  );

/** A link with a made-up address, which Publish asks its owner to change. */
const isPlaceholder = (value: string) =>
  /^(?:https|mailto):[a-z0-9@./-]{1,80}$/.test(value) && isSampleLink(value);

/**
 * How people reach them, which the website's /start asks for: a WhatsApp
 * chat, a call, or their Instagram or Facebook page. A whole number or one
 * name and nothing after it, so there is no room for another address. The
 * website lets through the same (Levuche/website, src/lib/start/own.ts).
 */
const REACH =
  /^(?:https:\/\/wa\.me\/[1-9]\d{6,14}|tel:\+?\d{5,15}|https:\/\/(?:www\.)?(?:instagram|facebook)\.com\/[A-Za-z0-9_.]{2,50}\/?)$/;

/** Anything that could be an address, or CSS that could hold one. */
const ADDRESS = /:\/\/|^\s*(?:\/|[a-z][a-z0-9+.-]*:\S)|\burl\s*\(/i;

/** A typeface from the free catalogue, which readDesign looks up by name. */
const TYPEFACE = /^g:[a-z0-9-]{1,40}$/;

/** Settings that are never a visitor's to send. */
const NEVER = ['customCss', 'sell', 'constructor'];

const isRecord = (value: unknown): value is Props =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One line of plain words, or undefined when there are none. */
function words(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
  return [...line].slice(0, max).join('').trim() || undefined;
}

/**
 * `value` with nothing in it that leads anywhere: words, numbers and choices
 * as they are, a link inside the page (`#your-link`), Levuche's own pictures,
 * how people reach its owner, and never another address or the section's CSS.
 */
function plain(value: unknown, depth = 0): unknown {
  if (depth > 8) return undefined;
  if (typeof value === 'string')
    return isOurFile(value) ||
      isPlaceholder(value) ||
      REACH.test(value) ||
      TYPEFACE.test(value) ||
      !ADDRESS.test(value)
      ? value.slice(0, 600)
      : undefined;
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'boolean') return value;
  if (Array.isArray(value))
    return value
      .slice(0, 12)
      .map((one) => plain(one, depth + 1))
      .filter((one) => one !== undefined);
  if (!isRecord(value)) return undefined;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key]) => /^[a-z][a-zA-Z0-9]{0,30}$/.test(key) && !NEVER.includes(key)
      )
      .map(([key, one]) => [key, plain(one, depth + 1)])
      .filter(([, one]) => one !== undefined)
  );
}

function readPlace(raw: unknown): Place | null {
  if (!isRecord(raw)) return null;
  const { x, y, w, h } = raw as Place;
  const whole = [x, y, w, h].every(
    (one) => Number.isInteger(one) && one >= 0 && one <= 200
  );
  return whole && w >= 1 && h >= 1 && x + w <= 10 ? { x, y, w, h } : null;
}

/**
 * The page in `value`, as the home page encodes it (JSON in base64url).
 * Null for anything else, so a broken or hand-made one makes no page.
 */
export function readHomeStart(value: unknown): HomeStart | null {
  if (typeof value !== 'string' || !value || value.length > HOME_START_MAX)
    return null;
  let raw: unknown;
  try {
    const bytes = Uint8Array.from(
      atob(value.replace(/-/g, '+').replace(/_/g, '/')),
      (letter) => letter.charCodeAt(0)
    );
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.v !== 1 || !Array.isArray(raw.blocks)) return null;
  const name = words(raw.name, 60);
  if (!name) return null;
  const blocks = raw.blocks
    .slice(0, MAX_SECTIONS)
    .flatMap((block): HomeStart['blocks'] =>
      isRecord(block) &&
      typeof block.type === 'string' &&
      /^[a-z][a-z-]{1,30}$/.test(block.type)
        ? [{ type: block.type, props: (plain(block.props) ?? {}) as Props }]
        : []
    );
  if (!blocks.length) return null;
  const look = LOOKS.find((one) => one === raw.look);
  const places = Array.isArray(raw.places)
    ? raw.places.slice(0, MAX_SECTIONS).map(readPlace)
    : [];
  return {
    name,
    named: raw.named === true,
    address: words(raw.address, 60) ?? name,
    ...(look ? { look } : {}),
    theme: isRecord(raw.theme) ? (plain(raw.theme) as Props) : {},
    blocks,
    places: places.every((one) => one !== null) ? places : [],
  };
}

/**
 * The whole page they made, as copyShowcase takes one. `check` gives a
 * section's settings as the editor would save them, or null to leave it out;
 * `theme` is the design, already read. The arrangement goes only when every
 * section it was made for is there: without one, the app arranges the page
 * itself, as it does on a tablet and a phone.
 */
export function homeDraft(
  start: Pick<HomeStart, 'blocks' | 'places'>,
  theme: Record<string, unknown>,
  check: (type: string, props: Props) => Props | null
): SiteSnapshot {
  const checked = start.blocks.map(({ type, props }, at) => {
    const saved = check(type, props);
    return saved && { id: `home-${at}`, type, props: saved };
  });
  const { places } = start;
  const whole =
    places.length > 0 && places.every((_, at) => Boolean(checked[at]));
  return {
    theme,
    pages: [
      {
        id: 'home',
        path: '',
        title: 'Home',
        hidden: false,
        frame: 'beside',
        blocks: checked.filter((block) => block !== null),
        layouts: whole
          ? {
              desktop: places.map((place, at) => ({
                i: `home-${at}`,
                ...place,
              })),
            }
          : {},
      },
    ],
  };
}
