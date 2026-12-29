/*
 * The menu that joins a site's pages (#6): what it says, from the version
 * or draft being drawn. Home and every page that isn't hidden, in menu
 * order (one inside another right after it), each with a fact from the page itself ("4 items", "Sat 9 Jan"), so
 * a visitor knows what's behind a name before pressing it. A site with only
 * Home to show has no menu and looks as it always did.
 *
 * Plain functions with relative imports only, for the sites Worker, the app
 * and Node's tests.
 */
import { facePage, profile } from './sharing.ts';

/** The parts of a page this file reads. */
export interface MenuPage {
  path: string;
  title: string;
  hidden?: boolean;
  blocks: { type: string; props: Record<string, unknown> }[];
}

export interface MenuLink {
  title: string;
  href: string;
  /** What's there: its next date, how many things it offers, or null. */
  fact: string | number | null;
  current: boolean;
  /** How many of the menu's own pages it's inside: 0 for most. */
  depth: number;
}

/**
 * How the menu looks (docs/SITES.md): Shelf, the names in a bar; Big index,
 * one button that opens them all; Side, the names beside the page.
 */
export type SiteMenuStyle = 'shelf' | 'index' | 'side';

export interface SiteMenuContent {
  /** The creator's name and photo, for the link home. */
  name: string;
  photo: string | null;
  home: MenuLink;
  pages: MenuLink[];
}

/** Sections that offer one thing each. */
const OFFERS = new Set([
  'pack-row',
  'featured-pack',
  'service-card',
  'booking-card',
  'membership-card',
  'pricing-table',
  'lead-magnet',
]);
/** Sections that list things, and the setting the list is in. */
const LISTS: Record<string, string> = {
  collection: 'items',
  'top-picks': 'picks',
};

const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.filter((one) => typeof one === 'object' && one !== null)
    : [];

/** The next event's date as its creator wrote it, or null. */
function nextDate(page: MenuPage, now: Date): string | null {
  const coming = page.blocks
    .filter((block) => block.type === 'event-list')
    .flatMap((block) => list(block.props.data))
    .map((event) => ({
      date: typeof event.date === 'string' ? event.date.trim() : '',
      at: Date.parse(String(event.dateTime ?? '')),
    }))
    .filter((event) => event.date && event.at >= now.getTime())
    .sort((a, b) => a.at - b.at);
  return coming[0]?.date ?? null;
}

/**
 * What a page's line in the menu says: its next date, else how many things
 * it offers, else nothing.
 */
export function pageFact(
  page: MenuPage,
  now = new Date()
): string | number | null {
  const date = nextDate(page, now);
  if (date) return date;
  const offers = page.blocks.reduce(
    (sum, block) =>
      sum +
      (OFFERS.has(block.type)
        ? 1
        : LISTS[block.type]
          ? list(block.props[LISTS[block.type]]).length
          : 0),
    0
  );
  return offers || null;
}

/**
 * The menu's pages with each one inside another ("shop/cakes") right after
 * the page it's in ("shop"), and how deep it is. The creator's own order
 * holds among the rest. A page whose parent isn't in the menu (hidden, or
 * gone) stands on its own.
 */
function underTheirOwn<Page extends MenuPage>(
  pages: readonly Page[]
): { page: Page; depth: number }[] {
  const paths = new Set(pages.map((page) => page.path));
  const parentOf = (path: string): string | null => {
    for (
      let at = path.lastIndexOf('/');
      at > 0;
      at = path.lastIndexOf('/', at - 1)
    ) {
      const above = path.slice(0, at);
      if (paths.has(above)) return above;
    }
    return null;
  };
  const inside = (parent: string | null, depth: number) =>
    pages
      .filter((page) => parentOf(page.path) === parent)
      .flatMap((page): { page: Page; depth: number }[] => [
        { page, depth },
        ...inside(page.path, depth + 1),
      ]);
  return inside(null, 0);
}

/**
 * The menu for a page of `pages` at `at` ('' for Home, a policy's address
 * for a policy), or null when there's only Home to show.
 */
export function siteMenu(
  pages: readonly MenuPage[],
  {
    base,
    at,
    handle,
    now = new Date(),
    href = (path) => `${base}/${path}`,
  }: {
    /** The site's address here, no slash at the end. */
    base: string;
    at: string;
    handle: string;
    now?: Date;
    /** A page's address, where it isn't `base` and its path. */
    href?: (path: string) => string;
  }
): SiteMenuContent | null {
  const home = pages.find((page) => page.path === '');
  const shown = pages.filter((page) => page.path !== '' && !page.hidden);
  if (!home || shown.length === 0) return null;
  const { name, photo } = profile(facePage(pages) ?? home);
  return {
    name: name ?? handle,
    photo,
    home: {
      title: home.title,
      href: href(''),
      fact: null,
      current: at === '',
      depth: 0,
    },
    pages: underTheirOwn(shown).map(({ page, depth }) => ({
      title: page.title,
      href: href(page.path),
      fact: pageFact(page, now),
      current: page.path === at,
      depth,
    })),
  };
}

/**
 * A page's name when nothing on it says it as a title: a page beside Home
 * with no profile, whose name is the page's h1 (CreatorPage's `title`).
 */
export const untitled = (page: MenuPage): string | null =>
  page.path && !page.blocks.some((block) => block.type === 'creator-header')
    ? page.title
    : null;
