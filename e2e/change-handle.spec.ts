import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Changing a page's address (#31) in Settings, against the stand-in
// Buildbase server and a local D1 database: skipped on a deployed preview.
// The old address sending visitors on is tested in sites/src/serve.test.ts.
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

async function makeSite(page: Page, name: string, handle: string) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return page
    .url()
    .split('/sites/')[1]
    .replace(/\/edit\?tab=design&start=1$/, '');
}

test('an admin changes the page’s address, and can take the old one back', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const first = newHandle();
  const second = newHandle();
  const id = await makeSite(page, 'On the move', first);

  await page.goto(`/sites/${id}/settings?open=name`);
  const row = page.locator('[data-setting-row="name"] summary');
  await expect(row).toContainText(`${first}.levuche.page`);
  const form = page.getByRole('form', { name: 'Change your address' });
  await expectNoA11yViolations(page);

  await form.getByLabel('New address').fill(second);
  await expect(form.locator('[role="status"]').first()).toContainText(
    `${second}.levuche.page is free.`
  );
  await form.getByRole('button', { name: 'Change address' }).click();
  await expect(form.getByRole('status').last()).toContainText(
    `Your page is now at ${second}.levuche.page.`
  );
  await expect(row).toContainText(`${second}.levuche.page`);
  const held = page.locator('[data-held-handles]');
  await expect(held).toContainText(`${first}.levuche.page`);
  await expectNoA11yViolations(page);

  // The old address is the page's own to take back.
  await form.getByLabel('New address').fill(first);
  await expect(form.locator('[role="status"]').first()).toContainText(
    'This was your address.'
  );
  await form.getByRole('button', { name: 'Change address' }).click();
  await expect(row).toContainText(`${first}.levuche.page`);
  await expect(held).toContainText(`${second}.levuche.page`);
});
