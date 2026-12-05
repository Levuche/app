/*
 * The app's security headers and its Content-Security-Policy, kept out of
 * next.config.ts so a unit test (src/lib/csp.test.ts) can check what a
 * production build sends. Plain data with no Next.js in it.
 *
 * Only app.levuche.com enforces the policy; app-dev, previews and `next
 * dev` send it report-only, so a host it misses shows in the browser
 * console and the Worker's logs there instead of breaking a screen. That
 * is why a missing host can pass on app-dev and fail in production (#187):
 * the test checks the production build's header.
 */
import { TAG_SCRIPT_ORIGINS } from '@buildbase/sdk/tracking';
import { CRISP_CONNECT_ORIGINS, CRISP_SCRIPT_ORIGIN } from './crisp.ts';
import {
  NEW_RELIC_CONNECT_ORIGINS,
  NEW_RELIC_SCRIPT_ORIGIN,
} from './new-relic.ts';

/** The app's production address: the only one that enforces the policy. */
export const PRODUCTION_APP_URL = 'https://app.levuche.com';

/**
 * Stripe's card fields, which Buildbase's billing screens put on the page
 * when a creator adds or changes how they pay.
 */
const stripe = {
  script: ['https://js.stripe.com'],
  frame: ['https://js.stripe.com', 'https://hooks.stripe.com'],
  connect: ['https://api.stripe.com'],
};

/**
 * Stripe's Connect embedded components, which Buildbase's seller screens
 * (SellerHome's set-up and payouts, SellerSales' refunds) draw on Start
 * selling and Settings > Selling (#187). The hosts are the ones Stripe
 * publishes under "CSP and HTTP header requirements" in
 * https://docs.stripe.com/connect/get-started-connect-embedded-components:
 * frame-src and script-src connect-js.stripe.com and js.stripe.com, and
 * img-src https://*.stripe.com. Their style-src hash isn't needed while
 * style-src allows 'unsafe-inline' (adding one would turn that off).
 * Stripe also needs Cross-Origin-Opener-Policy left at `unsafe-none`, the
 * default, so it is never set here: anything else breaks the sign-in
 * popup Stripe opens for a seller.
 */
export const STRIPE_CONNECT = {
  script: ['https://connect-js.stripe.com', 'https://js.stripe.com'],
  frame: ['https://connect-js.stripe.com', 'https://js.stripe.com'],
  img: ['https://*.stripe.com'],
} as const;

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
];

/** Each host once, in the order first named. */
const hosts = (...lists: readonly (string | readonly string[])[]) =>
  [...new Set(lists.flat())].join(' ');

/** What the headers depend on: the build's settings. */
export interface CspEnv {
  NEXT_PUBLIC_APP_URL?: string;
  NEXT_PUBLIC_BUILDBASE_SERVER_URL?: string;
  NODE_ENV?: string;
}

/** Whether this build is app.levuche.com's production build. */
export function enforcesCsp(env: CspEnv): boolean {
  const app = (env.NEXT_PUBLIC_APP_URL?.trim() || '').replace(/\/+$/, '');
  return app === PRODUCTION_APP_URL && env.NODE_ENV === 'production';
}

/**
 * The Content-Security-Policy: only the hosts the app needs. Next.js and
 * next-themes put small scripts and styles inline, and Buildbase's screens
 * style themselves inline, so those stay allowed. Creators' pictures and
 * profile pictures can be any https image. A YouTube block plays from
 * youtube-nocookie.com once a visitor presses play. Sign-in and Buildbase's
 * checkout are full-page redirects and need no entry.
 */
export function contentSecurityPolicy(env: CspEnv): string {
  // The Buildbase API: sign-in, workspaces, the account and team screens,
  // and the seller screens.
  const buildbaseApi = new URL(
    env.NEXT_PUBLIC_BUILDBASE_SERVER_URL?.trim() ||
      'https://api.console.buildbase.app'
  ).origin;
  return [
    "default-src 'self'",
    `script-src ${hosts("'self'", "'unsafe-inline'", stripe.script, STRIPE_CONNECT.script, cloudflareAnalytics.script, NEW_RELIC_SCRIPT_ORIGIN, CRISP_SCRIPT_ORIGIN, tagScriptHosts)}`,
    `style-src 'self' 'unsafe-inline' ${CRISP_SCRIPT_ORIGIN}`,
    `img-src ${hosts("'self'", 'data:', 'blob:', 'https:', STRIPE_CONNECT.img)}`,
    `font-src 'self' data: ${CRISP_SCRIPT_ORIGIN}`,
    `connect-src ${hosts("'self'", buildbaseApi, stripe.connect, cloudflareAnalytics.connect, NEW_RELIC_CONNECT_ORIGINS, CRISP_CONNECT_ORIGINS, tagConnectHosts)}`,
    `frame-src ${hosts("'self'", 'https://www.youtube-nocookie.com', stripe.frame, STRIPE_CONNECT.frame)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Where browsers report what the policy blocks (src/app/api/csp-report).
    // report-to is the current way; report-uri is for browsers without it.
    'report-uri /api/csp-report',
    'report-to csp',
  ].join('; ');
}

/**
 * Every page's headers. The app is for signed-in creators, so no host is
 * ever indexed, and pages can't be framed by other sites.
 */
export function securityHeaders(env: CspEnv) {
  return [
    {
      key: enforcesCsp(env)
        ? 'Content-Security-Policy'
        : 'Content-Security-Policy-Report-Only',
      value: contentSecurityPolicy(env),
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
}
