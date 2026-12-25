import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { serviceText } from '../src/lib/selling/services';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  setRole,
  signInAs,
  SITES,
} from './live-page';

// Custom work (#348): a Service section picks a service product and goes on
// sale with a sale card that lists its packages, deposit, delivery time and
// questions; the live page then shows what the press confirmed. Against the
// stand-in Buildbase server, a local D1 and the sites Worker. Skipped on a
// deployed preview. Every amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** Made up: two packages with half now, a week to deliver, two questions. */
const SERVICE = {
  days: 7,
  tiers: [
    { label: 'Small', amount: 4000, deposit: 5000 },
    { label: 'Large', amount: 9000, deposit: 5000 },
  ],
  questions: [
    {
      slug: 'brief',
      title: 'What do you need?',
      type: 'text',
      required: true,
      max: 2000,
    },
    { slug: 'photo', title: 'A link to your photo', type: 'link' },
  ],
};

/** A ready seller and a service on sale. */
async function serviceProduct(request: APIRequestContext, workspaceId: string) {
  const seller = await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId, state: 'ready' },
  });
  expect(seller.ok()).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId, title: 'Test portrait', service: SERVICE },
  });
  expect(made.ok()).toBe(true);
  return (await made.json()) as { id: string };
}

/**
 * The Service on sale on the live page, as a Put on sale press and a
 * publish leave it, made in the database as e2e/tips.spec.ts does:
 * publishing a page that sells needs Seller terms and payments that no
 * test agrees to.
 */
function serviceOnSale(workspaceId: string, itemId: string) {
  const site = `(SELECT id FROM sites WHERE workspace_id = '${workspaceId}')`;
  const blockId = `service-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const service = serviceText({
    days: SERVICE.days,
    tiers: SERVICE.tiers.map((tier, at) => ({
      variantId: `package-${at + 1}`,
      priceId: `usd-${tier.amount}`,
      name: tier.label,
      amount: tier.amount,
      depositBps: tier.deposit,
    })),
    questions: [
      {
        key: 'brief',
        label: 'What do you need?',
        kind: 'longText',
        required: true,
      },
      {
        key: 'photo',
        label: 'A link to your photo',
        kind: 'link',
        required: false,
      },
    ],
  });
  const block = JSON.stringify({
    id: blockId,
    type: 'service-card',
    props: {
      title: 'A portrait of your pet',
      includes: ['One high-resolution picture'],
      sell: { itemId, variantId: 'package-1', priceId: 'usd-4000' },
    },
  });
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com' },
    terms: 'https://seller.example/terms',
    refund: 'https://seller.example/refund',
  });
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
     INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, service)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${itemId}',
       'package-1', 'usd-4000', 4000, 'usd', 'service',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', '${service}');
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return blockId;
}

test('a Service is added, picks a service and goes on sale from its card', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Services in the editor');
  const { id: itemId } = await serviceProduct(request, id);

  // Add a section lists it beside the other selling sections.
  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  const choice = sheet.locator('[data-section="service-card"]');
  await expect(choice).toContainText('Service');
  await choice.click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Service',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const settings = page.locator(
    `#${await panel.getAttribute('aria-controls')}`
  );
  await settings
    .getByLabel('Product', { exact: true })
    .selectOption({ value: itemId });
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  // The card lists everything a press confirms.
  const card = settings.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card).toContainText('Seller terms: services');
  await expect(card.locator('[data-sale-card-package]')).toHaveText([
    /Small, \$40.*\$20 when they order, \$20 when it’s ready/,
    /Large, \$90.*\$45 when they order, \$45 when it’s ready/,
  ]);
  await expect(card).toContainText('Delivered within 7 days');
  await expect(card.locator('[data-sale-card-question]')).toHaveText([
    'What do you need?',
    'A link to your photo',
  ]);
  await expectNoA11yViolations(page);
  await settings.locator('[data-sale-card-confirm]').check();
  await settings.getByRole('button', { name: 'Put on sale' }).click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  // A new delivery time asks for a new press, and says it isn't the price.
  await request.post(`${MOCK}/e2e/item`, {
    data: { id: itemId, service: { days: 9 } },
  });
  await page.reload();
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  await expect(card).toHaveAttribute('data-sale-card', 'stale');
  await expect(card.locator('[data-sale-card-stale]')).toContainText(
    'delivery time or questions changed'
  );
});

