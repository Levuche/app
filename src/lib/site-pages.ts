/*
 * Several pages on one site (#22): the rules a page's name and address keep,
 * the kinds a new page can start as, and the deploy's switch.
 *
 * One site has a home page, at its own address, and up to MAX_PAGES pages in
 * all. Home stays first, shown and at '': the rest can be renamed, moved,
 * hidden, copied and removed. Plain data and functions with relative imports
 * only, so node's test runner and the browser both load it.
 */
import {
  MAX_POLICY_SLUG,
  RESERVED_POLICY_SLUGS,
  slugFrom,
} from './policies.ts';
import type { StarterBlock } from './starter.ts';

/** The most pages a site holds, Home counted. */
export const MAX_PAGES = 10;

/** Refusals the editor and the agents' tools both give. */
export const PAGES_FULL = `A site holds up to ${MAX_PAGES} pages. Remove one to add another.`;
export const PAGE_TAKEN = 'Another page or policy has this address.';
export const PAGES_NOT_YET = 'More pages aren’t offered yet.';

/** The longest name a page takes: it has to fit a menu. */
export const MAX_PAGE_TITLE = 40;

/** AgentChange's blockType when what's put in order is the site's pages. */
export const ORDER_OF_PAGES = 'pages';

/** The deploy's settings, as process.env or a Worker's env holds them. */
export interface SitePagesEnv {
  SITE_PAGES?: string;
  [name: string]: unknown;
}

/**
 * Whether creators may add pages: the deploy's `SITE_PAGES`, a plain
 * variable, "on". Off until a page add-on is on sale (docs/DEPLOY.md), so
 * nobody gets several pages for the price of one. Off, a site that already
 * has several keeps them and can still change or remove them.
 */
export const sitePagesOn = (env: SitePagesEnv) => env.SITE_PAGES === 'on';

/** A page as the strip above the editor shows it. */
export interface PageCard {
  id: string;
  title: string;
  /** The address after the site's own; '' for Home. */
  path: string;
  isHome: boolean;
  hidden: boolean;
  /** Gone from the site at the next publish. */
  removed: boolean;
  /** Visitors can open it now: the live version holds it. */
  live: boolean;
  /** Its own words for search and sharing (#7), or null for the usual. */
  shareTitle: string | null;
  shareDescription: string | null;
}

/** What a page's state is called, in the order that matters most. */
export function pageState(
  page: Pick<PageCard, 'hidden' | 'removed' | 'live'>
): string {
  if (page.removed) return 'Goes at next publish';
  if (page.hidden) return 'Hidden';
  return page.live ? 'Live' : 'Draft';
}

/** What a new page can start as: its name, and the sections it opens with. */
export const PAGE_KINDS = [
  { id: 'shop', label: 'Shop', hint: 'Everything you sell, in one place.' },
  { id: 'classes', label: 'Classes', hint: 'Times, a price, a way to book.' },
  { id: 'guide', label: 'Guide', hint: 'Longer words with headings.' },
  { id: 'about', label: 'About', hint: 'Your story, and how to write to you.' },
  { id: 'other', label: 'Something else', hint: 'Name it yourself.' },
] as const;
export type PageKind = (typeof PAGE_KINDS)[number]['id'];

export const isPageKind = (value: unknown): value is PageKind =>
  PAGE_KINDS.some((kind) => kind.id === value);

/**
 * The sections a new page opens with. Only ones that are finished as they
 * are: the publish checks read every page, so a section still to fill in on
 * a page nobody sees yet would hold back the whole site.
 */
export function pageStart(kind: PageKind, title: string): StarterBlock[] {
  const heading = { type: 'section-heading', props: { title } };
  return kind === 'about'
    ? [heading, { type: 'contact-form', props: {} }]
    : [heading];
}

/** A page's name as typed: one line, spaces tidied. */
export const pageTitle = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

export function pageTitleError(title: string): string | null {
  if (!title) return 'Give this page a name, such as Shop.';
  return title.length > MAX_PAGE_TITLE
    ? `Use a name of up to ${MAX_PAGE_TITLE} characters.`
    : null;
}

