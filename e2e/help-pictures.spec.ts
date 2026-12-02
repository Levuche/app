import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';

/*
 * The help guides' pictures (#37): one run through the main screens on a
 * computer, taking a picture of each at 1280 × 800 (PICTURE_SIZE in
 * src/lib/help.ts) into test-results/help-pictures/. CI keeps them as the
 * "help-pictures" artifact of the End-to-end tests job; to change a guide's
 * picture, take that file into public/guide-pictures/ under the same name.
 *
 * It checks nothing the other tests don't, so a screen that changes only
 * needs a new picture, not a fix here. Against the stand-in Buildbase
 * server only, and only on the desktop project.
 */
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);
test.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
const OUT = join('test-results', 'help-pictures');

async function picture(page: Page, name: string) {
  // Let late fonts and pictures settle, so the picture is the screen at rest.
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: join(OUT, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  });
}

/** Scrolls a part of the screen to near the top, so the picture shows it. */
async function toTop(page: Page, selector: string) {
  await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -24);
    });
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

test('a picture of each main screen, for the guides', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);

  // Make two pages, as a new creator would: with one, the app opens it
  // straight away, and the list of pages has nothing to show.
  const makePage = async (name: string) => {
    await page.goto('/new');
    await page.getByLabel('Page name').fill(name);
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
    return page
      .url()
      .split('/sites/')[1]
      .replace(/\/brand\?start=1$/, '');
  };
  const id = await makePage('Corner Bakery');
  await makePage('Weekend Market');

  await page.goto(`/sites/${id}/brand`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Brand' })
  ).toBeVisible();
  await picture(page, 'brand-tab');

  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your pages' })
  ).toBeVisible();
  await picture(page, 'sites-your-pages');

  // The editor, with the starting sections; then only the profile, so the
  // page can be published.
  await page.goto(`/sites/${id}/edit`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit your page' })
  ).toBeVisible();
  await picture(page, 'editing-editor');
  for (const section of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: section, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${section}` }).click();
    await saved(page);
  }

  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
  await page.goto(`/sites/${id}/publish`);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeVisible();
  await page.getByLabel('Note (optional)').fill('My first page');
  await picture(page, 'publishing-publish');
  await publish.click();
  await page.waitForURL(/[?&]done=/);

  await page.goto(`/sites/${id}/settings?open=versions`);
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await toTop(page, '#versions');
  await picture(page, 'versions-list');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  await expect(page.getByRole('link', { name: /\/draft\// })).toBeVisible();
  await toTop(page, '#private');
  await picture(page, 'preview-link-on');

  await page.goto(`/sites/${id}/settings?open=links`);
  await expect(
    page.getByRole('form', { name: 'New short link' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="links"]');
  await picture(page, 'short-links-new');

  await page.goto(`/sites/${id}/settings?open=policies`);
  await expect(
    page.getByRole('link', { name: 'Help: Your policies' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="policies"]');
  await picture(page, 'policies-cards');

  await page.goto('/agents');
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI agents' })
  ).toBeVisible();
  await picture(page, 'ai-agents-screen');
});
