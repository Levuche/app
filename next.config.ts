import type { NextConfig } from 'next';
import { initOpenNextCloudflareForDev } from '@opennextjs/cloudflare';
import { TAG_SCRIPT_ORIGINS } from '@buildbase/sdk/tracking';
import {
  DISCOVERY_LINK_HEADER,
  MARKDOWN_ACCEPT,
  signInCookieName,
} from './src/lib/agent-discovery.ts';
import { CRISP_CONNECT_ORIGINS, CRISP_SCRIPT_ORIGIN } from './src/lib/crisp.ts';
import { CATALOGUE_FONT_ORIGIN } from './src/lib/font-origin.ts';
import { EDITOR_PLAYER_ORIGINS } from './src/lib/editor-players.ts';
import { BILLING_REDIRECTS } from './src/lib/notification-link.ts';
import { appPlayerBase } from './src/lib/courses/player/address.ts';
import { previewOrigin } from './src/lib/preview-link.ts';
import { privatePageHeaderRules } from './src/lib/private-paths.ts';
import {
  NEW_RELIC_CONNECT_ORIGINS,
  NEW_RELIC_SCRIPT_ORIGIN,
} from './src/lib/new-relic.ts';

/** Only app.levuche.com enforces the policy; app-dev and previews report. */
const isProductionApp =
  (process.env.NEXT_PUBLIC_APP_URL?.trim() || '').replace(/\/+$/, '') ===
  'https://app.levuche.com';

/** The Buildbase API: sign-in, workspaces, and the account and team screens. */
const buildbaseApi = new URL(
  process.env.NEXT_PUBLIC_BUILDBASE_SERVER_URL?.trim() ||
    'https://api.console.buildbase.app'
).origin;
/**
 * The same host for Buildbase's live connection, which tells the bell that a
 * notification came: an https entry doesn't cover wss in a browser's reading.
 */
const buildbaseLive = buildbaseApi.replace(/^http/, 'ws');

/**
 * Stripe's card fields, which Buildbase's billing screens put on the page
 * when a creator adds or changes how they pay.
 */
const stripe = {
  // connect-js.stripe.com: Stripe's own set-up, payouts and refund screens
  // inside Buildbase's seller screens (Start selling and Settings > Selling,
  // #187), loaded only when one of those opens.
  script: 'https://js.stripe.com https://connect-js.stripe.com',
  frame:
    'https://js.stripe.com https://hooks.stripe.com https://connect-js.stripe.com',
  connect: 'https://api.stripe.com',
};

/**
 * Cloudflare Web Analytics, which Cloudflare adds to app.levuche.com's pages
 * itself: the beacon script, and the host it sends page views to.
 */
const cloudflareAnalytics = {
  script: 'https://static.cloudflareinsights.com',
  connect: 'https://cloudflareinsights.com',
};

/**
 * The hosts the tags from Buildbase's Tracking & tags load from and report
 * to, the same list as levuche.com's. The script hosts come from the SDK, so
 * they follow the providers it supports. The others are the hosts Buildbase
 * measured for Google (GA4, Tag Manager, Google Ads); any other pixel's
 * reporting host shows as refused on app-dev, where the policy is
 * report-only, and gets added here.
 */
const tagScriptHosts = [
  ...TAG_SCRIPT_ORIGINS,
  'https://googleads.g.doubleclick.net',
  // Microsoft Clarity, which the SDK's list misses (#161).
  'https://scripts.clarity.ms',
];
const tagConnectHosts = [
  'https://ad.doubleclick.net',
  'https://*.google-analytics.com',
  'https://*.analytics.google.com',
  'https://www.google.com',
  'https://*.clarity.ms',
  // Meta's pixel reports here as an image, which img-src already allows;
  // a send by beacon or fetch needs connect-src too.
  'https://www.facebook.com',
];

/**
 * New Relic Browser (src/lib/new-relic.ts): where its agent loads from and
 * the hosts it reports errors and timings to, in either account region.
 */
const newRelic = {
  script: NEW_RELIC_SCRIPT_ORIGIN,
  connect: NEW_RELIC_CONNECT_ORIGINS.join(' '),
};

/**
 * Crisp live chat (src/lib/crisp.ts), loaded when someone opens it: its
 * script, stylesheet and fonts come from one host, and it talks over https
 * and a websocket.
 */
