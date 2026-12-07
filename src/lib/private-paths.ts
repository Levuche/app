/*
 * Pages of the app that show a creator's page to people who aren't
 * signed in and haven't been asked about cookies: the private preview link
 * (/draft/<token>, #21) and a showcase's share link (/showcase/<token>,
 * #565). They load nothing that tracks or reports a visitor: no Buildbase
 * tags or cookie banner, no affiliate referral, no New Relic and no
 * WebMCP tools (src/components/not-on-private-pages.tsx and
 * buildbase-provider.tsx). Their headers (next.config.ts) keep them out of
 * search engines and caches and send no referrer.
 */
export const PRIVATE_PATHS = ['/draft/', '/showcase/'] as const;

/** Whether an address of the app is one of those pages. */
export const isPrivatePath = (pathname: string | null | undefined) =>
  !!pathname && PRIVATE_PATHS.some((start) => pathname.startsWith(start));
