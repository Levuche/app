import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { findLayoutProblems } from './layout';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// Sending a page's events to other apps (src/lib/event-sends.ts): the screen
// where an owner adds an address, and that an editor can't. What's sent, and
// each try, is in event-sends.test.ts, since a test here may reach no other
// app. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const app = (page: Page) => page.locator('[data-app]');

test('an owner adds an address, changes what it gets and removes it', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/settings?open=apps`);
  await page.getByRole('link', { name: 'Choose apps and events' }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/other-apps`);

  const add = page.locator('[data-add-app]');
  const address = add.getByLabel('Address from the other app');
  await address.fill('https://127.0.0.1/catch');
  await add.getByRole('button', { name: 'Add address' }).click();
  await expect(add.locator('[data-apps-said="failed"]')).toContainText(
    'That address can’t be used.'
  );
  await expect(address).toHaveValue('https://127.0.0.1/catch');

  await address.fill('https://hooks.example.com/catch/1');
  await add.getByLabel('Something is sold').check();
  await add.getByRole('button', { name: 'Add address' }).click();
  await expect(app(page)).toHaveCount(1);
  await expect(add.locator('[data-app-key]')).toContainText('whsec_');
  await expect(app(page)).toContainText('Something is sold');
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);

  // The key is shown that once.
  await page.reload();
  await expect(app(page)).toHaveCount(1);
  await expect(page.getByText('whsec_')).toHaveCount(0);

  await app(page).locator('summary').click();
  await app(page).getByLabel('Something is sold').uncheck();
  await app(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(app(page).getByText('Saved.')).toBeVisible();
  await app(page)
    .getByRole('button', { name: 'Stop sending to hooks.example.com' })
    .click();
  await expect(app(page)).toHaveCount(0);
});

test('an editor is told who can, and sees no address', async ({
  page,
  request,
  browser,
}) => {
  const editor = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [editor]: 'editor',
  });
  const theirs = await (await browser.newContext()).newPage();
  await signInAs(theirs, editor);
  await theirs.goto(`${APP}/sites/${id}/other-apps`);
  await expect(
    theirs.getByText(
      'Only the owner and admins can send this page’s events to other apps.'
    )
  ).toBeVisible();
  await expect(theirs.locator('[data-add-app]')).toHaveCount(0);
});