const crisp = {
  script: CRISP_SCRIPT_ORIGIN,
  connect: CRISP_CONNECT_ORIGINS.join(' '),
};

/**
 * Where a download's files go when a creator uploads them (#779): Buildbase
 * hands the browser a signed URL on Google Cloud Storage and the browser
 * sends the bytes straight there. Check the host in app-dev's CSP reports
 * after the first real upload. A font the creator uploads (app#1144) goes
 * straight to R2 on a presigned address at <account>.r2.cloudflarestorage.com,
 * and so does a lesson's file; its video goes to the host's upload address,
 * on Google's storage or its own (docs/COURSES.md, "Files").
 */
const fileUploads = {
  connect:
    'https://storage.googleapis.com https://*.r2.cloudflarestorage.com https://*.mux.com',
};

/**
 * The end-to-end tests' stand-in for the example drawings' pictures
 * (examplePicturesOrigin in src/lib/site.ts); unset everywhere else, where
 * they come over https like any picture.
 */
const examplePictures = process.env.NEXT_PUBLIC_EXAMPLE_PICTURES_ORIGIN ?? '';

/**
 * The Content-Security-Policy: only the hosts the app needs. Next.js and
 * next-themes put small scripts and styles inline, and Buildbase's screens
 * style themselves inline, so those stay allowed. Creators' pictures and
 * profile pictures can be any https image, and a background clip any https
 * video. A player in the editor's preview (YouTube, Spotify, Vimeo and the
 * rest) loads from the player's own site once the creator presses play
 * (EDITOR_PLAYER_ORIGINS, #1191). Sign-in and Buildbase's
 * checkout are full-page redirects and need no entry.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${stripe.script} ${cloudflareAnalytics.script} ${newRelic.script} ${crisp.script} ${tagScriptHosts.join(' ')}`,
  `style-src 'self' 'unsafe-inline' ${crisp.script}`,
  `img-src 'self' data: blob: https: ${examplePictures}`.trim(),
  // A video background's clip (app#999): uploaded here, or any https one,
  // and the file being picked, read in the browser before it's sent.
  "media-src 'self' blob: https:",
  // Free catalogue fonts (#1137) for the editor's previews and font picker.
  `font-src 'self' data: ${crisp.script} ${CATALOGUE_FONT_ORIGIN}`,
  `connect-src 'self' ${buildbaseApi} ${buildbaseLive} ${stripe.connect} ${cloudflareAnalytics.connect} ${newRelic.connect} ${crisp.connect} ${fileUploads.connect} ${tagConnectHosts.join(' ')}`,
  // And the lesson player, for the creator's own look at a film.
  `frame-src 'self' ${appPlayerBase()}/ ${EDITOR_PLAYER_ORIGINS.join(' ')} ${stripe.frame}`,
  "object-src 'none'",
  "base-uri 'self'",
  // The Preview button posts to the app, which answers with a redirect to
  // the page's preview link on the sites Worker. A browser holds that
  // redirect to this list too, so without its host the new tab stays blank.
  `form-action 'self' ${new URL(previewOrigin()).origin}`,
  "frame-ancestors 'none'",
  // Where browsers report what the policy blocks (src/app/api/csp-report).
  // report-to is the current way; report-uri is for browsers without it.
  'report-uri /api/csp-report',
  'report-to csp',
].join('; ');

/**
 * The app is for signed-in creators, so no host is ever indexed, and pages
 * can't be framed by other sites. app-dev, previews and `next dev` send the
 * policy as report-only, so a host it misses shows in the browser console
 * and the Worker's logs instead of breaking a screen; app.levuche.com
 * enforces it.
 */
const enforceCsp = isProductionApp && process.env.NODE_ENV === 'production';
const securityHeaders = [
  {
    key: enforceCsp
      ? 'Content-Security-Policy'
      : 'Content-Security-Policy-Report-Only',
    value: contentSecurityPolicy,
  },
  // The `csp` endpoint the policy's report-to names.
  { key: 'Reporting-Endpoints', value: 'csp="/api/csp-report"' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=()',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains',
  },
];

/** The session cookie this deploy's sign-in sets (src/lib/buildbase.ts). */
const sessionCookie = signInCookieName(
  process.env.NEXT_PUBLIC_BUILDBASE_ENVIRONMENT
);

