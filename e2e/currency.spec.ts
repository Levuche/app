import { expect, type Page, test } from '@playwright/test';
import { APP, draftPage, newCreator, signInAs } from './live-page';

// What a page costs, by the country its creator is in (place-currency.ts):
// rupees in India, dollars wherever Buildbase has no price in the country's
// own currency, and the currency of the first payment from then on. The
// stand-in Buildbase sells in dollars and rupees, and answers rupees to a
// call that names no currency, as Buildbase does, so one that forgets fails
// every test with a dollar price. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

/** Where the creator is, as Cloudflare would say (currency-here.ts). */
const goTo = (page: Page, country: string) =>
  page
    .context()
    .addCookies([{ name: 'lv-test-country', value: country, url: APP }]);
const openPublish = (page: Page, id: string) =>
  page.goto(`${APP}/sites/${id}/publish`);
const buyButtons = (page: Page) =>
  page.getByRole('button', { name: /^Buy for/ });
const said = (page: Page) => page.getByRole('status').first();

/** Presses Buy and pays: the checkout asks what the button says. */
async function pay(page: Page, price: string) {
  await page.getByRole('button', { name: `Buy for ${price}` }).click();
  await expect(
    page.getByRole('heading', { name: `Pay ${price}.00` })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(/\/publish\?done=paid/);
}

test('India sees and pays rupees, and keeps them after moving', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await goTo(page, 'IN');
  const { id } = await draftPage(page, 'Asha’s mehendi');
  await openPublish(page, id);
  await expect(buyButtons(page)).toHaveText(['Buy for ₹900']);
  await expect(page.locator('[data-buy]')).toContainText('₹900, paid once');
  await expect(page.locator('main')).not.toContainText('$');
  await pay(page, '₹900');
  await expect(said(page)).toContainText('your page is bought');

  // The page paid in rupees, so what it buys next is in rupees too.
  for (const country of ['IN', 'US']) {
    await goTo(page, country);
    await page.goto(`${APP}/sites/${id}/settings?open=footer`);
    await expect(page.locator('[data-badge-buy]')).toHaveText(
      'Hide the badge for ₹100 a year'
    );
  }
});

test('everywhere else pays dollars', async ({ page }) => {
  await signInAs(page, newCreator());
  const { id } = await draftPage(page, 'Sam’s cuts');
  // The US, a country whose own currency has no price, one with no currency
  // of its own in the list, and a place that can't be told.
  for (const country of ['US', 'FR', 'KE', 'XX']) {
    await goTo(page, country);
    await openPublish(page, id);
    await expect(buyButtons(page)).toHaveText(['Buy for $9']);
  }
  await pay(page, '$9');
});

test('a price that changed since the page opened is shown again, not charged', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await goTo(page, 'IN');
  const { id } = await draftPage(page, 'Ravi’s yoga');
  await openPublish(page, id);
  await expect(buyButtons(page)).toHaveText(['Buy for ₹900']);
  await goTo(page, 'US');
  await buyButtons(page).click();
  await expect(page).toHaveURL(/\/publish\?done=price-changed/);
  await expect(said(page)).toHaveText(
    'The price is different now, so nothing was charged. Check it below, then buy when you’re ready.'
  );
  await expect(buyButtons(page)).toHaveText(['Buy for $9']);
  await pay(page, '$9');
});
