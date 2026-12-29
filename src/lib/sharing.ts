/*
 * How a creator's page shows up when its link is shared, in search, and on
 * the sites it links to (#7):
 *
 * - its title and description, set by the creator or taken from the
 *   profile block (its name and tagline);
 * - its sharing picture, drawn from the page's theme, name, tagline and
 *   photo, at an address that holds a hash of those, so a new picture gets a
 *   new address and apps fetch it again;
 * - an optional tag on links to other sites (utm_source), so those sites
 *   can tell the visit came from the creator's page;
 * - the creator's own sharing picture, browser bar colour and site icon
 *   (C17), each optional: without them the page looks as it always has.
 *
 * Plain data and functions, with no React and no @levuche/ui, so the app,
 * the levuche.page Worker and the tests all run them.
 */

import { cleanLink } from './clean-link.ts';

/** The longest title a creator can set; search engines show about 60. */
export const MAX_SHARE_TITLE = 70;
/** The longest description a creator can set; search engines show about 160. */
export const MAX_SHARE_DESCRIPTION = 200;

/** The sharing picture's size: what social apps show best. */
export const SHARE_PICTURE = { width: 1200, height: 630 } as const;

/**
 * Bump when the picture's design changes, so every page gets a new address
 * and apps fetch the new picture.
 */
const PICTURE_DESIGN = 1;

/**
 * What tagged links carry. They go to `utm_source` and `utm_medium`, which
 * every common analytics tool reads, so the visit shows up as a referral
 * from Levuche.
 */
export const LINK_TAG = { utm_source: 'levuche', utm_medium: 'referral' };

/**
 * Where a link to one of Levuche's own sites sits on a creator page or on a
 * levuche.page screen: its `utm_campaign` (docs/FUNNEL.md).
 */
export type LevucheLinkSlot =
  | 'logo'
  | 'made_with'
  | 'terms'
  | 'privacy'
  | 'cookies'
  | 'report'
  | 'claim'
  | 'learn_more'
  | 'badge';

/**
 * A link from levuche.page to Levuche's own sites (levuche.com, the app)
 * with campaign tags, so Levuche's analytics see visits come from creator
 * pages, from which spot, and (with `handle`) from which site. The tags are
 * in the address only: nothing is stored on the visitor's device and
 * nothing about the visitor is in them. The handle is the site's public
 * address. With `ref`, the page owner's affiliate code (only where a link
 * leads visitors to make a page: the badge and "Made with Levuche"), the
 * link also carries `ref=<code>`, so a page made through it is credited to
 * the owner. Any other address is returned as it is.
 */
export function levucheLink(
  href: string,
  slot: LevucheLinkSlot,
  handle?: string,
  ref?: string | null
) {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  url.searchParams.set('utm_source', 'levuche_page');
  url.searchParams.set('utm_medium', 'creator_page');
  url.searchParams.set('utm_campaign', slot);
  if (handle) url.searchParams.set('utm_content', handle);
  const code = ref ? refCode(ref) : null;
  if (code) url.searchParams.set('ref', code);
  return url.href;
}

/**
 * The page owner's affiliate code as a link may carry it (`ref=`, read by
 * Buildbase's captureReferral on levuche.com and in the app): upper case,
 * 3 to 32 of A-Z, 0-9, - and _, or null for anything else.
 */
export function refCode(value: string): string | null {
  const code = value.trim().toUpperCase();
  return /^[A-Z0-9_-]{3,32}$/.test(code) ? code : null;
}

/** The affiliate's code on a buy page's own address (app#1024), if any. */
export const refIn = (action: string): string | undefined =>
  new URLSearchParams(action.split('?')[1] ?? '').get('ref') ?? undefined;

/**
 * Whether a link's `sponsored` setting says it is paid for. It is a choice
 * since @levuche/ui 0.17.0: `false`, `true` ("Ad"), `'affiliate'` or
 * `'hidden'` (paid, with no label). Anything set counts, as ui's own
 * `paidLinkLabel` reads it, so a paid link is never taken for a plain one.
 */
export const isPaidLink = (sponsored: unknown): boolean => Boolean(sponsored);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/**
 * Text without the **bold**, *italic* and _italic_ marks a tagline may
 * carry, as the page draws it (@levuche/ui's plainWords), for places that
 * show plain words: a shared link's description, its picture, search
 * results. Text with no marks comes back as it is. A backslash before a
 * mark keeps the mark.
 */
