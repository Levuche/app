import { expectNoA11yViolations } from '../a11y';
import { expect, test } from '../fixtures';
import { expectCleanLayout } from '../layout';
import { watchForBreakage, WEBSITE_HOST } from './target';

// @deployed: the app as a signed-out visitor sees it, read-only. Runs on
// every pull request against the local build, then after each deploy and
// every night against app-dev.levuche.com and app.levuche.com
// (e2e/deployed/target.ts), on a desktop and a phone.

test('@deployed the health check answers', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok' });
});

test('@deployed sign-in shows, works and reads well', async ({
  page,
}, testInfo) => {
  const problems = watchForBreakage(page);
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sign in to Levuche' })
  ).toBeVisible();
  // The button turns on once the browser has asked Buildbase about a
  // session: off for good means sign-in is broken.
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true })
  ).toBeEnabled({ timeout: 15_000 });
  await expect(
    page.getByRole('link', { name: `Go to ${WEBSITE_HOST}` })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'sign-in');
  expect(problems).toEqual([]);
});

test('@deployed a signed-out visitor is asked to sign in, and an unknown page is a 404', async ({
  page,
}) => {
  const problems = watchForBreakage(page);
  const asked = await page.goto('/new');
  expect(asked?.status()).toBe(401);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sign in to Levuche' })
  ).toBeVisible();
  const missing = await page.goto('/no-such-page');
  expect(missing?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'Page not found' })
  ).toBeVisible();
  expect(problems).toEqual([]);
});
