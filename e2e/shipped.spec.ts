import { type APIRequestContext, expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';
import { MADE_UP_SHIPS_TO, SHIPPED_ITEM_TYPE } from './stand-in-selling.mjs';

// Shipped products (#349, #399): a Featured product sells something posted,
// with sizes at their own prices; its sale card shows each price's split
// and where it ships; Publish asks for the Shipping and returns policy; and
// Selling > Shipping says which countries the creator's rates really reach.
// Against the stand-in Buildbase server and a local D1. Skipped on a
// deployed preview. Every amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const SIZES = {
  options: [
    {
      id: 'size',
      name: 'Size',
      values: [
        { id: 's', label: 'Small' },
        { id: 'l', label: 'Large' },
      ],
    },
  ],
  variants: [
    {
      id: 'small',
      label: 'Small',
      optionValues: { size: 's' },
      amount: 2100,
      stock: 3,
    },
    {
      id: 'large',
      label: 'Large',
      optionValues: { size: 'l' },
      amount: 2500,
      stock: 4,
    },
  ],
};

async function shirt(request: APIRequestContext, workspaceId: string) {
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: {
      workspaceId,
      title: 'Test shirt',
      typeKey: 'physical',
      content: 'none',
      ...SIZES,
    },
  });
  expect(made.ok()).toBe(true);
  return ((await made.json()) as { id: string }).id;
}

const rates = (
  request: APIRequestContext,
  workspaceId: string,
  given: Record<string, unknown>[]
) =>
  request.post(`${MOCK}/e2e/shipping`, {
    data: { workspaceId, rates: given },
  });

test('a Featured product sells a shirt with sizes once a rate can send it', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Things to ship');
  const itemId = await shirt(request, id);

  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.locator('[data-section="featured-pack"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Featured product',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const settings = page.locator(
    `#${await panel.getAttribute('aria-controls')}`
  );
  await settings
    .locator(`select:has(option[value="${itemId}"])`)
    .selectOption(itemId);
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  // No rate yet: nothing to confirm.
  const card = settings.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'missing');
  await expect(card).toContainText('No shipping rate can send this product');

  expect((await rates(request, id, [{ name: 'Post', amount: 500 }])).ok()).toBe(
    true
  );
  await page.reload();
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card.locator('[data-sale-card-price]')).toHaveText('From $21');
  await expect(card.locator('[data-sale-card-split]')).toHaveCount(2);
  await expect(card.locator('[data-sale-card-ships]')).toContainText(
    'Ships to United States'
  );
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);

  await card.locator('[data-sale-card-confirm]').check();
  await card.locator('[data-sale-card-press]').click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  // A size's price changes: the creator confirms again.
  const [small, large] = SIZES.variants;
  expect(
    (
      await request.post(`${MOCK}/e2e/item`, {
        data: { id: itemId, variants: [small, { ...large, amount: 2700 }] },
      })
    ).ok()
  ).toBe(true);
  await page.reload();
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  await expect(card).toHaveAttribute('data-sale-card', 'stale');

  // Publish names the policy a page that ships needs, and the fix opens it.
  await page.goto(`${APP}/sites/${id}/publish`);
  const policies = page.locator('[data-selling-gate="policies-missing"]');
  await expect(policies).toContainText('Shipping and returns policy');
  await expect(
    page.locator('[data-selling-gate="choices-changed"]')
  ).toHaveCount(1);
  await page.goto(`${APP}/sites/${id}/settings?open=policies`);
  await expect(page.locator('[data-policy-shipping]')).toBeVisible();
});

test('Shipping says which countries every rate reaches', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Shipping rates');
  await shirt(request, id);
  // The stand-in lists no item types, so only this page offers shipping.
  await page.route('**/api/v1/public/item-types', (route) =>
    route.fulfill({
      json: { itemTypes: [SHIPPED_ITEM_TYPE] },
      headers: {
        'access-control-allow-origin': APP,
        'access-control-allow-credentials': 'true',
      },
    })
  );
  // Two rates that share no country: nobody could order.
  await rates(request, id, [
    { name: 'Home', amount: 500, countries: [MADE_UP_SHIPS_TO[0]] },
    { name: 'Away', amount: 900, countries: [MADE_UP_SHIPS_TO[1]] },
  ]);
  await page.goto(`${APP}/sites/${id}/selling/shipping`);
  const reach = page.locator('[data-shipping-reach]');
  await expect(reach).toContainText('Your rates share no country');
  await rates(request, id, [
    { name: 'Standard', amount: 500, countries: MADE_UP_SHIPS_TO },
    { name: 'Express', amount: 900, countries: MADE_UP_SHIPS_TO.slice(0, 2) },
  ]);
  await page.reload();
  await expect(reach).toContainText(
    'Buyers can order from: United States, Canada.'
  );
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);
});