export function withoutMarks(value: string): string {
  const kept: string[] = [];
  const keep = (char: string) => `\uE000${kept.push(char) - 1}\uE000`;
  const out = value
    .replace(/\\([*_[\]()\\])/g, (_, char: string) => keep(char))
    .split('\n')
    .map((line) =>
      line
        .replace(/\*\*(?=\S)(.+?)\*\*/g, '$1')
        .replace(/\*(?=\S)([^*]*?\S)\*/g, '$1')
        .replace(
          /(^|[^\p{L}\p{N}])_(?=\S)([^_]*?\S)_(?![\p{L}\p{N}])/gu,
          '$1$2'
        )
    )
    .join('\n');
  return out.replace(/\uE000(\d+)\uE000/g, (_, at: string) => kept[+at]!);
}

/** The parts of a page this file reads. */
interface SharedPage {
  blocks: { type: string; props: Record<string, unknown> }[];
  shareTitle?: string | null;
  shareDescription?: string | null;
}

/**
 * The profile block's name, tagline (without its marks) and photo, where the
 * page has one.
 */
export function profile(page: Pick<SharedPage, 'blocks'>) {
  const header = page.blocks.find((block) => block.type === 'creator-header');
  const props = isRecord(header?.props) ? header.props : {};
  const avatar = text(props.avatar);
  return {
    name: text(props.name),
    tagline: text(
      typeof props.tagline === 'string' ? withoutMarks(props.tagline) : null
    ),
    photo: avatar && /^https:\/\/\S+$/i.test(avatar) ? avatar : null,
  };
}

/**
 * A title or description as the creator typed it: one line, trimmed, cut
 * to `max`. Null when it's empty, so the profile's is used.
 */
export function cleanShareText(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const line = value.replace(/\s+/g, ' ').trim();
  return line ? line.slice(0, max) : null;
}

/** Words as one plain line: no marks, no line breaks. */
const oneLine = (value: string) =>
  withoutMarks(value).replace(/\s+/g, ' ').trim();

/** Search engines show about this much of a description. */
const SHOWN_DESCRIPTION = 160;

/** Cut to what search engines show, at a word. */
function shownDescription(words: string): string {
  if (words.length <= SHOWN_DESCRIPTION) return words;
  const cut = words.slice(0, SHOWN_DESCRIPTION);
  const at = cut.lastIndexOf(' ');
  return `${(at > 0 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '')}…`;
}

/**
 * Sections whose words don't say what a page is about, or that a visitor
 * has to do something to see: never a page's description.
 */
const NOT_ABOUT_THE_PAGE = new Set([
  'creator-header',
  // Its line is read before these, and its title is mostly the page's name.
  'section-heading',
  'social-icons',
  'locked-link',
  'message-card',
  'form-section',
  'contact-form',
  'newsletter-band',
]);

/** The setting a section says what it's about in, best first. */
const ABOUT = ['description', 'body', 'intro', 'message', 'text', 'detail'];
/** What one thing in a list is called. */
const CALLED = ['question', 'title', 'name', 'label'];

/**
 * What's on a page with no Text section or Heading line: the first section
 * that describes itself, or else the names of what's there ("Do you
 * deliver? Can I order for tomorrow?", "Sourdough, Cinnamon rolls"). Only
 * from sections everyone sees. Null when nothing on it has words.
 */
function whatsThere(page: Pick<SharedPage, 'blocks'>): string | null {
  const shown = page.blocks.filter(
    (block) =>
      isRecord(block.props) &&
      !NOT_ABOUT_THE_PAGE.has(block.type) &&
      !block.props.showWhen &&
      !block.props.membersOnly
  );
  for (const { props } of shown)
    for (const name of ABOUT) {
      const words = text(props[name]);
      // Words with JSON in them are a document, not a line to read.
      if (words && !words.startsWith('{')) return oneLine(words);
    }
  const names = new Set<string>();
  const called = (props: Record<string, unknown>) => {
    const own = CALLED.map((name) => text(props[name])).find(Boolean);
    if (own) names.add(oneLine(own));
  };
  for (const { props } of shown) {
    const lists = Object.values(props)
      .filter(Array.isArray)
      .map((list) => list.filter(isRecord))
      .filter((list) => list.length);
    if (lists.length) for (const item of lists.flat()) called(item);
    else called(props);
  }
  let said = '';
  for (const name of names)
    said += said ? `${/[.?!…]$/.test(said) ? ' ' : ', '}${name}` : name;
  return said || null;
}

