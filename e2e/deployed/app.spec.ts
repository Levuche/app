import { randomUUID } from 'node:crypto';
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

// Enable under Notifications (Buildbase's settings window) registers this
// script. A browser refuses one that is missing, redirects or isn't
// JavaScript, and then nobody can turn push notifications on.
test('@deployed the push notification script is served', async ({
  request,
}) => {
  const script = await request.get('/push-sw.js', { maxRedirects: 0 });
  expect(script.status()).toBe(200);
  expect(script.headers()['content-type']).toContain('text/javascript');
  expect(script.headers()['cache-control']).toContain('no-cache');
  const code = await script.text();
  expect(code).toContain("addEventListener('push'");
  expect(code).toContain("addEventListener('notificationclick'");
});

// Creators' pictures live at the app's address but are answered near the
// visitor by the pictures Worker (pictures/), which names itself in
// X-Served-By. Without the name the app took them itself, from beside its
// database (docs/DEPLOY.md, "Pictures near the visitor"). No picture is
// needed to tell: one that was never uploaded is a plain 404 from either.
test('@deployed pictures come from the pictures Worker, near the visitor', async ({
  request,
}) => {
  test.skip(
    !process.env.E2E_TARGET,
    'Local runs and pull request previews have no pictures Worker.'
  );
  test.setTimeout(90_000);
  // A new route can take a moment to reach every data centre.
  await expect(async () => {
    const missing = await request.get(`/files/${randomUUID()}`);
    expect(missing.status()).toBe(404);
    expect(missing.headers()['x-served-by']).toBe('levuche-pictures');
  }).toPass({ timeout: 60_000 });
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
