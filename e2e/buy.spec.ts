import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { livePage, MOCK, newCreator, signInAs, SITES } from './live-page';
import { pageMenu, pagePlace } from './shell';

// Buying from a creator page (#190), in Chromium, Firefox and WebKit (the
// buy-* projects in playwright.config.ts): a section on sale on the live
// page, its /buy page read fresh from the stand-in Buildbase, the press
// that starts a guest checkout at the confirmed price, the stand-in's
// checkout page (standing in for Stripe's), and the way back. Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/**
 * Puts a Featured product on sale on the live page, as a Put on sale press
 * and a publish leave it: version 2 is version 1 with the section, pinned
 * to the press, and the page is in the pilot with selling on. Made in the
 * database, since publishing a page that sells needs Seller terms and
 * payments that no test agrees to.
 */
async function onSale(
  request: APIRequestContext,
  id: string,
  pwyw?: { minimum: number; suggested: number; maximum: number },
  type: 'featured-pack' | 'pack-row' = 'featured-pack'
) {
  // The app's address has the workspace id; the database's rows the site's.
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const seller = await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'ready' },
  });
  expect(seller.ok()).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: {
      workspaceId: id,
      title: 'Test wallpapers',
      summary: 'Twelve made-up wallpapers.',
      amount: 1200,
      pwyw,
    },
  });
  const { item } = (await made.json()) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  const variantId = item.variants[0].id;
  const priceId = item.variants[0].prices[0].id;
  const blockId = `buy-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const block = JSON.stringify({
    id: blockId,
    type,
    props: {
      title: 'Test wallpapers',
      sell: { itemId: item._id, variantId, priceId },
    },
  });
  // How buyers reach the seller, as Settings > Selling saves it, and the
  // Terms and Refund policy a page that sells needs (app#815).
  const contact = JSON.stringify({
    contact: {
      email: 'seller@example.com',
      address: '1 Test Street, Testville',
    },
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
             json('${contact}'))
         ),
         'e2e'
       FROM versions WHERE site_id = ${site} AND number = 1;
     INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode, minimum, suggested, maximum)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${item._id}',
       '${variantId}', '${priceId}', ${pwyw?.minimum ?? 1200}, 'usd',
       'download', '${'a'.repeat(64)}', 'e2e-1', 'e2e',
       '${pwyw ? 'pwyw' : 'fixed'}', ${pwyw?.minimum ?? 'NULL'},
       ${pwyw?.suggested ?? 'NULL'}, ${pwyw?.maximum ?? 'NULL'});
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return { itemId: item._id, blockId };
}

const press = async (page: Page) => {
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Your email').fill('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
};

/** How many buyers' yeses to the seller's emails the page keeps (#279). */
function newsKept(workspaceId: string) {
  const [{ n }] = d1<{ n: number }>(
    `SELECT count(*) AS n FROM buyer_consents WHERE kind = 'seller-news'
       AND site_id = (SELECT id FROM sites WHERE workspace_id = '${workspaceId}')`
  );
  return n;
}

test('a buyer who asked for it is reminded once of a checkout left unpaid', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Reminds buyers');
  const { itemId, blockId } = await onSale(request, id);
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  // The job reads the page's address as it is now, not as published.
  d1(
    `UPDATE sites SET legal = json_set(coalesce(legal, '{}'), '$.contact',
       json('{"email":"seller@example.com","address":"1 Test Street"}'))
       WHERE id = ${site}`
  );
  const buyUrl = `${SITES}/${handle}/buy/${blockId}`;
  await page.context().clearCookies();
  await page.goto(buyUrl);
  const remind = page.getByRole('checkbox', {
    name: 'If I don’t finish paying, email me one reminder about this from Test seller.',
  });
  await expect(remind).not.toBeChecked();
  await expectNoA11yViolations(page);
  const asked = () =>
    d1<{ n: number }>(
      `SELECT count(*) AS n FROM buyer_consents
         WHERE kind = 'checkout-reminder' AND site_id = ${site}`
    )[0].n;

  // Left without paying, and without the tick: nothing to remind of.
  await press(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`${buyUrl}?back=1`);
  expect(asked()).toBe(0);
  const [{ order }] = d1<{ order: string }>(
    `SELECT order_id AS "order" FROM order_origins WHERE site_id = ${site}`
  );
  // Ticked, it's kept, and the box is as they left it on the way back: the
  // same form pressed again is the same order.
  await remind.check();
  await press(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(remind).toBeChecked();
  expect(asked()).toBe(1);

  // As if the first one had been ticked, over a day ago.
  d1(
    `INSERT INTO buyer_consents (id, order_id, site_id, block_id, item_id,
       kind, wording_version, consented_at)
       SELECT '${randomUUID()}', '${order}', id, '${blockId}', '${itemId}',
       'checkout-reminder', '1',
       strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-25 hours')
       FROM sites WHERE workspace_id = '${id}'`
  );
  type Mail = { subject: string; text: string };
  const reminders = async () =>
    ((await (await request.get(`${MOCK}/e2e/emails`)).json()) as Mail[]).filter(
      (one) => one.text?.includes(`/${handle}/buy/${blockId}`)
    );
  const job = async () => {
    const ran = await request.get(
      `${SITES}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent('*/5 * * * *')}`
    );
    expect(ran.ok()).toBe(true);
  };
  await expect(async () => {
    await job();
    expect(await reminders()).toHaveLength(1);
  }).toPass();
  await job();
  const [mail, ...more] = await reminders();
  expect(more).toHaveLength(0);
  expect(mail.subject).toBe('You didn’t finish buying Test wallpapers');
});

test('a visitor buys from a section on sale, at its confirmed price', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Shop in every browser');
  const { itemId, blockId } = await onSale(request, id);
  const pageUrl = `${SITES}/${handle}`;
  const buyUrl = `${pageUrl}/buy/${blockId}`;

  // A visitor with no account sees the section on sale, and its button
  // opens the buy page.
  await page.context().clearCookies();
  await page.goto(pageUrl);
  const buy = page.locator(`a[href$="/buy/${blockId}"]`).first();
  await expect(buy).toBeVisible();
  await buy.click();
  await expect(page).toHaveURL(buyUrl);
  await expect(page).toHaveTitle(/^Test wallpapers \| /);
  const main = page.locator('main');
  await expect(main).toContainText('$12');
  await expect(main).toContainText('Test seller');
  // The seller's contact, above the small print: a plain mailto: link.
  const contact = main.locator('[data-seller-contact="checkout"]');
  await expect(contact).toContainText(
    'Questions? Write to Test seller at seller@example.com.'
  );
  await expect(contact).toContainText(
    'Test seller’s address: 1 Test Street, Testville'
  );
  await expect(
    contact.getByRole('link', { name: 'seller@example.com' })
  ).toHaveAttribute('href', 'mailto:seller@example.com');
  await expectNoA11yViolations(page);

  // The seller's emails (#279): asked with a box that's never ticked for
  // the buyer, by a label they can press.
  const news = page.getByRole('checkbox', {
    name: 'Email me news from Test seller. I can stop it any time.',
  });
  await expect(news).not.toBeChecked();

  // Pressed, it goes on to the checkout page at the confirmed price, and
  // cancelling there comes back to the buy page as it was left (#1485).
  await press(page);
  await expect(
    page.getByRole('heading', { name: 'Pay 12.00 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`${buyUrl}?back=1`);

  // Left empty it's a no; ticked, the yes is kept by order, once.
  expect(newsKept(id)).toBe(0);
  await expect(news).not.toBeChecked();
  await news.check();

  // Paying goes on to the page's order page (#191), read by the token
  // Buildbase adds: what was bought, from whom, and its download.
  await press(page);
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(
    new RegExp(`^${pageUrl}/order\\?order=[a-f0-9]{24}&token=\\w+$`)
  );
  await expect(main).toContainText('Thanks, it’s yours');
  await expect(main).toContainText('Test seller');
  // What was bought, in the product's own line (#1038).
  await expect(main.locator('[data-order-about]')).toHaveText(
    'Twelve made-up wallpapers.'
  );
  // A way to write to the seller, with the order number as the subject.
  const writeTo = main.getByRole('link', { name: 'Write to Test seller' });
  await expect(writeTo).toHaveAttribute(
    'href',
    /^mailto:seller@example\.com\?subject=Order%20[A-Z0-9]{8}$/
  );
  await expect(main.locator('[data-seller-contact="order"]')).toContainText(
    'Email: seller@example.com'
  );
  await expect(main).toContainText('$12');
  const download = page.getByRole('link', {
    name: 'Download test-wallpapers.zip',
  });
  await expect(download).toBeVisible();
  await expectNoA11yViolations(page);
  // The download goes on to Buildbase's five-minute link.
  const href = await download.getAttribute('href');
  const file = await request.get(new URL(href!, page.url()).href, {
    maxRedirects: 0,
  });
  expect(file.status()).toBe(303);
  expect(file.headers()['location']).toMatch(
    /^http:\/\/localhost:3101\/api\/v1\/downloads\//
  );
  // The invoice (#357): a link under the order, given as a PDF to save.
  const invoice = page.getByRole('link', { name: 'Download the invoice' });
  await expect(invoice).toBeVisible();
  const bill = await request.get(
    new URL((await invoice.getAttribute('href'))!, page.url()).href
  );
  expect(bill.status()).toBe(200);
  expect(bill.headers()['content-type']).toBe('application/pdf');
  expect(bill.headers()['content-disposition']).toBe(
    'attachment; filename="invoice.pdf"'
  );
  expect((await bill.body()).subarray(0, 5).toString()).toBe('%PDF-');
  expect(newsKept(id)).toBe(1);
  // A while later the link shows only part of the email, and the invoice
  // goes to that address instead of a download.
  const orderUrl = page.url();
  const shown = await request.post(`${MOCK}/e2e/order-link`, {
    data: {
      orderId: new URL(orderUrl).searchParams.get('order'),
      masked: true,
    },
  });
  expect(shown.status()).toBe(200);
  await page.goto(orderUrl);
  await expect(invoice).toHaveCount(0);
  await expect(main).toContainText('•••@');
  const byEmail = page.getByRole('button', { name: 'Email me the invoice' });
  await expectNoA11yViolations(page);
  await byEmail.click();
  await expect(page).toHaveURL(`${orderUrl}&done=invoice`);
  await expect(main.locator('[data-order-file-note]')).toHaveText(
    /^We sent the invoice to .•••@.+\.$/
  );
  // Pressed again at once: it says it went already.
  await byEmail.click();
  await expect(main.locator('[data-order-file-note]')).toContainText(
    'We’ve sent the invoice already'
  );
  // The same page, with a wrong token, finds no order.
  const wrong = new URL(orderUrl);
  wrong.searchParams.set('token', 'not-the-token');
  await page.goto(wrong.href);
  await expect(
    page.getByRole('heading', { name: 'We can’t find that order' })
  ).toBeVisible();

  // Selling > Orders lists the sale with who bought it (#438, #1065): the
  // paid order only, since the cancelled checkout was never paid. The old
  // Sales tab's address opens it. On a small phone, the seven tabs still
  // fit.
  await page.setViewportSize({ width: 360, height: 740 });
  await signInAs(page, creator);
  await page.goto(`/sites/${id}/sales`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/orders$`));
  // On a phone Store is under More (app#839).
  await expect(await pagePlace(page, 'Store')).toBeInViewport({
    ratio: 1,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  const sales = page.locator('[data-sale]');
  await expect(sales).toHaveCount(1);
  await expect(sales).toContainText('Test wallpapers');
  await expect(sales).toContainText('$12');
  await expect(sales).toContainText('Test Buyer');
  await expect(sales).toContainText('Paid');
  await expect(
    sales.getByRole('link', { name: 'buyer@example.com' })
  ).toHaveAttribute('href', 'mailto:buyer@example.com');
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // Orders are the app's table (#1065): found by any field (an email, the
  // order number, a day), filtered by where they stand, sorted by any
  // column, and downloaded as the search shows them.
  const ordersPath = `/sites/${id}/selling/orders`;
  const search = page.getByRole('searchbox', { name: 'Search orders' });
  await search.fill('buyer@example');
  await search.press('Enter');
  await expect(page).toHaveURL(/[?&]q=buyer%40example/);
  await expect(sales).toHaveCount(1);
  await search.fill('nobody-bought-this');
  await search.press('Enter');
  await expect(sales).toHaveCount(0);
  await expect(page.locator('[data-table-empty]')).toContainText(
    'No orders like that'
  );
  await page.goto(`${ordersPath}?state=refunded`);
  await expect(sales).toHaveCount(0);
  await expect(page.locator('[data-filter="refunded"]')).toHaveAttribute(
    'aria-current',
    'true'
  );
  await page.goto(ordersPath);
  // Money sorts largest first on the first press.
  await page.locator('[data-sort="amount"]').click();
  await expect(page).toHaveURL(/[?&]sort=-amount/);
  await expect(page.locator('th[aria-sort="descending"]')).toContainText(
    'Buyer paid'
  );
  await expect(sales).toHaveCount(1);
  const csv = await page.request.get(
    new URL(`/api/sites/${id}/orders?q=buyer`, page.url()).href
  );
  expect(csv.status()).toBe(200);
  expect(csv.headers()['content-type']).toContain('text/csv');
  const lines = (await csv.text()).trim().split(/\r?\n/);
  expect(lines).toHaveLength(2);
  expect(lines[1]).toContain('Test wallpapers');
  expect(lines[1]).toContain('buyer@example.com');

  // The order opens in a sheet at its own address (#1036): what was
  // bought, the receipt's address and Refund. Back closes it.
  await sales.locator('[data-order-open]').click();
  await expect(page).toHaveURL(/[?&]order=/);
  const orderSheet = page.locator('[data-sheet="order-sheet"]');
  await expect(orderSheet).toBeVisible();
  await expect(orderSheet).toContainText('Test wallpapers');
  await expect(orderSheet).toContainText('buyer@example.com');
  await expect(orderSheet.locator('[data-order-refund-start]')).toBeVisible();
  // Help from inside the order (#1040) opens over it, and closes alone.
  await orderSheet.locator('[data-guide-link="selling"]').click();
  const orderHelp = page.locator('[data-help-panel]');
  await expect(
    orderHelp.getByRole('heading', { name: 'Orders and refunds', exact: true })
  ).toBeInViewport();
  await orderHelp.getByRole('button', { name: 'Close help' }).click();
  await expect(orderHelp).toBeHidden();
  await expect(orderSheet).toBeVisible();
  await page.goBack();
  await expect(orderSheet).toBeHidden();
  // The whole row opens it too (#1065): a press on a plain cell, here the
  // one with the status. The first cell's button stays the keyboard's way.
  await sales.locator('[data-order-status]').click();
  await expect(page).toHaveURL(/[?&]order=/);
  await expect(orderSheet).toBeVisible();
  await page.goBack();
  await expect(orderSheet).toBeHidden();

  // Only the owner and admins see sales and buyers (seeSales, docs/ROLES.md).
  // An editor and a viewer get no Selling item, no sale and no buyer, even
  // at its addresses, which open Start selling and its "ask the owner"; an
  // admin sees the sale as the owner does.
  for (const role of ['editor', 'viewer', 'admin'] as const) {
    const teammate = newCreator();
    expect(
      (
        await request.post(`${MOCK}/e2e/members`, {
          data: { workspaceId: id, session: teammate, role },
        })
      ).ok()
    ).toBe(true);
    await signInAs(page, teammate);
    await page.goto(`/sites/${id}`);
    // Counted closed under More too, so a phone's hidden tab counts.
    const tab = pageMenu(page).getByRole('link', {
      name: 'Store',
      includeHidden: true,
    });
    if (role === 'admin') {
      await expect(await pagePlace(page, 'Store')).toBeVisible();
      await page.goto(`/sites/${id}/selling/orders`);
      await expect(page.locator('[data-sale]')).toHaveCount(1);
      await expect(page.locator('[data-sale]')).toContainText('Test Buyer');
      continue;
    }
    await expect(tab).toHaveCount(0);
    for (const at of ['sales', 'selling/orders', 'selling/payouts']) {
      await page.goto(`/sites/${id}/${at}`);
      await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
      const shown = page.getByRole('main');
      await expect(shown.locator('[data-ask-owner]')).toBeVisible();
      await expect(page.locator('[data-sale]')).toHaveCount(0);
      await expect(page.locator('[data-selling-menu]')).toHaveCount(0);
      await expect(shown).not.toContainText('Test Buyer');
      await expect(shown).not.toContainText('buyer@example.com');
    }
  }
  await signInAs(page, creator);

  // The price changes in Buildbase: the page sells at neither price until
  // the creator confirms the new one.
  await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, id: itemId, amount: 1500 },
  });
  await page.goto(buyUrl);
  await expect(main).toContainText('Not on sale right now.');
  await expect(main).not.toContainText('$15');
  await expect(page.getByLabel('Your email')).toHaveCount(0);

  // Back at the confirmed price, with a seller who can't sell now: the
  // press says so, and the form isn't drawn.
  await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, id: itemId, amount: 1200 },
  });
  await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'paused' },
  });
  await page.goto(buyUrl);
  await press(page);
  await expect(page).toHaveURL(buyUrl);
  await expect(main).toContainText('Not taking orders right now.');
  await expect(page.getByLabel('Your email')).toHaveCount(0);

  // Every checkout came from the buy page, with no buyer's details kept.
  const calls = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
  ).json()) as { kind: string; status: number }[];
  expect(
    calls.filter((call) => call.kind === 'checkout').map((call) => call.status)
  ).toEqual([200, 200, 409]);
  expect(JSON.stringify(calls)).not.toContain('buyer@example.com');
});