/**
 * The first words a visitor reads on a page: its first Text section, or
 * else the line under its first Heading, or else what's there
 * (`whatsThere`). One line, without marks, cut at a word. Null when nothing
 * on it has words.
 */
function firstWords(page: Pick<SharedPage, 'blocks'>): string | null {
  const first = (type: string, name: string) => {
    for (const block of page.blocks) {
      if (block.type !== type || !isRecord(block.props)) continue;
      const words = text(block.props[name]);
      if (words) return oneLine(words);
    }
    return null;
  };
  const words =
    first('text-block', 'text') ??
    first('section-heading', 'detail') ??
    whatsThere(page);
  return words && shownDescription(words);
}

/**
 * A page beside Home with no words of its own, such as one of pictures: its
 * name and what its owner does ("Gallery: Small-batch bread in Portland"),
 * so a search result says something true of it. Null with no tagline.
 */
export function describedByHome(
  page: { path: string; title: string },
  pages: readonly (SharedPage & { path: string })[]
): string | null {
  const face = facePage(pages);
  const line = page.path && face ? profile(face).tagline : null;
  return line && shownDescription(oneLine(`${page.title}: ${line}`));
}

/**
 * The page's title and description: the creator's own, or else the
 * profile's name (or the handle) and tagline. A page with no tagline, as
 * most beside Home, is described by its own first words.
 */
export function shareText(page: SharedPage, handle: string) {
  const { name, tagline } = profile(page);
  return {
    title: text(page.shareTitle) ?? name ?? handle,
    description: text(page.shareDescription) ?? tagline ?? firstWords(page),
  };
}

/**
 * The page that says whose site it is: Home when it has a profile with a
 * name, else the first page that has one, since any page can be Home (#22).
 * Undefined when the site has no Home.
 */
export function facePage<Page extends SharedPage & { path: string }>(
  pages: readonly Page[]
): Page | undefined {
  const home = pages.find((page) => page.path === '');
  if (!home || profile(home).name) return home;
  return pages.find((page) => profile(page).name) ?? home;
}

/** The site's name: Home's own title, else its owner's, else the handle. */
export function siteName(
  pages: readonly (SharedPage & { path: string })[],
  handle: string
): string {
  const home = pages.find((page) => page.path === '');
  const face = facePage(pages);
  return text(home?.shareTitle) ?? (face && profile(face).name) ?? handle;
}

/**
 * The site's short name, which Google shows above each result: the name in
 * Home's profile, else as `siteName`. Not `siteName` alone, whose title
 * can be a whole line; Google passes over a long name and shows the address
 * ("levuche.page") in its place.
 */
export function searchName(
  pages: readonly (SharedPage & { path: string })[],
  handle: string
): string {
  const home = pages.find((page) => page.path === '');
  return (home && profile(home).name) ?? siteName(pages, handle);
}

/**
 * The home page's title in a browser's tab and in search results (#682):
 * the creator's own, or else their name and what they do ("Nova Lane:
 * Designer, teacher and maker"), since a name alone tells a searcher
 * nothing. A long tagline is cut at a word. The sharing card keeps the name
 * (`shareText`), as its description is the tagline already.
 */
export function searchTitle(page: SharedPage, handle: string): string {
  const { title } = shareText(page, handle);
  const { name, tagline } = profile(page);
  const line = tagline?.replace(/\s+/g, ' ').replace(/[.\s]+$/, '');
  if (text(page.shareTitle) || !name || !line) return title;
  const whole = `${name}: ${line}`;
  if (whole.length <= MAX_SHARE_TITLE) return whole;
  const cut = whole.slice(0, MAX_SHARE_TITLE);
  const at = cut.lastIndexOf(' ');
  // Not even one word of it fits.
  if (at <= name.length + 1) return name;
  return `${cut.slice(0, at).replace(/[\s,;:–—-]+$/, '')}…`;
}

