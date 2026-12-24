import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectHere, pagePlace } from './shell';

// The page's design where Brand was (#3, #865) against the stand-in Buildbase server and a local D1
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
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

test('a creator sets their logo, look and background under Design, and Brand’s old address goes there (#3, #865)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Brand new');
  // An old link or bookmark. Brand isn't in the menu any more.
  await page.goto(`/sites/${id}/brand`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit\\?tab=design$`));
  await expectHere(page, 'Page');
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  // Not a page just made, so nothing asks for its look.
  await expect(page.locator('[data-first-look]')).toHaveCount(0);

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

  await page.locator('[data-look="night"]').click();
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^Two colours/ }).check();
  await saved(page);
  await expectNoA11yViolations(page);

  // Saved to the draft, so a reload shows it.
  await page.reload();
  await expect(page.getByRole('radio', { name: /^Two colours/ })).toBeChecked();
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).toBeChecked();
});

test('on a small phone the page’s places fit, with nothing scrolling sideways (#3, #461, #438)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Small screen');
  for (const path of ['', '/edit', '/stats', '/answers', '/settings']) {
    await page.goto(`/sites/${id}${path}`);
    // Every place shows whole, in the side menu or, on a phone, in the tab
    // bar and under More (app#839).
    // Every page can sell, so a new page has a Selling place too.
    for (const name of [
      'Home',
      'Page',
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
