import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Short links and QR codes (#30) in Settings, against the stand-in Buildbase
// server and a local D1 database: skipped on a deployed preview. Where a
// short link sends visitors is tested in sites/src/serve.test.ts.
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

async function makeSite(page: Page, name: string, handle = newHandle()) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return {
    id: page
      .url()
      .split('/sites/')[1]
      .replace(/\/edit\?tab=design&start=1$/, ''),
    handle,
  };
}

// The Short links row in Settings, which says how many and their clicks.
const row = (page: Page) =>
  page.locator('[data-setting-row="links"] > summary');

test('a creator makes a short link, fixes it, changes it and removes it', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await makeSite(page, 'Short and sweet');

  await page.goto(`/sites/${id}/settings`);
  await expect(row(page)).toContainText('None yet');
  await row(page).click();
  // Not published yet, so it says when the links start working.
  await expect(page.locator('[data-short-links-not-live]')).toBeVisible();
  await expectNoA11yViolations(page);

  const form = page.getByRole('form', { name: 'New short link' });
  await form.getByLabel('Name').fill('Spring Sale');
  await form.getByLabel('Goes to').fill('http://shop.example/sale');
  await form.getByLabel('Where you share it').fill('instagram');
  await form.getByRole('button', { name: 'Make short link' }).click();

  // Nothing is saved while a box needs fixing, and what was typed stays.
  await expect(form.getByRole('alert')).toHaveText(
    'Nothing was saved. Fix what’s marked.'
  );
  await expect(form.locator('[data-short-link-error="name"]')).toContainText(
    'small letters'
  );
  await expect(form.locator('[data-short-link-error="target"]')).toContainText(
    'https://'
  );
  await expect(form.getByLabel('Where you share it')).toHaveValue('instagram');
  await expectNoA11yViolations(page);

  await form.getByLabel('Name').fill('spring-sale');
  // Typed without https://, it's read as starting with it.
  await form.getByLabel('Goes to').fill('shop.example/sale');
  await form.getByRole('button', { name: 'Make short link' }).click();
  await expect(form.getByRole('status')).toHaveText(
    /^Made \/go\/spring-sale\./
  );

  const link = page.locator('[data-short-link="spring-sale"]');
  await expect(link).toContainText(`${handle}.levuche.page/go/spring-sale`);
  await expect(link).toContainText('Goes to https://shop.example/sale');
  // Its tags are on the card, not only in its form (#1502).
  await expect(link.locator('[data-link-tags]')).toHaveText(
    'Where you share it: instagram'
  );
  await expect(link.locator('[data-clicks]')).toHaveText('0 clicks');
  const qr = link.getByRole('link', { name: 'Download QR code' });
  await expect(qr).toHaveAttribute('download', 'spring-sale-qr-code.svg');
  await expect(qr).toHaveAttribute('href', /^data:image\/svg\+xml/);
  await expectNoA11yViolations(page);

  // Two links can't share a name.
  await form.getByLabel('Name').fill('spring-sale');
  await form.getByLabel('Goes to').fill('https://shop.example/other');
  await form.getByRole('button', { name: 'Make short link' }).click();
  await expect(form.locator('[data-short-link-error="name"]')).toHaveText(
    'Another of your short links has this name.'
  );

  // The row says how many there are.
  await page.goto(`/sites/${id}/settings?open=links`);
  await expect(row(page)).toContainText('1 link, 0 clicks');

  // Changing where it goes keeps its name.
  await link.getByText('Change where it goes').click();
  const change = link.getByRole('form', { name: 'Change /go/spring-sale' });
  await change.getByLabel('Goes to').fill('https://shop.example/summer');
  await change.getByLabel('What it’s for').fill('summer');
  await change.getByRole('button', { name: 'Save' }).click();
  await expect(change.getByRole('status')).toHaveText(
    'Saved. The link goes there now.'
  );
  await expect(link).toContainText('Goes to https://shop.example/summer');
  await expect(link.locator('[data-link-tags]')).toHaveText(
    'Where you share it: instagram, What it’s for: summer'
  );

  await change.getByRole('button', { name: 'Remove this link' }).click();
  await expect(link).toHaveCount(0);
  await page.goto(`/sites/${id}/settings`);
  await expect(row(page)).toContainText('None yet');
});
