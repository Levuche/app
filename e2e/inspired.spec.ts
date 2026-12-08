import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  livePage,
  newCreator,
  newHandle,
  signInAs,
  SITES,
} from './live-page';

// The "Inspired by @handle" screens (#8): a visitor from a live page's
// "Get your own page" badge sees that page's look before signing in, then
// starts a page with it, and the page they came from counts them. Against
// the stand-in Buildbase server and the sites Worker; skipped on a deployed
// preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** A live page in the night look, as the badge's visitors find it. */
async function nightPage(page: Page, request: Parameters<typeof livePage>[1]) {
  const made = await livePage(page, request, 'Night Owl');
  await page.goto(`${APP}/sites/${made.id}/brand`);
  await page.locator('[data-look="night"]').click();
  await expect(page.locator('[data-brand-saving]')).toHaveText(
    'Saved to your draft. It goes live when you publish.'
  );
  await page.goto(`${APP}/sites/${made.id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  return made;
}

test('a signed-out visitor from the badge sees the page they came from', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await nightPage(page, request);

  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  // The badge opens a new tab, so the creator's page stays open.
  const [inspired] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: 'Get your own page' }).click(),
  ]);
  // The address keeps the badge's tags; the screen isn't the sign-in one.
  await expect(inspired).toHaveURL(/\/new\?like=.*utm_campaign=badge/);
  await expect(
    inspired.getByRole('heading', { name: "Make a page like Night Owl's" })
  ).toBeVisible();
  await expect(inspired.locator('[data-inspired-by]')).toHaveText(
    `Inspired by @${handle}`
  );
  await expect(inspired.locator('[data-inspired-preview]')).toBeVisible();
  await expect(inspired.getByLabel("Your page's name")).toBeVisible();
  await expect(
    inspired.getByRole('button', { name: 'Start with this look' })
  ).toBeVisible();
  await expect(
    inspired.getByRole('button', { name: 'Start fresh instead' })
  ).toBeVisible();
  await expectNoA11yViolations(inspired);

  // A page that isn't live has nothing to show, and still offers a page.
  await page.goto(`${APP}/new?like=${newHandle()}`);
  await expect(
    page.getByRole('heading', { name: 'Make your own page' })
  ).toBeVisible();
  await expect(page.locator('[data-inspired-preview]')).toHaveCount(0);
});

test('a new page starts with that look, and the page it came from counts it', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  await signInAs(page, owner);
  const { id: sourceId, handle } = await nightPage(page, request);

  // Someone else, signed in, coming back from the public screen.
  await signInAs(page, newCreator());
  await page.goto(`${APP}/like/${handle}?name=Sam&utm_campaign=badge`);
  await expect(page).toHaveURL(
    new RegExp(`/new\\?utm_campaign=badge&like=${handle}&name=Sam$`)
  );
  const card = page.getByTestId('inspired-choice');
  await expect(card).toContainText(`Inspired by @${handle}`);
  await expect(page.getByLabel('Page name')).toHaveValue('Sam');
  await expect(
    page.getByRole('radio', { name: /^With its look/ })
  ).toBeChecked();
  await expectNoA11yViolations(page);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  // Its look came across.
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).toBeChecked();

  // A fresh start keeps Levuche's look, and still counts.
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new?like=${handle}&look=fresh`);
  await expect(page.getByRole('radio', { name: /^Fresh/ })).toBeChecked();
  await page.getByLabel('Page name').fill('Fresh start');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).not.toBeChecked();

  // The page they came from sees a number, never who.
  await signInAs(page, owner);
  await page.goto(`${APP}/sites/${sourceId}/settings?open=footer#footer`);
  await expect(page.locator('[data-badge-inspired]')).toHaveText(
    '2 new pages have come from your badge.'
  );
});