/**
 * A page's address in its two parts: the page it's inside ('' for none),
 * and its own end. 'shop/cakes' is cakes, inside shop.
 */
export function pathParts(path: string): { inside: string; end: string } {
  const at = path.lastIndexOf('/');
  return { inside: path.slice(0, Math.max(at, 0)), end: path.slice(at + 1) };
}

/** The address of `end` inside the page at `inside`, or at the top for ''. */
export const pathInside = (inside: string, end: string) =>
  inside ? `${inside}/${end}` : end;

/** The addresses of the pages inside the one at `path`. */
export const pathsInside = (path: string, all: Iterable<string>) =>
  path ? [...all].filter((one) => one.startsWith(`${path}/`)) : [];

/**
 * What's wrong with `path` as a page's address, or null: small letters,
 * digits and dashes, not one Levuche keeps, and not another page's or
 * policy's (`taken`). Two letters alone are kept for a page's languages.
 *
 * A page can be inside one other, as shop/cakes: that one has to be there,
 * and not be inside another itself. `was` is the page's address until now:
 * a page with others inside it stays out of the rest.
 */
export function pagePathError(
  path: string,
  taken: ReadonlySet<string> = new Set(),
  was = ''
): string | null {
  const { inside, end } = pathParts(path);
  if (!inside)
    return pathEndError(path) ?? (taken.has(path) ? PAGE_TAKEN : null);
  if (inside.includes('/'))
    return 'A page can be inside one other page, such as shop/cakes.';
  const wrong = pathEndError(end, true);
  if (wrong) return wrong;
  if (!taken.has(inside) || inside === was)
    return `There’s no page at ${inside} to put this one inside.`;
  if (pathsInside(was, taken).length)
    return 'This page has pages inside it, so it can’t go inside another.';
  return taken.has(path) ? PAGE_TAKEN : null;
}

/** What's wrong with one part of an address, whoever else has it. */
function pathEndError(path: string, inside = false): string | null {
  if (!path) return 'Give this page an address, such as shop.';
  if (path.length > MAX_POLICY_SLUG)
    return `Use an address of up to ${MAX_POLICY_SLUG} characters.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(path))
    return 'Use only small letters, numbers and dashes, such as my-classes.';
  // Only the first part of an address can be one of these.
  if (inside) return null;
  if (/^[a-z]{2}$/.test(path))
    return 'Two letters are kept for languages. Use a longer address.';
  if (RESERVED_POLICY_SLUGS.has(path))
    return `${path} is kept for Levuche. Try another address.`;
  return null;
}

/**
 * A free address for a page called `title`: its name as an address, then
 * with -2, -3… A name with no letters an address takes, one kept for
 * Levuche or two letters alone starts from "page". `inside` is the address
 * of the page it goes inside, if any.
 */
export function freePagePath(
  title: string,
  taken: ReadonlySet<string>,
  inside = ''
): string {
  const wanted = slugFrom(title);
  const base = pagePathError(wanted) === null ? wanted : `page-${wanted}`;
  const start = pagePathError(base) === null ? base : 'page';
  const first = pathInside(inside, start);
  if (!taken.has(first)) return first;
  for (let n = 2; ; n++) {
    const end = `-${n}`;
    const path = pathInside(
      inside,
      `${start.slice(0, MAX_POLICY_SLUG - end.length).replace(/-+$/, '')}${end}`
    );
    if (!taken.has(path)) return path;
  }
}

/**
 * The name of a copy of the page called `title`: "Shop copy", then "Shop
 * copy 2"… when `names` has that already. A copy of a copy counts on, and a
 * long name loses whole words so the end always tells copies apart.
 */
export function copyTitle(title: string, names: ReadonlySet<string>): string {
  const base = title.replace(/ copy( \d+)?$/, '');
  for (let n = 1; ; n++) {
    const end = n === 1 ? ' copy' : ` copy ${n}`;
    const room = MAX_PAGE_TITLE - end.length;
    const cut = base.slice(0, room + 1);
    const start =
      base.length <= room
        ? base
        : cut.includes(' ')
          ? cut.slice(0, cut.lastIndexOf(' '))
          : cut.slice(0, room);
    const name = `${start}${end}`;
    if (!names.has(name)) return name;
  }
}
