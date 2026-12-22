import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y';
import { livePage, newCreator, signInAs } from '../live-page';
import {
  DEPLOYED,
  LIVE_PAGE,
  passSitesAccess,
  SITES_ACCESS_HEADERS,
  SITES_URL,
  TARGET,
  watchForBreakage,
} from './target';

// @deployed: levuche.page as visitors and buyers see it, read-only. The
// sites Worker isn't behind the team sign-in, so these use Playwright's
// own test, with no Access token. Never presses Buy or pays.
test.skip(!SITES_URL, 'No sites Worker named (E2E_SITES_URL).');

test('@deployed selling is set up on the sites Worker (#772)', async ({
  request,
}) => {
  const response = await request.get(`${SITES_URL!}/_health`, {
    headers: SITES_ACCESS_HEADERS,
  });
  expect(response.status()).toBe(200);
  const health = (await response.json()) as Record<string, unknown>;
  // Selling on with a setting missing makes every buy page say it isn't
  // taking orders. Selling off is the team's choice, not a breakage.
  if (health.selling === true) {
    expect(health, 'checkout hosts and the Buildbase key').toMatchObject({
      checkoutHosts: true,
      buildbaseKey: true,
      ready: true,
    });
    // Free claims' per-email limit (#365), a binding in wrangler.jsonc.
    expect(health.claimLimiter, 'the free claim limit').toBe(true);
  }
  expect(health.killSwitch).not.toBeNull();
});

test('@deployed the intro and an unknown address answer with pages', async ({
  page,
  request,
}) => {
  await passSitesAccess(page);
  const problems = watchForBreakage(page);
  if (DEPLOYED) {
    const intro = await page.goto(`${SITES_URL!}/`);
    expect(intro?.status()).toBeLessThan(400);
    await expect(page.locator('h1').first()).toBeVisible();
    await expectNoA11yViolations(page);
  } else {
    // The local Worker's root sends the intro to its host with no port
    // (https://localhost/), which nothing answers here: check the send only.
    const intro = await request.get(`${SITES_URL!}/`, { maxRedirects: 0 });
    expect(intro.status()).toBe(301);
  }

  // An address nobody has: the "is free" page, never an error.
  const handle = `zz-check-${Date.now().toString(36)}`;
  const address =
    TARGET === 'production'
      ? SITES_URL!.replace('://', `://${handle}.`)
      : `${SITES_URL!}/${handle}`;
  const free = await page.goto(address);
  expect(free?.status()).toBeLessThan(500);
  await expect(page.locator('h1').first()).toContainText('is free');
  expect(problems).toEqual([]);
});

test('@deployed a live page draws its sections, and a section on sale opens its buy page', async ({
  page,
  request,
}) => {
  test.skip(
    DEPLOYED && !LIVE_PAGE,
    'Set E2E_LIVE_PAGE (a repository variable) to a page the team keeps.'
  );
  let address = LIVE_PAGE;
  if (!address) {
    // Local run: make a page as a creator would.
    await signInAs(page, newCreator());
    const { handle } = await livePage(page, request, 'Checked after deploy');
    await page.context().clearCookies();
    address = `${SITES_URL!}/${handle}`;
  }
  await passSitesAccess(page);
  const problems = watchForBreakage(page);
  const response = await page.goto(address);
  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-block]').first()).toBeVisible();
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);
  expect(problems).toEqual([]);

  // A section on sale links to its buy page, which shows a price and the
  // button. Read only: the button is never pressed.
  const buy = page.locator('a[href*="/buy/"]').first();
  if ((await buy.count()) === 0) return;
  await buy.click();
  await expect(page).toHaveURL(/\/buy\/[^/]+$/);
  const main = page.locator('main');
  await expect(main).toBeVisible();
  const open = page.getByRole('button', { name: 'Continue to payment' });
  if (await open.count()) {
    await expect(main).toContainText(/[$€£₹]\s?\d|\d+(\.\d+)?\s?[A-Z]{3}/);
    await expect(open).toBeEnabled();
  }
  await expectNoA11yViolations(page);
  expect(problems).toEqual([]);
});
