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
