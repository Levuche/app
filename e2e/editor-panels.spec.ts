import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';

// The page editor's left column (Sections or Design) and the draft it
// shows after leaving and coming back, against the stand-in Buildbase
// server and a local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

/** A new site for a new creator; gives back its workspace id. */
async function makeSite(page: Page, name: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([{ name: COOKIE, value: newCreator(), url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit$/);
  return page
    .url()
    .split('/sites/')[1]
    .replace(/\/edit$/, '');
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

const designTab = (page: Page) =>
  page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Design', exact: true });

const blockList = (page: Page) =>
  page
    .locator('[data-editor-block]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-editor-block'))
    );

/** On a phone, the preview shows only after the bar's Preview. */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-bar]')
    .getByRole('button', { name: 'Preview', exact: true });
  if (await show.isVisible()) await show.click();
}

test('a section’s Edit on the page brings the Sections list back from Design', async ({
  page,
}) => {
  const id = await makeSite(page, 'Back to sections');
  await page.goto(`/sites/${id}/edit`);
  await designTab(page).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  // The tab is kept in the address, so a reload stays on it.
  await expect(page).toHaveURL(/\/edit\?tab=design$/);
  await page.reload();
  await expect(designTab(page)).toHaveAttribute('aria-pressed', 'true');

  await seePreview(page);
  const links = page
    .locator('[data-preview-screen]')
    .getByRole('group', { name: 'Links', exact: true });
  await links.focus();
  await links.getByRole('button', { name: 'Edit', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toBeVisible();
  await expect(designTab(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('button', { name: 'Links', exact: true })
  ).toBeFocused();
  await expect(page).toHaveURL(/\/edit$/);
});

test('Design opens on the first press, even before the editor is ready', async ({
  page,
}) => {
  const id = await makeSite(page, 'Quick to design');
  // Pressed as soon as the button is on the screen, not once the page has
  // finished loading.
  await page.goto(`/sites/${id}/edit`, { waitUntil: 'commit' });
  await designTab(page).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  await expect(designTab(page)).toHaveAttribute('aria-pressed', 'true');
});

test('a removed section stays removed after leaving the editor and going back', async ({
  page,
}) => {
  const id = await makeSite(page, 'Gone for good');
  await page.goto(`/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Social icons', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Social icons' }).click();
  await expect(page.locator('[data-pasted-notice]')).toContainText(
    'Removed Social icons.'
  );
  await saved(page);
  expect(await blockList(page)).not.toContain('social-icons');

  // Away to Home, then the browser's Back.
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit$`));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
  // Design, pressed at once, opens and stays open while the page is read
  // again.
  await designTab(page).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  await page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Sections', exact: true })
    .click();
  await expect(page.locator('[data-editor-block="link-list"]')).toBeVisible();
  await expect(page.locator('[data-editor-block="social-icons"]')).toHaveCount(
    0
  );

  // And by the Page tab.
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Page' })
    .click();
  await expect(page.locator('[data-editor-block="link-list"]')).toBeVisible();
  await expect(page.locator('[data-editor-block="social-icons"]')).toHaveCount(
    0
  );
});
