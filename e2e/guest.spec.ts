import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { newCreator, newHandle, signInAs } from './live-page';
import { accountButton } from './shell';

// Guests (#1109): someone who tapped Continue as guest on Buildbase's
// sign-in. The stand-in Buildbase server (e2e/mock-buildbase.mjs) answers a
// guest for any session that starts "e2e-guest-": named Guest, with a
// placeholder address that the app must never show.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const newGuest = () => `e2e-guest-${randomUUID()}`;

test('a guest makes a page, sees the banner and has no Sign out', async ({
  page,
}) => {
  await signInAs(page, newGuest());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();

  // The banner, with Save my page, on every screen of the app.
  const banner = page.locator('[data-guest-banner]');
  await expect(banner).toContainText(
    'Add your email at Buy to keep this page.'
  );
  // Its title shows again in the account menus, so read it in the banner.
  await expect(
    page
      .locator('div[role]', { has: banner })
      .last()
      .getByText('You’re trying Levuche as a guest')
  ).toBeVisible();

  // A guest can make a page like anyone.
  await page.getByLabel('Page name').fill('Guest page');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];

  // On a page, Save my page opens that page's email step.
  await expect(page.locator('[data-guest-save]')).toHaveAttribute(
    'href',
    `/sites/${id}/publish?save=1`
  );

  // The account menu: Guest, no address, Save my page for Sign out.
  await (await accountButton(page, 'Guest')).click();
  await expect(
    page.locator('[data-guest-save-menu]').filter({ visible: true })
  ).toHaveAttribute('href', `/sites/${id}/publish?save=1`);
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');

  // Buildbase's placeholder address shows nowhere.
  expect(await page.content()).not.toContain('anonymous.invalid');
});

test('a signed-in creator sees no guest banner', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();
  await expect(page.locator('[data-guest-banner]')).toHaveCount(0);
  await (await accountButton(page)).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.locator('[data-guest-save-menu]')).toHaveCount(0);
});
