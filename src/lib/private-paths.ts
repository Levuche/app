/*
 * Pages of the app that show a creator's page to people who aren't
 * signed in and haven't been asked about cookies: the private preview link
 * (/draft/<token>, #21) and a showcase's share link (/showcase/<token>,
 * #565). The Preview screen's frame (/view/<id>/..., src/lib/page-view.ts)
 * is drawn for the page's own team, signed in, but it's the creator's page
 * too, so it's treated the same way. They load nothing that tracks or reports a visitor: no Buildbase
 * tags or cookie banner, no affiliate referral, no New Relic and no
 * WebMCP tools (src/components/not-on-private-pages.tsx and
 * buildbase-provider.tsx). Their headers (next.config.ts) keep them out of
 * search engines and caches and send no referrer.
 *
 * /stop-emails/<code> (#279) isn't a creator's page but the app's own: the
 * link that ends a creator's emails to one buyer. Its address is that
 * buyer's, so nothing there tracks either. /confirm-news/<code> is the same
 * for someone who signed up on a page.
 *
 * One exception: a permanent showcase, an example the Levuche team keeps
 * (public on levuche.page too), loads the app's tags and cookie banner, so
 * a visitor from an ad is counted (src/components/showcase-tags.tsx, owner,
 * 20 Dec 2026). Nothing else on this list changes for it.
 */
export const PRIVATE_PATHS = [
  '/draft/',
  '/showcase/',
  '/view/',
  '/stop-emails/',
  '/confirm-news/',
] as const;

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

/**
 * The creator's page on these links is drawn in a sandbox: an origin of
 * its own, apart from the app's. Scripts, forms, links that open a tab and
 * downloads still work. A draft's pages are sandboxed whole (they hold no
 * form of the app's). A showcase's link draws its badge, Claim, Remove and
 * an example's tags on the app's origin, with the page in a sandboxed
 * frame at the same address with ?frame=1 (showcase-view.tsx), which may
 * be framed by the app alone. A sandbox can't be report-only, so it's sent
 * on every deploy; where the app's own policy is enforced it goes in the
 * same header, since Next.js keeps only the last header of a name.
 */
export const PRIVATE_PAGE_SANDBOX =
  'sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads';

/**
 * The Preview screen's frame (src/lib/page-view.ts, VIEW_FRAME_SANDBOX):
 * an origin of its own, as above, but no form sends and no download
 * starts. It's shown to the page's team, who may change the page; nothing
 * on it is for them to send.
 */
export const VIEW_PAGE_SANDBOX =
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox';

/**
 * The app's build files, fonts included, for a sandboxed page: fonts load
 * in CORS mode, and the page's origin isn't the app's. They're public
 * anyway. Here for `next start`; public/_headers says the same on
 * Cloudflare.
 */
export const BUILD_FILE_HEADER_RULE = {
  source: '/_next/static/:path*',
  headers: [{ key: 'Access-Control-Allow-Origin', value: '*' }],
};

type Header = { key: string; value: string };
type Rule = {
  source: string;
  has?: { type: 'query'; key: string; value: string }[];
  headers: Header[];
};

/**
 * next.config.ts headers(), after the app's own: the private headers on
 * every page under PRIVATE_PATHS, the sandbox on a draft's pages and a
 * showcase's frame, and the build files' CORS. `policy` is the app's own
 * Content-Security-Policy, `enforced` whether it's sent as one or only
 * reported.
 */
export function privatePageHeaderRules({
  policy,
  enforced,
}: {
  policy: string;
  enforced: boolean;
}): Rule[] {
  const sandboxed = (own: string): Header[] =>
    enforced
      ? [
          {
            key: 'Content-Security-Policy',
            value: `${own}; ${PRIVATE_PAGE_SANDBOX}`,
          },
        ]
      : [
          { key: 'Content-Security-Policy', value: PRIVATE_PAGE_SANDBOX },
          { key: 'Content-Security-Policy-Report-Only', value: own },
        ];
  // The showcase's frame may be framed by the app, and only by the app.
  const framable = policy.replace(
    "frame-ancestors 'none'",
    "frame-ancestors 'self'"
  );
  return [
    ...PRIVATE_PATHS.map((start) => ({
      source: `${start}:path*`,
      headers: PRIVATE_PAGE_HEADERS,
    })),
    { source: '/draft/:path*', headers: sandboxed(policy) },
    // The Preview screen's frame: framed by the app alone, and with no
    // forms (VIEW_FRAME_SANDBOX).
    {
      source: '/view/:path*',
      headers: [
        ...(enforced
          ? [
              {
                key: 'Content-Security-Policy',
                value: `${framable}; ${VIEW_PAGE_SANDBOX}`,
              },
            ]
          : [
              {
                key: 'Content-Security-Policy',
                value: `${VIEW_PAGE_SANDBOX}; frame-ancestors 'self'`,
              },
              { key: 'Content-Security-Policy-Report-Only', value: framable },
            ]),
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      ],
    },
    {
      source: '/showcase/:path*',
      has: [{ type: 'query', key: 'frame', value: '1' }],
      headers: [
        ...(enforced
          ? sandboxed(framable)
          : [
              {
                key: 'Content-Security-Policy',
                value: `${PRIVATE_PAGE_SANDBOX}; frame-ancestors 'self'`,
              },
              { key: 'Content-Security-Policy-Report-Only', value: framable },
            ]),
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      ],
    },
    BUILD_FILE_HEADER_RULE,
  ];
}
