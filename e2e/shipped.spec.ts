import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';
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
      quantity: { min: 1, max: 3 },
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
  await offerShipped(page);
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

/** Lets this page offer shipped products: the stand-in lists no types. */
const offerShipped = (page: Page) =>
  page.route('**/api/v1/public/item-types', (route) =>
    route.fulfill({
      json: { itemTypes: [SHIPPED_ITEM_TYPE] },
      headers: {
        'access-control-allow-origin': APP,
        'access-control-allow-credentials': 'true',
      },
    })
  );

test('Shipping says where a new rate reaches as soon as it is saved', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'First rate');
  await shirt(request, id);
  await offerShipped(page);
  await page.goto(`${APP}/sites/${id}/selling/shipping`);
  const reach = page.locator('[data-shipping-reach]');
  await expect(reach).toContainText('Add a rate to start selling');
  await expect(page.locator('[data-shipping="not-offered"]')).toHaveCount(0);
  await page
    .getByTestId('bb-shipping-rates')
    .getByRole('button')
    .first()
    .click();
  const form = page.getByRole('dialog');
  await form.locator('#bb-rate-name').fill('Standard');
  await form.locator('#bb-rate-amount').fill('5');
  await form.locator('#bb-rate-currency').fill('usd');
  await form.locator('#bb-rate-countries').fill(MADE_UP_SHIPS_TO.join(', '));
  await form.locator('button[type="submit"]').click();
  await expect(form).toBeHidden();
  await expect(reach).toContainText(
    'Buyers can order from: United States, Canada, Australia.'
  );
});