test('a visitor pays what they want, between the least and the most', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Pay what you want');
  // Example amounts only: $5.00 at least, $9.00 suggested, $50.00 at most.
  const { blockId } = await onSale(request, id, {
    minimum: 500,
    suggested: 900,
    maximum: 5000,
  });
  const pageUrl = `${SITES}/${handle}`;
  const buyUrl = `${pageUrl}/buy/${blockId}`;

  // The buy page has the amount box in place of the price, starting at the
  // suggested amount, with the least and the most under it.
  await page.context().clearCookies();
  await page.goto(buyUrl);
  const box = page.getByRole('spinbutton', { name: 'Your price (USD)' });
  await expect(box).toHaveValue('9.00');
  await expect(box).toHaveAccessibleDescription('At least $5 Up to $50');
  await expectNoA11yViolations(page);

  // The browser holds the box to the product's least and most (ui 0.25.0
  // passes them as its min and max), so too little or too much isn't sent.
  const outOfRange = () =>
    box.evaluate((el: HTMLInputElement) => ({
      under: el.validity.rangeUnderflow,
      over: el.validity.rangeOverflow,
    }));
  await box.fill('2');
  await press(page);
  await expect(page).toHaveURL(buyUrl);
  expect(await outOfRange()).toEqual({ under: true, over: false });
  await box.fill('60');
  expect(await outOfRange()).toEqual({ under: false, over: true });

  // The server checks it too: sent anyway, too little or too much is drawn
  // again with what to pay, and no checkout.
  const tryAmount = async (amount: string) => {
    await box.evaluate((el: HTMLInputElement) => {
      if (el.form) el.form.noValidate = true;
    });
    await box.fill(amount);
    await press(page);
  };
  await tryAmount('2');
  await expect(page).toHaveURL(buyUrl);
  await expect(page.locator('main')).toContainText('Pay at least $5.');
  await expect(box).toHaveValue('2');
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await tryAmount('60');
  await expect(page.locator('main')).toContainText('Pay at most $50.');

  // Within the range, it goes on to pay that amount, and the order page
  // shows it.
  await tryAmount('12.50');
  await expect(
    page.getByRole('heading', { name: 'Pay 12.50 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(new RegExp(`^${pageUrl}/order\\?order=`));
  await expect(page.locator('main')).toContainText('$12.50');

  // Only the amount in range reached Buildbase.
  const calls = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
  ).json()) as { kind: string; status: number }[];
  expect(
    calls.filter((call) => call.kind === 'checkout').map((call) => call.status)
  ).toEqual([200]);
});

