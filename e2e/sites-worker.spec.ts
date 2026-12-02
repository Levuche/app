import { expect, test } from '@playwright/test';
import { livePage, newCreator, signInAs, SITES } from './live-page';

// The levuche.page Worker (sites/) in the end-to-end run (#185):
// playwright.config.ts starts it with wrangler dev on port 3102, sharing
// the app's local D1 database, with the handle as the first part of the
// path (SITES_PATH_HOST=localhost), as the dev Worker takes it. Skipped on a
// deployed preview, which has no Worker of its own.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

test('a page published in the app is read back from the sites Worker', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Worker smoke page');

  const live = await request.get(`${SITES}/${handle}`);
  expect(live.status()).toBe(200);
  const html = await live.text();
  expect(html).toContain('<title>Worker smoke page</title>');

  // And in the browser, as a visitor with no account.
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  await expect(page).toHaveTitle('Worker smoke page');

  // A handle nobody has is not a page.
  const free = await request.get(`${SITES}/${handle}x`);
  expect(free.status()).toBe(404);
});
