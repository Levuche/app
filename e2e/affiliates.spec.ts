import { expect, test } from '@playwright/test';
import { APP, newCreator, signInAs } from './live-page';

// /affiliates, where levuche.com's "Join free" leads (#571). The stand-in
// Buildbase server has no affiliate program, so the screen says the program
// isn't open and offers nothing to join. Joining itself is Buildbase's own
// card, checked on dev. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server.'
);

test('with no program open, /affiliates says so and offers no join', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto(`${APP}/affiliates`);
  await expect(
    page.getByRole('heading', { name: 'Affiliate program' })
  ).toBeVisible();
  await expect(page.locator('[data-affiliate-closed]')).toBeVisible();
  await expect(page.locator('[data-affiliate-join]')).toHaveCount(0);
});

test('signed out, /affiliates asks to sign in first', async ({ page }) => {
  const answer = await page.goto(`${APP}/affiliates`);
  expect(answer?.status()).toBe(401);
  await expect(page.locator('[data-affiliate-closed]')).toHaveCount(0);
});

test('a page owner’s link to join isn’t found while their programs are off (app#1023)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const answer = await page.goto(`${APP}/affiliates/join/${'a'.repeat(24)}`);
  expect(answer?.status()).toBe(404);
  await expect(page.locator('[data-join-program]')).toHaveCount(0);
  await page.goto(`${APP}/affiliates`);
  await expect(page.locator('[data-pages-you-share]')).toHaveCount(0);
});

test('nor for someone signed out, who isn’t asked to sign in for it', async ({
  page,
}) => {
  const answer = await page.goto(`${APP}/affiliates/join/${'a'.repeat(24)}`);
  expect(answer?.status()).toBe(404);
  await expect(page.locator('[data-sign-in]')).toHaveCount(0);
});
