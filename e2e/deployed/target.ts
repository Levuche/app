import type { Page } from '@playwright/test';
import { SITES } from '../live-page';

/**
 * Where the read-only checks after a deploy look (e2e/deployed/). On a pull
 * request they run against the local build, like every other spec; after
 * a deploy (deploy.yml) and every night (nightly.yml) against the real
 * hosts:
 *
 * - E2E_BASE_URL: the app (app-dev.levuche.com, app.levuche.com).
 * - E2E_SITES_URL: the sites Worker's own root (sites-dev.levuche.com,
 *   levuche.page). Local: the Worker on port 3102.
 * - E2E_TARGET: `dev` or `production`; unset on a local run.
 * - E2E_LIVE_PAGE: the full address of a published page the team keeps
 *   for these checks. Unset after a deploy, its checks are skipped; on a
 *   local run the test makes one.
 *
 * These checks only read: they never sign in, write, press Buy or pay.
 */
export const DEPLOYED = Boolean(process.env.E2E_BASE_URL);
export const TARGET = (process.env.E2E_TARGET ??
  (DEPLOYED ? 'dev' : 'local')) as 'local' | 'dev' | 'production';
/**
 * The sites Worker under test, or null on a deployed app with none named
 * (a pull request's preview has no Worker of its own).
 */
export const SITES_URL =
  (process.env.E2E_SITES_URL ?? (DEPLOYED ? null : SITES))?.replace(
    /\/+$/,
    ''
  ) ?? null;
export const LIVE_PAGE = process.env.E2E_LIVE_PAGE?.trim() || null;

/**
 * The dev sites host (sites-dev.levuche.com) is behind Cloudflare Access,
 * like the dev app (docs/DEPLOY.md); levuche.page in production isn't.
 * Without the Access service token the checks read Access's sign-in page,
 * not the Worker. So on dev the token goes with requests to the sites
 * host's own origin only, as e2e/fixtures.ts does for the app, and never
 * in production or on a local run.
 */
const accessId = process.env.CF_ACCESS_CLIENT_ID;
const accessSecret = process.env.CF_ACCESS_CLIENT_SECRET;
export const SITES_ACCESS_HEADERS: Record<string, string> | undefined =
  TARGET === 'dev' && accessId && accessSecret
    ? {
        'CF-Access-Client-Id': accessId,
        'CF-Access-Client-Secret': accessSecret,
      }
    : undefined;

/** Sends the Access token (dev only) with this page's requests to the sites host. */
export async function passSitesAccess(page: Page) {
  const headers = SITES_ACCESS_HEADERS;
  if (!headers || !SITES_URL) return;
  const origin = new URL(SITES_URL).origin;
  await page.route(
    (url) => url.origin === origin,
    (route) =>
      route.fallback({ headers: { ...route.request().headers(), ...headers } })
  );
}

/** The marketing website each build links to (src/lib/site.ts). */
export const WEBSITE_HOST =
  TARGET === 'production' ? 'levuche.com' : 'dev.levuche.com';

/**
 * Collects what a visitor would see go wrong while a page loads: a script
 * error, a security policy refusing something, or one of our own requests
 * failing with a 5xx. Third-party hosts aren't ours to fail on.
 */
export function watchForBreakage(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) =>
    problems.push(`script error: ${error.message}`)
  );
  page.on('console', (message) => {
    if (
      message.type() === 'error' &&
      /Refused to|Content Security Policy/i.test(message.text()) &&
      // The local Worker serves its icons over http, which its own
      // `img-src https: data:` refuses; deployed hosts are all https.
      !(!DEPLOYED && /'http:\/\/localhost[:/]/.test(message.text()))
    )
      problems.push(`security policy: ${message.text().slice(0, 200)}`);
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    const own = new URL(page.url() || response.url());
    if (response.status() >= 500 && url.host === own.host)
      problems.push(`${response.status()} from ${url.pathname}`);
  });
  return problems;
}