test('with JavaScript off, a product in a list still sells as a plain form', async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Shop without script');
  const { blockId } = await onSale(request, id, undefined, 'pack-row');
  const pageUrl = `${SITES}/${handle}`;

  // A visitor whose browser runs no script: the page, its buy link, the
  // buy page and the press all work, since creator pages never need it.
  const plain = await browser.newContext({ javaScriptEnabled: false });
  try {
    const visitor = await plain.newPage();
    await visitor.goto(pageUrl);
    const buy = visitor.locator(`a[href$="/buy/${blockId}"]`).first();
    await expect(buy).toBeVisible();
    await buy.click();
    await expect(visitor).toHaveURL(`${pageUrl}/buy/${blockId}`);
    await expect(visitor.locator('main')).toContainText('$12');
    await press(visitor);
    await expect(
      visitor.getByRole('heading', { name: 'Pay 12.00 USD' })
    ).toBeVisible();
  } finally {
    await plain.close();
  }
});

test('a visitor with too many payments open is told so, and buys later', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Shop with holds');
  const { blockId } = await onSale(request, id);
  const open = (on: boolean) =>
    request.post(`${MOCK}/e2e/open-payments`, {
      data: { workspaceId: id, on },
    });
  await open(true);
  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}/buy/${blockId}`);
  await press(page);
  await expect(page.locator('main')).toContainText(
    'Too many payments are open. Finish the one you’ve started, or try again in 30 minutes.'
  );
  await expectNoA11yViolations(page);
  // Once a payment is done or has run out, the form is as they left it.
  await open(false);
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page.getByLabel('Your email')).toHaveValue('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 12.00 USD' })
  ).toBeVisible();
});

test('one form pressed again and again makes one order (#190)', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Shop pressed twice');
  const { blockId } = await onSale(request, id);
  const buyUrl = `${SITES}/${handle}/buy/${blockId}`;
  await page.context().clearCookies();
  await page.goto(buyUrl);
  // The form's own mark goes along with what the buyer types.
  const nonce = await page.locator('form input[name="nonce"]').inputValue();
  const send = (fields: Record<string, string>) =>
    request.post(buyUrl, {
      form: {
        nonce,
        name: 'Test Buyer',
        email: 'buyer@example.com',
        ...fields,
      },
      headers: { Origin: new URL(buyUrl).origin },
      maxRedirects: 0,
    });
  const presses = await Promise.all([send({}), send({}), send({})]);
  expect(presses.map((one) => one.status())).toEqual([303, 303, 303]);
  const pages = new Set(presses.map((one) => one.headers()['location']));
  expect(pages.size).toBe(1);
  // A name put right is a new checkout, with the new name.
  const mended = await send({ name: 'Test Buyer-Smith' });
  expect(mended.status()).toBe(303);
  expect(pages.has(mended.headers()['location'])).toBe(false);
  // A form with no mark, from before it had one, comes back as it was typed.
  await page
    .locator('form input[name="nonce"]')
    .evaluate((one) => one.remove());
  await press(page);
  await expect(page).toHaveURL(buyUrl);
  await expect(page.getByLabel('Your name')).toHaveValue('Test Buyer');
  await expect(page.getByLabel('Your email')).toHaveValue('buyer@example.com');
  // The press leaves the pointer on the button in Firefox, and ui's buttons
  // fade under it: checked at rest, as calls-buy.spec.ts does.
  await page.mouse.move(0, 0);
  await expectNoA11yViolations(page);
  // Left without paying, the form is as they left it, the box for the
  // seller's emails too, and leads to the same page to pay on.
  const news = page.getByRole('checkbox', { name: /^Email me news from / });
  await expect(news).not.toBeChecked();
  await news.check();
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  const pay = page.getByRole('heading', { name: 'Pay 12.00 USD' });
  await expect(pay).toBeVisible();
  const paying = page.url();
  await page.goto(`${buyUrl}?back=1`);
  await expect(news).toHaveCount(1);
  await expect(news).toBeChecked();
  await page.mouse.move(0, 0);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(pay).toBeVisible();
  expect(page.url()).toBe(paying);
  // Once that is paid, the same form buys once more.
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page.locator('main')).toContainText('Thanks, it’s yours');
  await page.goto(`${buyUrl}?back=1`);
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(pay).toBeVisible();
  expect(page.url()).not.toBe(paying);
});