test('the product form’s lists open over it, and Escape closes one thing at a time', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Counted stock');
  await shirt(request, id);
  await offerShipped(page);
  await page.goto(`${APP}/sites/${id}/selling/products`);
  const opener = page.locator('[data-products-new-shipped]');
  await opener.click();
  const sheet = page.getByRole('dialog', {
    name: 'New shipped product',
    exact: true,
  });
  await expect(sheet).toBeVisible();
  // The page under it can't be used while it's open.
  await expect(page.locator('body > [inert]').first()).toBeAttached();
  await sheet.locator('#bb-item-title').fill('Counted shirt');
  // Buildbase asks for a price and stock once there's an option to sell.
  await sheet.getByTestId('bb-item-options').getByRole('button').click();
  const option = sheet.getByTestId('bb-item-option-axis');
  await option.locator('[id$="-name"]').fill('Size');
  await option.locator('[id$="-value-v1"]').fill('Small');
  const stock = sheet.getByRole('combobox', { name: 'Stock' });
  await stock.click();
  // A real press: it fails when the sheet covers the list.
  await page.getByRole('option', { name: 'Limited', exact: true }).click();
  await expect(stock).toHaveText('Limited');
  await expect(sheet.locator('[id$="-available"]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page, '[data-form-sheet]');

  await stock.click();
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#bb-item-title')).toHaveValue('Counted shirt');
  // Help over the form (#1040) leaves what was typed as it was.
  await sheet.locator('[data-guide-link="selling"]').click();
  const help = page.locator('[data-help-panel]');
  await expect(
    help.getByRole('heading', { name: 'Products you ship', exact: true })
  ).toBeInViewport();
  // A press on its words takes focus off the panel's own title; Escape still
  // closes the guide and not the sheet under it.
  await help.getByRole('article').locator('p').first().click();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(sheet).toBeVisible();
  // The page under the sheet is out of reach again.
  await expect(page.locator('body > [inert]').first()).toBeAttached();
  await expect(sheet.locator('#bb-item-title')).toHaveValue('Counted shirt');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(page.locator('body > [inert]')).toHaveCount(0);
  await expect(opener).toBeFocused();
});

/**
 * The shirt on sale on the live page, as a Put on sale press and a publish
 * leave it (e2e/buy.spec.ts onSale), with its Shipping and returns policy.
 */
async function shirtOnSale(request: APIRequestContext, id: string) {
  const itemId = await shirt(request, id);
  const { item } = (await (
    await request.post(`${MOCK}/e2e/item`, { data: { id: itemId } })
  ).json()) as {
    item: {
      variants: { id: string; prices: { id: string; amount: number }[] }[];
    };
  };
  expect(
    (
      await rates(request, id, [
        { name: 'Standard', amount: 500, countries: ['US', 'CA'] },
        { name: 'Express', amount: 900, countries: ['US', 'CA'] },
      ])
    ).ok()
  ).toBe(true);
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const [first] = item.variants;
  const blockId = `ship-${randomUUID().slice(0, 8)}`;
  const [confirmation, policy, words] = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const block = JSON.stringify({
    id: blockId,
    type: 'featured-pack',
    props: {
      title: 'Test shirt',
      sell: {
        itemId,
        variantId: first.id,
        priceId: first.prices[0].id,
      },
    },
  });
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com' },
    terms: 'https://seller.example/terms',
    refund: 'https://seller.example/refund',
  });
  const choices = item.variants
    .map((one) => `${one.id}:${one.prices[0].id}:${one.prices[0].amount}`)
    .sort()
    .join(',');
  d1(
    `INSERT INTO versions (site_id, number, snapshot, published_by)
       SELECT site_id, 2,
         json_set(
           json_insert(snapshot, '$.pages[0].blocks[#]', json('${block}')),
           '$.legal',
           json_patch(coalesce(json_extract(snapshot, '$.legal'), '{}'),
             json('${legal}'))
         ),
         'e2e'
       FROM versions WHERE site_id = ${site} AND number = 1;
     INSERT INTO policies (id, site_id, kind, topic, position)
       VALUES ('${policy}', ${site}, 'other', 'shipping', 9);
     INSERT INTO policy_versions (id, policy_id, status, number, title,
       description, slug, body, published_by, published_at)
       VALUES ('${words}', '${policy}', 'published', 1,
       'Shipping and returns', '', 'shipping-and-returns',
       'Posted within two days.', 'e2e', '2026-01-01T00:00:00Z');
     INSERT INTO version_policies (site_id, version, policy_id,
       policy_version_id) VALUES (${site}, 2, '${policy}', '${words}');
     INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, choices)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${itemId}',
       '${first.id}', '${first.prices[0].id}', ${first.prices[0].amount},
       'usd', 'physical', '${'a'.repeat(64)}', 'e2e-1', 'e2e', '${choices}');
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return { itemId, blockId };
}

test('a visitor picks a size and a country, pays, and follows the parcel', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Shirts by post');
  const { blockId } = await shirtOnSale(request, id);
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  await expect(page.locator('main')).toContainText('From $21');
  await page.goto(`${SITES}/${handle}/buy/${blockId}`);
  const main = page.locator('main');
  await expect(main).toContainText('From $21');
  await expect(
    main.getByRole('link', { name: 'Shipping and returns policy' }).first()
  ).toHaveAttribute('href', /\/shipping-and-returns$/);
  await expectNoA11yViolations(page);

  // Update shows the picked size's price and shipping, and keeps the rest.
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Large, $25').check();
  await page.getByLabel('How many').fill('2');
  await page.getByLabel('Country').selectOption('CA');
  await page.getByRole('button', { name: 'Update' }).click();
  await expect(main).toContainText('$50 (2 × $25)');
  await expect(main).toContainText('Standard $5; Express $9');
  await expect(page.getByLabel('Your name')).toHaveValue('Test Buyer');
  await expect(page.getByLabel('Country')).toHaveValue('CA');
  await expect(page.getByLabel('Large, $25')).toBeChecked();
  await expectNoA11yViolations(page);

  await page.getByLabel('Your email').fill('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 50.00 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(main).toContainText('Thanks for your order');
  await expect(main).toContainText('Size: Large');
  await expect(main).toContainText('Ships to Testville, Canada');
  await expect(main).toContainText('Being prepared');
  await expect(main).not.toContainText('Made Up Street');
  await expectNoA11yViolations(page);

  // The creator ships it: the same page has the carrier's tracking.
  const orderId = new URL(page.url()).searchParams.get('order');
  const sent = await request.post(`${MOCK}/e2e/shipment`, {
    data: {
      orderId,
      carrier: 'USPS',
      trackingNumber: '9400',
      trackingUrl: 'https://tools.usps.com/go/TrackConfirmAction?tLabels=9400',
    },
  });
  expect(sent.ok()).toBe(true);
  await page.reload();
  await expect(main).toContainText('On its way');
  await expect(
    main.getByRole('link', { name: 'Track with USPS' })
  ).toHaveAttribute('href', /^https:\/\/tools\.usps\.com\//);
});

test('the creator finds an order to ship, copies the address and sends it', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Orders to send');
  const { blockId } = await shirtOnSale(request, id);
  // A buyer pays, in a browser of their own.
  const browser = page.context().browser();
  if (!browser) throw new Error('No browser');
  const buyer = await browser.newPage();
  await buyer.goto(`${SITES}/${handle}/buy/${blockId}`);
  await buyer.getByLabel('Your name').fill('Test Buyer');
  await buyer.getByLabel('Large, $25').check();
  await buyer.getByLabel('Country').selectOption('US');
  await buyer.getByRole('button', { name: 'Update' }).click();
  await buyer.getByLabel('Your email').fill('buyer@example.com');
  await buyer.getByRole('button', { name: 'Continue to payment' }).click();
  await buyer.getByRole('button', { name: 'Pay' }).click();
  await expect(buyer.locator('main')).toContainText('Being prepared');

  const orders = `${APP}/sites/${id}/selling/orders`;
  await page.goto(`${orders}?state=to-ship`);
  await expect(page.locator('[data-filter="to-ship"]')).toHaveAttribute(
    'aria-current',
    'true'
  );
  await expect(page.locator('[data-order-ship="to-ship"]')).toHaveCount(1);
  await page.locator('[data-order-open]').click();
  const sheet = page.locator('[data-sheet="order-sheet"]');
  const shipping = sheet.locator('[data-order-shipping]');
  await expect(sheet).toContainText('Size: Large');
  await expect(shipping.locator('[data-order-address]')).toContainText(
    '12 Made Up Street'
  );
  await expect(
    shipping.getByRole('button', { name: 'Copy address' })
  ).toBeVisible();
  // Before it's sent, a refund says not to post it.
  await sheet.locator('[data-order-refund-start]').click();
  await expect(sheet.locator('[data-order-refund-confirm]')).toContainText(
    'Don’t post the order'
  );
  await sheet.getByRole('button', { name: 'Keep the order' }).click();

  await shipping.locator('[data-order-ship-start]').click();
  await shipping.getByLabel('Carrier').selectOption('USPS');
  await shipping.getByLabel('Tracking number').fill('9400');
  await expectNoA11yViolations(page);
  await shipping.locator('[data-order-ship-send]').click();
  const parcel = shipping.locator('[data-order-parcel]');
  await expect(parcel).toHaveAttribute('data-order-parcel', 'in_transit');
  await expect(parcel).toContainText('USPS, 9400');
  await buyer.reload();
  await expect(buyer.locator('main')).toContainText('On its way');

  await parcel.locator('[data-order-move="delivered"]').click();
  await expect(parcel).toHaveAttribute('data-order-parcel', 'delivered');
  await page.goto(`${orders}?state=delivered`);
  await expect(page.locator('[data-order-ship="delivered"]')).toHaveCount(1);
  await buyer.reload();
  await expect(buyer.locator('main')).toContainText('Delivered');

  // The download of the orders has no street address in it.
  const csv = await page.request.get(`${APP}/api/sites/${id}/orders`);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).not.toContain('Made Up Street');
  await buyer.close();
});