const nextConfig: NextConfig = {
  // A screen's title comes with the screen, never after it. Next sends it
  // later by default, so each save's refresh left the tab without a title
  // until it came. Every title that needs a read shares its screen's own.
  htmlLimitedBots: /.*/,
  // No `x-powered-by: Next.js` header.
  poweredByHeader: false,
  // Next.js answers an address ending in `/` with a redirect to the one
  // without, POST included. An MCP client posting to `/mcp/` (or the team's
  // `/mcp-team/`) must reach the server instead (Buildbase's agent doctor
  // checks), so the redirect is made here, in redirects(), for every other
  // address.
  skipTrailingSlashRedirect: true,
  // Browser source maps only for New Relic (#165): the deploy job sends them
  // and deletes them before deploying (scripts/new-relic-sourcemaps.mjs).
  productionBrowserSourceMaps: Boolean(
    process.env.NEW_RELIC_USER_API_KEY?.trim()
  ),
  // @levuche/kit and @levuche/ui ship TypeScript source
  // (github.com/Levuche/kit, github.com/Levuche/ui).
  transpilePackages: ['@levuche/kit', '@levuche/ui'],
  // `next build` uses webpack (package.json): Turbopack puts a copy of each
  // shared module into every route's server files, and the Worker reads them
  // all each time it starts (docs/DEPLOY.md, "What the Worker loads").
  // `next dev` uses Turbopack, so a rule in one goes in the other too.
  webpack: (config) => {
    // As '*.md' below.
    config.module.rules.push({ test: /\.md$/, type: 'asset/source' });
    return config;
  },
  turbopack: {
    rules: {
      // The help guides (docs/help/*.md) come into the build as plain text,
      // so the Worker carries them and never reads a file at run time.
      // src/lib/help.ts reads them; nothing in them is drawn as HTML.
      '*.md': { type: 'text' },
    },
  },
  experimental: {
    // unauthorized() and src/app/unauthorized.tsx: a signed-out visitor gets
    // the sign-in screen, with a 401, in place of anything a page renders
    // (src/lib/buildbase.ts, requireUser).
    authInterrupts: true,
  },
  async redirects() {
    return [
      // What Next.js does itself without skipTrailingSlashRedirect, except
      // for /mcp/ and /mcp-team/, which the rewrites below serve.
      {
        source: '/:path((?!mcp(?:-team)?/?$).+)/',
        destination: '/:path',
        permanent: true,
      },
      // Buildbase's billing push notifications open its usual billing
      // screens, which aren't Levuche's.
      ...BILLING_REDIRECTS,
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        // An MCP client posting to /mcp/ reaches the server.
        { source: '/mcp/', destination: '/mcp' },
        { source: '/mcp-team/', destination: '/mcp-team' },
        // The home page as Markdown, for a request that asks for it
        // (src/app/index.md).
        {
          source: '/',
          destination: '/index.md',
          has: [{ type: 'header', key: 'accept', value: MARKDOWN_ACCEPT }],
        },
        // A signed-out visitor's home page is the sign-in screen with a
        // 200 (src/app/sign-in), so agents and readiness checkers can read
        // it and its Link header. Every other page still answers them with
        // a 401 (src/app/unauthorized.tsx).
        {
          source: '/',
          destination: '/sign-in',
          missing: [{ type: 'cookie', key: sessionCookie }],
        },
        // A signed-out visitor from a live page's "Get your own page" badge
        // (/new?like=<handle>, #8) sees the public "Inspired by @handle"
        // screen (src/app/like) instead of the sign-in screen; the address
        // and its tags stay as they were.
        {
          source: '/new',
          destination: '/like/:like',
          has: [
            { type: 'query', key: 'like', value: '(?<like>[a-z0-9-]{1,40})' },
          ],
          missing: [{ type: 'cookie', key: sessionCookie }],
        },
      ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The home page names the documents agents read (Link, RFC 8288,
      // src/lib/agent-discovery.ts).
      {
        source: '/',
        headers: [{ key: 'Link', value: DISCOVERY_LINK_HEADER }],
      },
      // The private preview and showcase links (#21, #565), every page
      // under them: src/lib/private-paths.ts.
      ...privatePageHeaderRules({
        policy: contentSecurityPolicy,
        enforced: enforceCsp,
      }),
    ];
  },
};

export default nextConfig;

// Gives `next dev` the Cloudflare bindings from wrangler.jsonc.
initOpenNextCloudflareForDev();