/**
 * The creator's own sharing look (C17), site-wide and part of the draft:
 *
 * - picture: shown when the site's link is shared, in place of the one
 *   drawn from the profile, cut to 1200 × 630;
 * - barColor: the colour phones paint their browser's bar on the site
 *   (theme-color), as #rrggbb;
 * - icon: the site's icon in browser tabs, bookmarks and on home screens,
 *   in place of Levuche's, cut to a square.
 *
 * Null leaves each as it was before C17. The pictures are addresses the
 * app checked (isPictureAddress in src/lib/pictures.ts): on https, or
 * uploaded here.
 */
export interface SharingLook {
  picture: string | null;
  barColor: string | null;
  icon: string | null;
}

/** Whether two sharing looks are the same; null is never the same. */
export const sameLook = (a: SharingLook | null, b: SharingLook) =>
  a !== null &&
  a.picture === b.picture &&
  a.barColor === b.barColor &&
  a.icon === b.icon;

/** A page's own title and description for search and sharing (#7). */
export interface ShareWords {
  title: string | null;
  description: string | null;
}

export const NO_SHARING_LOOK: SharingLook = {
  picture: null,
  barColor: null,
  icon: null,
};

/**
 * A colour as #rrggbb in small letters (a #rgb one is written out), or
 * null when it isn't one.
 */
