/*
 * Links between a site's own pages (#22). A creator picks one of their pages
 * for a link, and it's kept as its path alone: `/shop`, or `/` for Home. So
 * it still works after a new handle or a domain of the page's own, opens in
 * the same tab and is never tagged as a link to another site.
 *
 * On a page's own host such a link needs nothing. Where the site sits under a
 * path (the dev host's `/<handle>`, a preview link, the app's own frames),
 * `withOwnLinks` puts that path in front. `brokenPageLinks` lists the links
 * that go to a page the site hasn't got, for Publish.
 *
 * Plain data and functions with relative imports only, so the sites Worker,
 * the app, the editor and node's test runner all load it.
 */
import { blockPanel, RICH_TEXT, textLinks } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import { readFooter } from './footer.ts';
import { RESERVED_POLICY_SLUGS } from './policies.ts';

/** The settings a visitor follows, which may go to one of the site's pages. */
const PAGE_LINKS: ReadonlySet<string> = new Set(['href', 'next']);

/** Links that only ever go to other sites: social profiles and app stores. */
const ELSEWHERE: ReadonlySet<string> = new Set([
  'social-icons',
  'social-card',
  'app-badges',
]);

/** Whether a section's link setting offers the site's own pages. */
export const offersPages = (type: string | undefined, setting: string) =>
  PAGE_LINKS.has(setting) && !(type && ELSEWHERE.has(type));

/** What a link picker and the checks know of the site. */
export interface OwnSite {
  /** The pages it can link to, Home first. */
  pages: readonly { path: string; title: string; hidden: boolean }[];
  /**
   * Every address that opens something: its pages, its policies, and the old
   * addresses that send visitors on.
   */
  known: readonly string[];
  /** Where the site is, with no https://: its handle's address, its domain. */
  addresses: readonly string[];
}

/** `/shop`, not `//host` or `/\host`, which leave the site. */
const ROOTED = /^\/(?![/\\])/;

/** The link to a page: `/` for Home. */
export const pageLink = (path: string) => `/${path}`;

/**
 * The page a link asks this site for ('' is Home), or null when it goes
 * elsewhere: a path, or the site's whole address as a creator pastes it.
 */
export function ownPath(
  href: string,
  addresses: readonly string[]
): string | null {
  const typed = href.trim();
  let path: string | null = null;
  if (ROOTED.test(typed)) path = typed.split(/[?#]/)[0];
  else if (/^https?:\/\//i.test(typed)) {
    const url = URL.parse(typed);
    const whole = url ? `${url.host}${url.pathname}`.toLowerCase() : '';
    for (const address of addresses) {
      const at = address.toLowerCase();
      if (whole === at || whole.startsWith(`${at}/`))
        path = whole.slice(at.length);
    }
  }
  if (path === null) return null;
  try {
    path = decodeURIComponent(path);
  } catch {
    // Read as typed.
  }
  return path.toLowerCase().split('/').filter(Boolean).join('/');
}

/**
 * Whether something answers at `path`: a page, a policy, an old address that
 * sends visitors on, an address Levuche keeps on every site (`/order`), or a
 * file (`robots.txt`), which no page's address looks like.
 */
export function opensHere(path: string, known: ReadonlySet<string>): boolean {
  const [first] = path.split('/');
  return (
    path === '' ||
    known.has(path) ||
    path.includes('.') ||
    RESERVED_POLICY_SLUGS.has(first)
  );
}

/** What's said of a link to a page that isn't there. */
export const goneWords = (path: string) =>
  `It links to /${path}, and your site has no page there.`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every link in a section that a visitor follows, as typed. */
function followed(type: string, props: unknown): string[] {
  const found: string[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (isRecord(value))
      for (const [key, inner] of Object.entries(value))
        if (PAGE_LINKS.has(key) && typeof inner === 'string') found.push(inner);
        else walk(inner);
  };
  walk(props);
  return [...found, ...textLinks(type, props)];
}

export interface BrokenLinks {
  /** The section to open; null for the footer, which is in Settings. */
  blockId: string | null;
  label: string;
  page?: { id: string; title: string };
  /** Each page that isn't there, in plain words. */
  what: string[];
}

/** The draft's sections, and its footer, that link to a page it hasn't got. */
export function brokenPageLinks(
  draft: SiteSnapshot,
  { known, addresses }: Pick<OwnSite, 'known' | 'addresses'>
): BrokenLinks[] {
  const there = new Set(known);
  const gone = (links: string[]) => [
    ...new Set(
      links
        .map((href) => ownPath(href, addresses))
        .filter((path) => path !== null && !opensHere(path, there))
        .map((path) => goneWords(path as string))
    ),
  ];
  const found: BrokenLinks[] = [];
  const several = draft.pages.length > 1;
  for (const page of draft.pages)
    for (const block of page.blocks) {
      const what = gone(followed(block.type, block.props));
      if (what.length)
        found.push({
          blockId: block.id,
          label: blockPanel(block.type)?.label ?? block.type,
          ...(several ? { page: { id: page.id, title: page.title } } : {}),
          what,
        });
    }
  const footer = gone(
    (readFooter(draft.legal).menu ?? []).map((link) => link.href)
  );
  if (footer.length)
    found.push({ blockId: null, label: 'Footer', what: footer });
  return found;
}

/**
 * `blocks` with each link kept as a path (`/shop`) sent through `to`, which
 * answers where that page is here. Used only where the site sits under a
 * path; everything else in the blocks is left alone.
 */
export function withOwnLinks<
  T extends { type: string; props: Record<string, unknown> },
>(blocks: T[], to: (link: string) => string): T[] {
  const link = (href: string) =>
    ROOTED.test(href.trim()) ? to(href.trim()) : href;
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (!isRecord(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [
        key,
        PAGE_LINKS.has(key) && typeof inner === 'string'
          ? link(inner)
          : walk(inner),
      ])
    );
  };
  return blocks.map((block) => {
    const props = walk(block.props) as Record<string, unknown>;
    // Formatted text keeps its links inside a string: `[words](/shop)`, or
    // the editor's own document.
    for (const name of RICH_TEXT[block.type] ?? []) {
      const text = props[name];
      if (typeof text === 'string')
        props[name] = text
          .replace(
            /(\]\()(\/(?![/\\])[^)\s]*)/g,
            (_, before: string, href: string) => `${before}${to(href)}`
          )
          .replace(
            /("href":")(\/(?![/\\])[^"\\]*)/g,
            (_, before: string, href: string) => `${before}${to(href)}`
          );
    }
    return { ...block, props };
  });
}

/** Where `base` (a path, or a whole address) starts on its host. */
const rootOf = (base: string) =>
  (base.startsWith('/') ? base : new URL(base).pathname).replace(/\/+$/, '');

/** A link as it opens on a site at `base`: a page's path starts there. */
export const ownHref = (href: string, base: string) =>
  ROOTED.test(href) ? `${rootOf(base)}${href}`.replace(/(?<=.)\/$/, '') : href;

/** `withOwnLinks` for a site at `base`; as they are on a host of its own. */
export const withOwnBase = <
  T extends { type: string; props: Record<string, unknown> },
>(
  blocks: T[],
  base: string
): T[] =>
  rootOf(base) ? withOwnLinks(blocks, (link) => ownHref(link, base)) : blocks;