test('a visitor sees the packages, deposit and delivery time on the live page', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Services on the page');
  const { id: itemId } = await serviceProduct(request, id);
  const blockId = serviceOnSale(id, itemId);

  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  const section = page.locator('[data-block="service-card"]').first();
  await expect(section).toContainText('A portrait of your pet');
  // Two lines of the card, with no space between their words.
  await expect(section).toContainText(/From\s*\$40/);
  await expect(section).toContainText('Large');
  await expect(section).toContainText('$90');
  await expect(section).toContainText('Delivered within 7 days');
  await expect(section).toContainText('50% now, the rest when it’s ready');
  await expect(section.locator(`a[href$="/buy/${blockId}"]`)).toBeVisible();
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
});

/** The answers kept for the page (#395), in the order they were asked. */
function answersKept(workspaceId: string) {
  return d1<{ answer: string }>(
    `SELECT order_answers.answer FROM order_answers
       JOIN sites ON sites.id = order_answers.site_id
       WHERE sites.workspace_id = '${workspaceId}' ORDER BY position`
  ).map((one) => one.answer);
}

test('a buyer picks a package, answers the questions and pays the deposit’s order', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Services to buy');
  const { id: itemId } = await serviceProduct(request, id);
  const blockId = serviceOnSale(id, itemId);
  const buyUrl = `${SITES}/${handle}/buy/${blockId}`;

  await page.context().clearCookies();
  await page.goto(buyUrl);
  const main = page.locator('main');
  await expect(main).toContainText('From $40');
  await expect(main).toContainText('Pick a package');
  await expect(main).toContainText('Pay $45 now and $45 when it’s ready.');
  await expect(main).toContainText('Delivered within 7 days of your order.');
  await expect(main).toContainText('may turn your request down');
  // What the card is for, the later charge and where the answers go.
  await expect(main).toContainText('Your card is used only for this order.');
  await expect(main).toContainText('180 days after your order is delivered');
  const cardBox = page.getByRole('checkbox', {
    name: /my card is kept and charged the rest of the price, once/,
  });
  await expect(cardBox).not.toBeChecked();
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);

  // Sent with nothing answered, the server draws the form again, keeps
  // what was typed and starts no checkout.
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Your email').fill('buyer@example.com');
  await page
    .getByLabel('A link to your photo (optional)')
    .fill('http://example.com/cat');
  await main.locator('form').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(main).toContainText('Pick one to continue.');
  await expect(main).toContainText('Answer this to continue.');
  await expect(main).toContainText('Add a link that starts with https://.');
  await expect(page.getByLabel('Your name')).toHaveValue('Test Buyer');
  await expectNoA11yViolations(page);
  expect(answersKept(id)).toEqual([]);

  // Put right, it goes on to pay and the answers are kept.
  await page.getByRole('radio', { name: /Large/ }).check();
  await page.getByLabel('What do you need?').fill('A cat, asleep');
  await page
    .getByLabel('A link to your photo (optional)')
    .fill('https://example.com/cat');
  // Not before they agree to the later charge.
  await main.locator('form').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
  });
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(main).toContainText('Tick the box to continue.');
  await expect(cardBox).toHaveAttribute('aria-invalid', 'true');
  await expectNoA11yViolations(page);
  expect(answersKept(id)).toEqual([]);
  await cardBox.check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 45.00 USD' })
  ).toBeVisible();
  expect(answersKept(id)).toEqual(['A cat, asleep', 'https://example.com/cat']);

  // Left without paying, the form is as the buyer left it, at a glance and
  // to a keyboard, and goes on to pay again.
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`${buyUrl}?back=1`);
  await expect(page.getByRole('radio', { name: /Large/ })).toBeChecked();
  await expect(page.getByLabel('Your name')).toHaveValue('Test Buyer');
  await expect(page.getByLabel('Your email')).toHaveValue('buyer@example.com');
  await expect(page.getByLabel('What do you need?')).toHaveValue(
    'A cat, asleep'
  );
  await expect(page.getByLabel('A link to your photo (optional)')).toHaveValue(
    'https://example.com/cat'
  );
  // Each payment needs its own yes to the later charge.
  await expect(cardBox).not.toBeChecked();
  await expectNoA11yViolations(page);
  await cardBox.check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 45.00 USD' })
  ).toBeVisible();

  // Paid, the order page says how it's going, with the buyer's answers.
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/order\\?order=[a-f0-9]{24}&token=\\w+$`)
  );
  const orderUrl = page.url();
  const orderId = new URL(orderUrl).searchParams.get('order')!;
  const summary = page.locator('[data-checkout="order"]');
  await expect(summary).toHaveAttribute('data-order-state', 'requested');
  await expect(main).toContainText('$45 of $90 paid');
  await expect(main).toContainText('$45 is left to pay.');
  await expect(main).toContainText('once all of it is paid');
  await expect(main).toContainText('A cat, asleep');
  await expect(page.getByRole('button', { name: 'Pay the rest' })).toHaveCount(
    0
  );
  await expectNoA11yViolations(page);

  // The creator starts it, then asks for the rest, and the card is refused:
  // the buyer pays it here.
  d1(
    `UPDATE service_orders SET started_at = '2026-12-01T10:00:00.000Z',
       start_note = 'On it today' WHERE order_id = '${orderId}'`
  );
  await request.post(`${MOCK}/e2e/order`, {
    data: { orderId, rest: 'failed' },
  });
  await page.goto(orderUrl);
  await expect(summary).toHaveAttribute('data-order-state', 'in-progress');
  await expect(main).toContainText('On it today');
  await expect(main).toContainText('Your card was refused for the last $45.');
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Pay the rest' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 45.00 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(orderUrl);
  await expect(page.getByRole('button', { name: 'Pay the rest' })).toHaveCount(
    0
  );
  await expect(main).toContainText('$90');
  await expect(main).not.toContainText('left to pay');

  // Delivered, with a link and a note.
  d1(
    `UPDATE service_orders SET delivered_at = '2026-12-02T10:00:00.000Z',
       delivery_note = 'Hope you like it',
       delivery_link = 'https://example.com/portrait'
       WHERE order_id = '${orderId}'`
  );
  await page.goto(orderUrl);
  await expect(summary).toHaveAttribute('data-order-state', 'delivered');
  await expect(main).toContainText('Hope you like it');
  await expect(
    main.locator('a[href="https://example.com/portrait"]')
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);

  // They are never on the live page.
  await page.goto(`${SITES}/${handle}`);
  await expect(page.locator('main')).not.toContainText('A cat, asleep');
});

test('the creator starts, charges, delivers a file, and turns one down', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(180_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Services to do');
  const { id: itemId } = await serviceProduct(request, id);
  const blockId = serviceOnSale(id, itemId);

  /** A buyer orders the small package and pays its deposit. */
  const buyer = await (await browser.newContext()).newPage();
  const order = async (brief: string) => {
    await buyer.goto(`${SITES}/${handle}/buy/${blockId}`);
    await buyer.getByRole('radio', { name: /Small/ }).check();
    await buyer.getByLabel('Your name').fill('Test Buyer');
    await buyer.getByLabel('Your email').fill('buyer@example.com');
    await buyer.getByLabel('What do you need?').fill(brief);
    await buyer.getByRole('checkbox', { name: /my card is kept/ }).check();
    await buyer.getByRole('button', { name: 'Continue to payment' }).click();
    await buyer.getByRole('button', { name: 'Pay' }).click();
    await expect(buyer.locator('[data-order-state="requested"]')).toBeVisible();
    return new URL(buyer.url());
  };
  const first = await order('A cat, asleep');
  const firstId = first.searchParams.get('order')!;

  // The request is there with the answers, as text only.
  await page.goto(`${APP}/sites/${id}/selling/requests`);
  const row = page.locator(`[data-request="${firstId}"]`);
  await expect(row).toContainText('Test Buyer');
  await expect(row.locator('[data-request-group="new"]')).toHaveText('New');
  await expectNoA11yViolations(page);
  await row.locator('[data-request-open]').click();
  const detail = page.locator('[data-request-detail]');
  await expect(detail).toContainText('A cat, asleep');
  await expect(detail).toContainText('buyer@example.com');
  await expectNoA11yViolations(page);

  // Start.
  const part = (action: string) =>
    page.locator(`[data-request-action="${action}"]`);
  await part('start').getByLabel('Note to the buyer').fill('On it');
  await part('start').getByRole('button').click();
  await expect(
    detail.locator('[data-request-group="in-progress"]')
  ).toBeVisible();

  // The rest is refused, then taken.
  await request.post(`${MOCK}/e2e/order`, {
    data: { orderId: firstId, refuseCharge: true },
  });
  await part('charge').getByRole('button', { name: 'Charge $20' }).click();
  await expect(part('charge')).toContainText('The buyer will be asked to pay.');
  await request.post(`${MOCK}/e2e/order`, {
    data: { orderId: firstId, refuseCharge: false },
  });
  await part('charge').getByRole('button').click();
  await expect(part('charge')).toHaveCount(0);

  // Deliver: nothing yet is said, then a file.
  await part('deliver')
    .getByRole('button', { name: 'Deliver to the buyer' })
    .click();
  await expect(part('deliver')).toContainText('Add a file, a link or a note');
  await part('deliver')
    .getByLabel('File')
    .setInputFiles({
      name: 'cat.png',
      mimeType: 'image/png',
      buffer: Buffer.from('made-up picture'),
    });
  await part('deliver')
    .getByRole('button', { name: 'Deliver to the buyer' })
    .click();
  await expect(
    detail.locator('[data-request-group="delivered"]')
  ).toBeVisible();
  await expect(detail.locator('[data-request-file]')).toHaveText('cat.png');
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // The buyer's order page gives the file, and only with their token.
  await buyer.goto(first.href);
  await expect(buyer.locator('[data-order-state="delivered"]')).toBeVisible();
  const download = buyer.waitForEvent('download');
  await buyer.getByRole('link', { name: 'Download cat.png' }).click();
  expect((await download).suggestedFilename()).toBe('cat.png');
  const wrong = await request.get(
    `${SITES}/${handle}/order/work?order=${firstId}&token=not-the-token`
  );
  expect(wrong.status()).toBe(404);

  // An AI agent's token is refused, and an editor can't reach any of it.
  const agent = await request.post(
    `${APP}/api/sites/${id}/requests/${firstId}`,
    {
      headers: { Authorization: 'Bearer made-up-agent-token' },
      multipart: { action: 'deliver', note: 'x' },
    }
  );
  expect(agent.status()).toBe(403);

  // The delivered order, paid in two parts, is refunded in full from
  // Orders: one refund for each payment, never one that names none (#1438).
  await page.goto(`${APP}/sites/${id}/selling/orders?order=${firstId}`);
  const orderSheet = page.locator('[data-sheet="order-sheet"]');
  await expect(orderSheet).toContainText('Test portrait');
  await orderSheet.locator('[data-order-refund-start]').click();
  await expect(orderSheet.locator('[data-order-refund-confirm]')).toContainText(
    'This sends $40 back'
  );
  await orderSheet.locator('[data-order-refund-send]').click();
  await expect(orderSheet.locator('[data-order-refund]')).toContainText(
    'This order is fully refunded.'
  );
  // Nothing is left for the seller, nor of Levuche's fee.
  for (const row of ['Levuche’s fee', 'You get, before Stripe’s fees'])
    await expect(
      orderSheet.locator('dt', { hasText: row }).locator('+ dd')
    ).toHaveText('$0');
  const refundsAsked = (
    (await (
      await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
    ).json()) as {
      kind: string;
      orderId?: string;
      asked?: { paymentId?: string };
    }[]
  ).filter((call) => call.kind === 'sale-refund' && call.orderId === firstId);
  expect(refundsAsked).toHaveLength(2);
  expect(refundsAsked.every((call) => call.asked?.paymentId)).toBe(true);
  expect(new Set(refundsAsked.map((call) => call.asked?.paymentId)).size).toBe(
    2
  );
  // Requests says so too.
  await page.goto(`${APP}/sites/${id}/selling/requests/${firstId}`);
  await expect(detail.locator('[data-request-group="refunded"]')).toBeVisible();

  // Another one is turned down: all of it goes back.
  const second = await order('A very large mural');
  const secondId = second.searchParams.get('order')!;
  await page.goto(`${APP}/sites/${id}/selling/requests/${secondId}`);
  await page.locator('[data-request-decline]').click();
  await expect(part('decline')).toContainText('all of their $20 back');
  await part('decline').getByLabel('Note to the buyer').fill('Fully booked');
  await expectNoA11yViolations(page);
  await part('decline')
    .getByRole('button', { name: 'Yes, refund $20' })
    .click();
  await expect(detail.locator('[data-request-group="refunded"]')).toBeVisible();
  await expect(page.locator('[data-request-work]')).toHaveCount(0);
  await buyer.goto(second.href);
  await expect(buyer.locator('main')).toContainText(
    'couldn’t take this request'
  );
  await expect(buyer.locator('main')).toContainText('Fully booked');
  await expectNoA11yViolations(buyer);

  const editor = newCreator();
  await setRole(request, id, editor, 'editor');
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/selling/requests/${firstId}`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
  await expect(page.locator('main')).not.toContainText('A cat, asleep');
  await buyer.context().close();
});