export function barColorHex(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const typed = value.trim().toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(typed);
  if (short)
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`;
  return /^#[0-9a-f]{6}$/.test(typed) ? typed : null;
}

/** An address the page may point to: on http(s), with no spaces. */
const webAddress = (value: unknown) =>
  typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim())
    ? value.trim()
    : null;

/**
 * A saved sharing look as the page may use it: web addresses and a plain
 * colour only, anything else dropped. Versions published before C17 have
 * none, which leaves the page as it was.
 */
export function readSharingLook(raw: unknown): SharingLook {
  const look = isRecord(raw) ? raw : {};
  return {
    picture: webAddress(look.sharePicture),
    barColor: barColorHex(look.barColor),
    icon: webAddress(look.siteIcon),
  };
}

/** Everything the sharing picture is drawn from. */
export interface ShareCard {
  name: string;
  tagline: string | null;
  /** The profile photo, on https; null shows the name's initials. */
  photo: string | null;
  /** The page's address as visitors type it, without https://. */
  address: string;
  /** The creator's theme, as saved (SiteTheme in @levuche/ui). */
  theme: Record<string, unknown>;
  /**
   * The creator's own sharing picture (C17), shown whole in place of the
   * drawn card. Missing (not null) when there's none, so the hash of a card
   * saved before C17 stays the same.
   */
  picture?: string;
}

export function shareCard(
  page: SharedPage,
  theme: Record<string, unknown>,
  { handle, base }: { handle: string; base: string },
  picture: string | null = null
): ShareCard {
  const { name, tagline, photo } = profile(page);
  const own = webAddress(picture);
  return {
    name: name ?? handle,
    tagline,
    photo,
    address: base.replace(/^https?:\/\//, ''),
    theme: isRecord(theme) ? theme : {},
    ...(own ? { picture: own } : {}),
  };
}

/**
 * The sharing picture of a page beside Home that has no profile of its own:
 * the site's card with the page's name on it, the owner's under it and the
 * page's own address, so a link to the shop doesn't look like a link to
 * Home. The creator's own sharing picture (C17) is every page's, as is.
 */
export function pageShareCard(
  site: ShareCard,
  page: SharedPage & { path: string; title: string }
): ShareCard {
  if (!page.path || site.picture || profile(page).name) return site;
  return {
    ...site,
    name: text(page.shareTitle) ?? page.title,
    tagline: site.name,
    address: `${site.address}/${page.path}`,
  };
}

/**
 * A short hash of what the picture is drawn from: the same card gives the
 * same address, and any change gives a new one.
 */
export async function shareHash(card: ShareCard): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([PICTURE_DESIGN, card]))
  );
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/**
 * The sharing picture's path inside a site: share-<hash>.png for the card
 * drawn from the profile, share-<hash>.jpg for the creator's own picture
 * (C17), which is sent as a photo.
 */
export const sharePicturePath = (
  hash: string,
  card?: Pick<ShareCard, 'picture'>
) => `share-${hash}.${card?.picture ? 'jpg' : 'png'}`;

/** The hash in a sharing picture's path, or null for any other path. */
export function sharePictureHash(path: string): string | null {
  return /^share-([0-9a-f]{16})\.(?:png|jpg)$/.exec(path)?.[1] ?? null;
}

/** The site icon's size (C17): what phones ask for on a home screen. */
export const SITE_ICON_SIDE = 180;

/**
 * A short hash of the creator's site icon (C17), so a new icon gets a new
 * address and browsers fetch it again.
 */
export async function iconHash(icon: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(['icon', 1, icon]))
  );
  return Array.from(new Uint8Array(digest).slice(0, 8), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
}

/** The creator's site icon's path inside a site: icon-<hash>.png. */
export const siteIconPath = (hash: string) => `icon-${hash}.png`;

/** The hash in a site icon's path, or null for any other path. */
export function siteIconHash(path: string): string | null {
  return /^icon-([0-9a-f]{16})\.png$/.exec(path)?.[1] ?? null;
}

/**
 * Which page and section a tagged link is on (#459): the page's handle as
 * `utm_campaign` and the section's block type as `utm_content`, so the site
 * it opens can tell one creator, and one spot on the page, from another.
 * Both are public: the page's own address and the kind of section.
 */
export type LinkPlace = { handle?: string; blockType?: string };

/**
 * Whether a link may carry the tag: a page on another site, not one of
 * Levuche's own, and not one the creator already tagged (any utm_ part or a
 * ref=). Null when it may not; otherwise the tagged address, with the
 * page's handle and the section's type when given (`LinkPlace`).
 */
export function taggedHref(
  href: string,
  ownHosts: readonly string[],
  place: LinkPlace = {}
) {
  let url: URL;
  try {
    // An app's share parts (utm_ among them) go first, so the link is
    // tagged as Levuche's rather than skipped as already tagged (#290).
    url = new URL(cleanLink(href.trim()));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase();
  if (
    ownHosts.includes(host) ||
    host === 'levuche.com' ||
    host.endsWith('.levuche.com') ||
    host === 'levuche.page' ||
    host.endsWith('.levuche.page')
  )
    return null;
  for (const key of url.searchParams.keys())
    if (/^utm_/i.test(key) || key.toLowerCase() === 'ref') return null;
  for (const [key, value] of Object.entries(LINK_TAG))
    url.searchParams.set(key, value);
  if (place.handle) url.searchParams.set('utm_campaign', place.handle);
  if (place.blockType) url.searchParams.set('utm_content', place.blockType);
  return url.href;
}

/**
 * A page's blocks with the tag on every link to another site (taggedHref),
 * each with the page's `handle` and its own block's type (#459).
 * A link marked paid or affiliate (`sponsored`, on the link or its whole
 * block) is left as it is: those links usually carry their own code, which
 * extra parts can break. Any of the setting's "Yes" choices counts (`true`,
 * `'affiliate'`, `'hidden'`: @levuche/ui 0.17.0). Nothing else in the
 * blocks changes.
 */
export function tagOutboundLinks<
  T extends { type?: string; props: Record<string, unknown> },
>(blocks: T[], ownHosts: readonly string[], handle?: string): T[] {
  const walk = (value: unknown, place: LinkPlace): unknown => {
    if (Array.isArray(value)) return value.map((one) => walk(one, place));
    if (!isRecord(value) || isPaidLink(value.sponsored)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        key === 'href' && typeof inner === 'string'
          ? (taggedHref(inner, ownHosts, place) ?? inner)
          : walk(inner, place),
      ])
    );
  };
  return blocks.map((block) => ({
    ...block,
    props: walk(block.props, { handle, blockType: block.type }) as Record<
      string,
      unknown
    >,
  }));
}

/**
 * The creator's own footer links (C13 small links, and policies linked on
 * another site) with the same tag as the page's sections (taggedHref), as
 * `utm_content=footer`. Links to the site itself, to Levuche, mailto: and
 * ones the creator already tagged stay as they are.
 */
export function tagFooterLinks<T extends { href: string }>(
  links: T[],
  ownHosts: readonly string[],
  handle?: string
): T[] {
  return links.map((link) => ({
    ...link,
    href:
      taggedHref(link.href, ownHosts, { handle, blockType: 'footer' }) ??
      link.href,
  }));
}
