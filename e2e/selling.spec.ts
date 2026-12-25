import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { WEBSITE } from './website';

// Selling's switches (#186) against the stand-in Buildbase server and a
// local D1: every page shows selling sections in Add a section unless staff
// turned selling off for it (sites.selling_allowed, with SELLING=on in
// e2e/e2e.env), its Featured product picks one of the page's products
// (#188) and goes on sale with the sale card (#189), and the kill switch
// flips on the staff screen. Skipped on
// a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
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
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** Opens the Featured product section's settings, if they're closed. */
async function openFeatured(page: Page) {
  // The section list's button opens its settings (its name also carries
  // the sale note); the preview has a Featured product button of its own.
  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Featured product',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  await expect(panel).toHaveAttribute('aria-expanded', 'true');
}

async function openAddSection(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  return page.getByRole('dialog', { name: 'Add a section', exact: true });
}

test('selling sections show unless staff turned selling off for the page', async ({
  page,
  request,
}) => {
  // The whole path, off and on to Put on sale and off again, signs in four
  // times and reloads the editor four: more than the 30 seconds one step
  // needs.
  test.setTimeout(90_000);
  const creator = newCreator();
  const handle = newHandle();
  await signInAs(page, creator);
  const id = await makeSite(page, 'Pilot shop', handle);

  // A new page may sell: Add a section lists Featured product.
  let sheet = await openAddSection(page, id);
  await expect(sheet.locator('[data-section="featured-pack"]')).toHaveCount(1);

  // Staff turn selling off for it: no selling sections.
  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page.getByLabel('Page address to turn selling off for').fill(handle);
  await page
    .getByRole('button', { name: 'Turn selling off for this page' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Selling is off for that page.'
  );
  await expect(page.locator(`[data-selling-off="${handle}"]`)).toBeVisible();
  await expectNoA11yViolations(page);
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  await expect(sheet.locator('[data-section-picker]')).toBeVisible();
  await expect(sheet.locator('[data-section="featured-pack"]')).toHaveCount(0);

  // And back on.
  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page
    .getByRole('button', { name: `Turn selling back on for ${handle}` })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Selling is back on for that page.'
  );
  await expect(page.locator(`[data-selling-off="${handle}"]`)).toHaveCount(0);

  // Now Add a section lists Featured product, and adds it (#188).
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  const featured = sheet.locator('[data-section="featured-pack"]');
  await expect(featured).toContainText('Featured product');
  await expect(featured).not.toHaveAttribute('data-section-soon', '');
  await featured.click();
  await expect(sheet).toBeHidden();
  await saved(page);

  // With no product yet, the section leads to Start selling.
  const none = page.locator('[data-product-picker="none"]');
  await expect(none).toContainText('No products yet');
  await expect(none.getByRole('link', { name: 'Start selling' })).toBeVisible();
  await expectNoA11yViolations(page);

  // With one, the owner picks it, and its price comes with it, locked.
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: {
      workspaceId: id,
      title: 'Pilot wallpapers',
      summary: 'Twelve made-up wallpapers.',
      amount: 1200,
    },
  });
  const { id: itemId } = (await made.json()) as { id: string };
  await page.reload();
  await openFeatured(page);
  const product = page.getByLabel('Product', { exact: true });
  await product.selectOption({ label: 'Pilot wallpapers · $12' });
  await expect(page.locator('[data-product-picker="list"]')).toContainText(
    '$12, locked to the product'
  );
  await saved(page);
  await expectNoA11yViolations(page);

  // The editor read the selling checks before the product was picked: it
  // reads them again, so its Publish sheet lists what's left instead of
  // saying it can't check (#803), with no reload.
  const publishSheet = page.getByRole('dialog', { name: 'Publish your page' });
  await page.locator('[data-open-publish]').click();
  await expect(
    publishSheet.locator('[data-selling-gate="section-unconfirmed"]')
  ).toBeVisible();
  await expect(publishSheet.locator('[data-selling-cant-check]')).toHaveCount(
    0
  );
  await page.keyboard.press('Escape');
  await expect(publishSheet).toBeHidden();

  // It stays picked, and the preview shows the product's price.
  await page.reload();
  await openFeatured(page);
  await expect(product).toHaveValue(itemId);
  await expect(page.locator('[data-preview-screen]')).toContainText('$12');
  // The section had no line of its own, so it took the product's summary
  // (#1038), saved as its own words.
  await expect(page.locator('[data-preview-screen]')).toContainText(
    'Twelve made-up wallpapers.'
  );

  // Put on sale (#189, version B): the card shows the split and the small
  // print, and the press works only once "I confirm the above" is ticked.
  const card = page.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card).toContainText('Not on sale yet');
  await expect(card).toContainText('$12');
  // It opens the Seller terms at the section for downloads (#189).
  await expect(
    card.getByRole('link', { name: 'Creator rules' })
  ).toHaveAttribute('href', `${WEBSITE}/seller-terms#downloads`);
  const putOnSale = card.getByRole('button', { name: 'Put on sale' });
  await expect(putOnSale).toBeDisabled();
  await card.getByLabel('I confirm the above').check();
  // The tab keeps its title while the save refreshes the screen
  // (htmlLimitedBots in next.config.ts).
  await page.evaluate(() => {
    const root = document.documentElement;
    new MutationObserver(() => {
      if (!document.title) root.dataset.lostTitle = 'yes';
    }).observe(document.head, { childList: true, subtree: true });
  });
  await putOnSale.click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');
  await expect(card).toContainText('Goes on sale when you publish');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('html')).not.toHaveAttribute('data-lost-title');
  // The press confirms itself in a toast too, with the step that's left
  // (#1040).
  await expect(
    page.locator('[data-toast]', { hasText: 'Goes on sale when you publish' })
  ).toBeVisible();
  // On sale, the split folds under "How the price splits" (#1037).
  await expect(card.locator('[data-sale-card-split-details]')).toHaveJSProperty(
    'open',
    false
  );
  await expectNoA11yViolations(page);

  // The Publish sheet knows at once, with no reload (#803).
  await page.locator('[data-open-publish]').click();
  await expect(
    publishSheet.locator('[data-selling-gate]').first()
  ).toBeVisible();
  await expect(
    publishSheet.locator('[data-selling-gate="section-unconfirmed"]')
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(publishSheet).toBeHidden();

  // The press was recorded: it is still confirmed after a reload.
  await page.reload();
  await openFeatured(page);
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  // An AI agent can't press it (#193).
  const agent = await request.post(`${APP}/api/sites/${id}/sale-card`, {
    headers: { authorization: 'Bearer e2e-agent' },
    data: { blockId: 'any', confirmed: true },
  });
  expect(agent.status()).toBe(403);

  // The price changes in Buildbase: the card asks to confirm the new price,
  // with the box unticked again.
  await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, id: itemId, amount: 1500 },
  });
  await page.reload();
  await openFeatured(page);
  await expect(card).toHaveAttribute('data-sale-card', 'stale');
  await expect(card).toContainText('Its price changed to $15');
  const confirmNew = card.getByRole('button', { name: 'Confirm new price' });
  await expect(confirmNew).toBeDisabled();
  await card.getByLabel('I confirm the above').check();
  await confirmNew.click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  // Buildbase retired the old price and the product sells at a new one.
  // The press moved the section to it (#1444), so nothing asks to confirm
  // the price again: the publish checks go by the price the section names.
  await page.locator('[data-open-publish]').click();
  await expect(
    publishSheet.locator('[data-selling-gate]').first()
  ).toBeVisible();
  await expect(
    publishSheet.locator('[data-selling-gate="price-changed"]')
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(publishSheet).toBeHidden();
  // The section took its new saved time with the press: its next save
  // isn't refused as changed by someone else.
  await page.getByLabel(/^Title/).fill('Pilot wallpapers pack');
  await saved(page);
  // Both hold after a reload, at the new price.
  await page.reload();
  await openFeatured(page);
  await expect(page.getByLabel(/^Title/)).toHaveValue('Pilot wallpapers pack');
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');
  await expect(page.locator('[data-preview-screen]')).toContainText('$15');
  await page.getByLabel(/^Title/).fill('Pilot wallpapers');
  await saved(page);

  // See what buyers see (#189): the four steps a buyer goes through, at
  // the new price and in the page's look, then what each sale leaves the
  // creator, the same split as the card. Nothing in it sells.
  await card.getByRole('link', { name: 'See what buyers see' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/buyers/[^/]+$`));
  await expect(
    page.getByRole('heading', { name: 'See what buyers see', level: 1 })
  ).toBeVisible();
  const preview = page.locator('[data-buyer-preview]');
  await expect(preview.locator('[data-preview-step]')).toHaveCount(4);
  await expect(preview.locator('[data-preview-step="checkout"]')).toContainText(
    '$15'
  );
  await expect(preview.locator('[data-preview-step="checkout"]')).toContainText(
    'Pilot wallpapers'
  );
  await expect(
    preview
      .locator('[data-preview-step="checkout"]')
      .getByRole('button', { name: 'Continue to payment' })
  ).toBeDisabled();
  await expect(preview.locator('[data-preview-payment]')).toContainText('$15');
  const get = preview.locator('[data-what-you-get]');
  await expect(get).toContainText('For each sale of Pilot wallpapers:');
  await expect(get).toContainText('$15');
  await expectNoA11yViolations(page);
  await page.getByRole('link', { name: 'Back to the section' }).click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  // The smaller Product in a list sells the same way (#357): added from
  // Selling, it picks the product, its price comes locked, and its own
  // card is ready to put on sale.
  sheet = await openAddSection(page, id);
  const row = sheet.locator('[data-section="pack-row"]');
  await expect(row).toContainText('Product in a list');
  await row.click();
  await expect(sheet).toBeHidden();
  await saved(page);
  const rowPanel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Product in a list',
  });
  if ((await rowPanel.getAttribute('aria-expanded')) !== 'true')
    await rowPanel.click();
  const rowSettings = page.locator(
    `#${await rowPanel.getAttribute('aria-controls')}`
  );
  await rowSettings
    .getByLabel('Product', { exact: true })
    .selectOption({ label: 'Pilot wallpapers · $15' });
  await expect(
    rowSettings.locator('[data-product-picker="list"]')
  ).toContainText('$15, locked to the product');
  await saved(page);
  await expect(rowSettings.locator('[data-sale-card]')).toHaveAttribute(
    'data-sale-card',
    'ready'
  );
  await expectNoA11yViolations(page);

  // A picked product that goes off sale still shows in the picker by its
  // name and why, not as the bare word "Product" (#1039).
  await request.post(`${MOCK}/e2e/item`, {
    data: { id: itemId, state: 'removed' },
  });
  await page.reload();
  if ((await rowPanel.getAttribute('aria-expanded')) !== 'true')
    await rowPanel.click();
  const rowAgain = page.locator(
    `#${await rowPanel.getAttribute('aria-controls')}`
  );
  await expect(rowAgain.locator('[data-product-unlisted]')).toHaveText(
    'Pilot wallpapers · not on sale'
  );
  await request.post(`${MOCK}/e2e/item`, {
    data: { id: itemId, state: 'on_sale' },
  });

  // With selling turned off again, the page shows none.
  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page.getByLabel('Page address to turn selling off for').fill(handle);
  await page
    .getByRole('button', { name: 'Turn selling off for this page' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Selling is off for that page.'
  );
  await signInAs(page, creator);
  sheet = await openAddSection(page, id);
  await expect(sheet.locator('[data-section-picker]')).toBeVisible();
  await expect(sheet.locator('[data-section="featured-pack"]')).toHaveCount(0);
  await expect(sheet.locator('[data-section="pack-row"]')).toHaveCount(0);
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
        exact: true,
      })
      .click();
    await expect(page.getByRole('status').first()).toHaveText(
      to === 'on'
        ? 'Selling is on: every page that finished Start selling takes orders again.'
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
