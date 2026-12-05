import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Selling's switches (#186) against the stand-in Buildbase server and a
// local D1: a page shows selling sections in Add a section only once staff
// put it in the selling pilot (sites.selling_allowed, with SELLING=on in
// e2e/e2e.env), and the kill switch flips on the staff screen. Skipped on
// a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
// In STAFF_USER_IDS in e2e/e2e.env.
const STAFF = 'e2e-staff';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  // As e2e/report.spec.ts does: leave the app, and start with nothing a
  // signed-out visit left behind.
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.goto(`${APP}/api/auth/session`);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto('about:blank');
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

async function makeSite(page: Page, name: string, handle: string) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

async function openAddSection(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  return page.getByRole('dialog', { name: 'Add a section', exact: true });
}

test('selling sections show only for a page in the selling pilot', async ({
  page,
}) => {
  const creator = newCreator();
  const handle = newHandle();
  await signInAs(page, creator);
  const id = await makeSite(page, 'Pilot shop', handle);

  // Out of the pilot: no selling sections.
  let sheet = await openAddSection(page, id);
  await expect(sheet.locator('[data-section-picker]')).toBeVisible();
  await expect(sheet.locator('[data-section="featured-pack"]')).toHaveCount(0);

  // Staff put the page in the pilot.
  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page.getByLabel('Page address to add').fill(handle);
  await page.getByRole('button', { name: 'Add to the pilot' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'That page is in the selling pilot.'
  );
  await expect(page.locator(`[data-pilot="${handle}"]`)).toBeVisible();
  await expectNoA11yViolations(page);

  // Now Add a section lists Featured product, which says it's coming soon.
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  const featured = sheet.locator('[data-section="featured-pack"]');
  await expect(featured).toContainText('Featured product');
  await expect(featured).toHaveAttribute('data-section-soon', '');
  await featured.click();
  await expect(
    sheet.getByText('Putting things on sale is coming soon')
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await sheet.getByRole('button', { name: 'Back to sections' }).click();
  await expect(featured).toBeFocused();

  // Taken out again, the page shows none.
  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page.getByRole('button', { name: `Take ${handle} out` }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'That page is out of the selling pilot.'
  );
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  await expect(sheet.locator('[data-section-picker]')).toBeVisible();
  await expect(sheet.locator('[data-section="featured-pack"]')).toHaveCount(0);
});

test('staff flip the kill switch, and it is logged', async ({ page }) => {
  await signInAs(page, STAFF);
  await page.goto('/staff');
  const form = page.locator('[data-kill-switch]');
  const was = await form.getAttribute('data-kill-switch');
  const flip = async (to: 'on' | 'off') => {
    await page
      .getByRole('button', {
        name: to === 'on' ? 'Turn selling on' : 'Turn selling off',
      })
      .click();
    await expect(page.getByRole('status').first()).toHaveText(
      to === 'on'
        ? 'Selling is on: pages in the pilot take orders again.'
        : 'Selling is off: no page takes orders until it’s turned on.'
    );
    await expect(
      page.getByText(`Selling turned ${to}`, { exact: false }).first()
    ).toBeVisible();
  };
  // Both ways, ending as it started.
  if (was === 'off') {
    await flip('on');
    await flip('off');
  } else {
    await flip('off');
    await flip('on');
  }
});
