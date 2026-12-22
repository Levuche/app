/*
 * Pages of the app that show a creator's page to people who aren't
 * signed in and haven't been asked about cookies: the private preview link
 * (/draft/<token>, #21) and a showcase's share link (/showcase/<token>,
 * #565). They load nothing that tracks or reports a visitor: no Buildbase
 * tags or cookie banner, no affiliate referral, no New Relic and no
 * WebMCP tools (src/components/not-on-private-pages.tsx and
 * buildbase-provider.tsx). Their headers (next.config.ts) keep them out of
 * search engines and caches and send no referrer.
 *
 * One exception: a permanent showcase, an example the Levuche team keeps
 * (public on levuche.page too), loads the app's tags and cookie banner, so
 * a visitor from an ad is counted (src/components/showcase-tags.tsx, owner,
 * 20 Dec 2026). Nothing else on this list changes for it.
 */
export const PRIVATE_PATHS = ['/draft/', '/showcase/'] as const;

/** Whether an address of the app is one of those pages. */
export const isPrivatePath = (pathname: string | null | undefined) =>
  !!pathname && PRIVATE_PATHS.some((start) => pathname.startsWith(start));

/**
 * The headers every page under PRIVATE_PATHS sends, a preview's subpages
 * (/draft/<token>/<slug>) and a showcase's named links included: never
 * indexed or archived, never kept by a shared cache, and no referrer, so a
 * link out of the page doesn't hand its private address to another site.
 */
export const PRIVATE_PAGE_HEADERS = [
  {
    key: 'X-Robots-Tag',
    value: 'noindex, nofollow, noarchive, nosnippet, noimageindex',
  },
  { key: 'Cache-Control', value: 'private, no-store' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
];

/** next.config.ts headers(): one rule per private path, every page under it. */
export const privatePageHeaderRules = () =>
  PRIVATE_PATHS.map((start) => ({
    source: `${start}:path*`,
    headers: PRIVATE_PAGE_HEADERS,
  }));
