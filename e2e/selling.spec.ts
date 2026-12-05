import { execFileSync } from 'node:child_process';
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
const MOCK = 'http://localhost:3101';
/** Made up: no real price is ever written down. */
const MADE_UP_AMOUNT = 4321;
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

  // Now Add a section lists Featured product (added in the test below).
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  const featured = sheet.locator('[data-section="featured-pack"]');
  await expect(featured).toContainText('Featured product');
  await expect(featured).toContainText('One product with a Buy button');
  await expectNoA11yViolations(page);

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

/** Runs one statement on the app's local D1, as e2e/sites.spec.ts does. */
function d1(sql: string) {
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
}

/** A made-up price in words, as the app writes it. */
const priceWords = (amount: number) =>
  new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' }).format(
    amount / 100
  );

test('a Featured product picks one of the page’s products, and keeps it', async ({
  page,
  request,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Product page', handle);
  // In the selling pilot, as staff put it there (the test above).
  d1(
    `UPDATE sites SET selling_allowed = 1 WHERE id =
     (SELECT site_id FROM handles WHERE handle = '${handle}')`
  );

  // Added from Add a section, it opens with no product yet.
  const sheet = await openAddSection(page, id);
  await sheet.locator('[data-section="featured-pack"]').click();
  const section = page.locator('[data-editor-block="featured-pack"]');
  await expect(section).toHaveAttribute('data-open', 'true');
  await expect(section.locator('[data-sale-note]')).toHaveText(
    'Not on sale yet'
  );
  const empty = section.locator('[data-no-products]');
  await expect(empty).toContainText('No products yet');
  await expect(
    empty.getByRole('link', { name: 'Start selling' })
  ).toHaveAttribute('href', `/sites/${id}/selling`);
  await expectNoA11yViolations(page);

  // A product in the stand-in Buildbase, then the picker lists it.
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Made-up guide', amount: MADE_UP_AMOUNT },
  });
  expect(made.ok()).toBe(true);
  const { id: itemId } = (await made.json()) as { id: string };
  await page.reload();
  await section.locator('h3 button').click();
  const product = section.getByLabel('Product', { exact: true });
  await product.selectOption(itemId);
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await expect(section.locator('[data-product-picker]')).toHaveAttribute(
    'data-product-picker',
    itemId
  );
  // The price comes with the product, locked; the title follows it.
  const price = priceWords(MADE_UP_AMOUNT);
  await expect(section.locator('[data-locked-price]')).toHaveText(
    `${price}, locked to the product`
  );
  const title = section.getByLabel(/^Title/);
  await expect(title).toHaveValue('Made-up guide');
  const preview = page.locator('[data-block="featured-pack"]').first();
  await expect(preview).toContainText(price);
  // Picked is not on sale: that waits for Put on sale.
  await expect(section.locator('[data-sale-note]')).toHaveText(
    'Not on sale yet'
  );
  await expectNoA11yViolations(page);

  // The heading is the creator's to change; the product stays.
  await title.fill('My best guide');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.reload();
  await section.locator('h3 button').click();
  await expect(section.locator('[data-product-picker]')).toHaveAttribute(
    'data-product-picker',
    itemId
  );
  await expect(section.getByLabel('Product', { exact: true })).toHaveValue(
    itemId
  );
  await expect(section.getByLabel(/^Title/)).toHaveValue('My best guide');
  await expect(section.locator('[data-locked-price]')).toHaveText(
    `${price}, locked to the product`
  );
  await expect(preview).toContainText('My best guide');
  await expect(preview).toContainText(price);

  // A new price in the products shows after a reload.
  expect(
    (
      await request.post(`${MOCK}/e2e/item`, {
        data: { id: itemId, amount: MADE_UP_AMOUNT + 100 },
      })
    ).ok()
  ).toBe(true);
  await page.reload();
  await section.locator('h3 button').click();
  await expect(section.locator('[data-locked-price]')).toHaveText(
    `${priceWords(MADE_UP_AMOUNT + 100)}, locked to the product`
  );
  await expect(preview).toContainText(priceWords(MADE_UP_AMOUNT + 100));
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
