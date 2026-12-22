import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectHere, pagePlace } from './shell';

// The Brand tab (#3) against the stand-in Buildbase server and a local D1
// database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

async function makeSite(page: Page, name: string) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  await page.goto(page.url().replace(/\/brand\?start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

const saved = (page: Page) =>
  expect(page.locator('[data-brand-saving]')).toHaveText(
    'Saved to your draft. It goes live when you publish.'
  );

test('a creator sets their logo, look and background on the Brand tab (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Brand new');
  await (await pagePlace(page, 'Brand')).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/brand$`));
  await expectHere(page, 'Brand');
  await expect(
    page.getByRole('heading', { name: 'Brand', level: 1 })
  ).toBeVisible();

  // No logo yet: the page shows the first letters of its name, as the
  // bubble here does (#702), and the site's settings change it. The button
  // is never switched off while Buildbase loads.
  const logo = page.getByRole('region', { name: 'Logo' });
  await expect(
    logo.getByText(
      'No logo yet. Your page shows the first letters of its name.'
    )
  ).toBeVisible();
  await expect(logo.getByText('BN', { exact: true })).toBeVisible();
  await expect(logo.getByRole('button', { name: 'Add a logo' })).toBeEnabled();

  // The editor's own controls, with the small look at the page beside them.
  await page.locator('[data-look="night"]').click();
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^Two colours/ }).check();
  const preview = page.locator('[data-overview-preview] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'gradient');
  await saved(page);
  await expectNoA11yViolations(page);

  // Saved to the draft, so a reload and the editor's Design tab show it.
  await page.reload();
  await expect(page.getByRole('radio', { name: /^Two colours/ })).toBeChecked();
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).toBeChecked();
  await page.goto(`/sites/${id}/edit?tab=design`);
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).toBeChecked();
  await expect(
    page
      .locator('[data-page-backgrounds]')
      .getByRole('radio', { name: /^Two colours/ })
  ).toBeChecked();
});

test('on a small phone the seven tabs fit, with nothing scrolling sideways (#3, #461, #438)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Small screen');
  for (const path of [
    '',
    '/edit',
    '/brand',
    '/stats',
    '/answers',
    '/settings',
  ]) {
    await page.goto(`/sites/${id}${path}`);
    // Every place shows whole, in the side menu or, on a phone, in the tab
    // bar and under More (app#839).
    // Every page can sell, so a new page has a Selling place too.
    for (const name of [
      'Home',
      'Page',
      'Brand',
      'Selling',
      'Stats',
      'Answers',
      'Settings',
    ])
      await expect(await pagePlace(page, name)).toBeInViewport({
        ratio: 1,
      });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      path || 'home'
    ).toBe(true);
  }
});
