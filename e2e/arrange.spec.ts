import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Arranging a page's sections on each screen (#9), against the stand-in
// Buildbase server and a local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

async function openEditor(page: Page, name: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  await page.goto(page.url().replace(/\/brand\?start=1$/, '/edit'));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
}

/** Below the wide layout, the preview is behind the bottom bar's switch. */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-bar]')
    .getByRole('button', { name: 'Preview', exact: true });
  if (await show.isVisible()) await show.click();
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

async function arrangeOnComputer(page: Page) {
  await seePreview(page);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Computer' })
    .click();
  await expect(page.locator('[data-arrange="desktop"]')).toBeVisible();
}

const links = (page: Page) =>
  page.locator('[data-arrange-section][data-place^="Links:"]');

test('a creator resizes a section on the computer screen, and it stays (#9)', async ({
  page,
}) => {
  await openEditor(page, 'Arranged');
  await arrangeOnComputer(page);
  await expectNoA11yViolations(page);
  const startOver = page.getByRole('button', { name: 'Start over' });
  await expect(startOver).toBeDisabled();

  // Shift and an arrow key resize the section the keyboard is on, and
  // screen readers hear where it is now.
  const wide = Number(
    /(\d+) columns wide/.exec(
      (await links(page).getAttribute('data-place'))!
    )![1]
  );
  await links(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  const narrower = new RegExp(`^Links: .*${wide - 1} columns wide`);
  await expect(page.locator('[data-arrange-said]')).toHaveText(narrower);
  await expect(links(page)).toHaveAttribute('data-place', narrower);
  await expect(startOver).toBeEnabled();
  await saved(page);

  // Still so after a reload: it was saved with the draft.
  await page.reload();
  await arrangeOnComputer(page);
  await expect(links(page)).toHaveAttribute('data-place', narrower);

  // The phone keeps its own arrangement.
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Phone' })
    .click();
  await expect(page.locator('[data-arrange="phone"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start over' })).toBeDisabled();
});

test('undo and Start over take an arrangement back (#9)', async ({ page }) => {
  await openEditor(page, 'Undone');
  await arrangeOnComputer(page);
  const before = await links(page).getAttribute('data-place');

  await links(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(links(page)).not.toHaveAttribute('data-place', before!);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(links(page)).toHaveAttribute('data-place', before!);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(links(page)).not.toHaveAttribute('data-place', before!);

  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(links(page)).toHaveAttribute('data-place', before!);
  await expect(page.getByRole('button', { name: 'Start over' })).toBeDisabled();
  await saved(page);

  // Done shows the page again.
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('[data-arrange]')).toHaveCount(0);
  await expect(
    page.locator('[data-preview-screen] [data-block="creator-header"]')
  ).toBeVisible();
});
