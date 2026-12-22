import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  setRole,
  signInAs,
  SITES,
} from './live-page';

// Tips and pay what you want (#361): a Tip jar picks a tip product and
// goes on sale with its sale card; on the live page each preset that fits
// the tip's least and most links to /buy with ?amount=, which only fills
// the box in; the press is checked again (an amount under the least starts
// no checkout), carries the fan's optional private message, and the order
// page thanks them. The message shows to the owner beside the paid order,
// never to an editor. Against the stand-in Buildbase server, a local D1
// and the sites Worker. Skipped on a deployed preview. Every amount here
// is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** Made up: the tip's least, suggested and most, in cents. */
const TIP = { minimum: 300, suggested: 500, maximum: 5000 };

/** Runs SQL on the app's local D1, as e2e/buy.spec.ts does. */
function d1(sql: string) {
  return execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  ).toString();
}

/** A ready seller and a tip product (typeKey tip, a message, pay what you want). */
async function tipProduct(request: APIRequestContext, workspaceId: string) {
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
      title: 'Test tips',
      typeKey: 'tip',
      content: 'message',
      pwyw: TIP,
    },
  });
  expect(made.ok()).toBe(true);
  return (await made.json()) as {
    id: string;
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
}

/**
 * The Tip jar on sale on the live page, as a Put on sale press and a
 * publish leave it (version 2, pinned to the press), made in the database
 * as e2e/buy.spec.ts does: publishing a page that sells needs Seller terms
 * and payments that no test agrees to. Its amounts: two that fit and one
 * under the least, which the live page leaves out.
 */
function tipJarOnSale(
  workspaceId: string,
  item: { _id: string; variants: { id: string; prices: { id: string }[] }[] }
) {
  const site = `(SELECT id FROM sites WHERE workspace_id = '${workspaceId}')`;
  const variantId = item.variants[0].id;
  const priceId = item.variants[0].prices[0].id;
  const blockId = `tip-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const block = JSON.stringify({
    id: blockId,
    type: 'tip-jar',
    props: {
      title: 'Support my work',
      amounts: [500, 1000, 200],
      allowOther: true,
      sell: { itemId: item._id, variantId, priceId },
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
       terms_version, user_id, price_mode, minimum, suggested, maximum)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${item._id}',
       '${variantId}', '${priceId}', ${TIP.minimum}, 'usd', 'tip',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', 'pwyw', ${TIP.minimum},
       ${TIP.suggested}, ${TIP.maximum});
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return blockId;
}

/** How many fans' messages the page keeps. */
function messagesKept(workspaceId: string) {
  const answer = JSON.parse(
    d1(
      `SELECT count(*) AS n FROM tip_messages WHERE site_id =
         (SELECT id FROM sites WHERE workspace_id = '${workspaceId}')`
    )
  ) as { results: { n: number }[] }[];
  return answer[0].results[0].n;
}

/** The checkouts the stand-in was asked to start for the page. */
async function checkouts(request: APIRequestContext, workspaceId: string) {
  const calls = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${workspaceId}`)
  ).json()) as { kind: string; status: number }[];
  return calls.filter((one) => one.kind === 'checkout');
}

test('a Tip jar is added, picks a tip and goes on sale from its card', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Tips in the editor');
  await tipProduct(request, id);

  // Add a section lists the Tip jar beside the other selling sections.
  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  const jar = sheet.locator('[data-section="tip-jar"]');
  await expect(jar).toContainText('Tip jar');
  await jar.click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  // Its product is a tip, with the buyer's price; the card names tips.
  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Tip jar',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const settings = page.locator(
    `#${await panel.getAttribute('aria-controls')}`
  );
  const tip = await settings
    .getByLabel('Product', { exact: true })
    .locator('option', { hasText: 'Test tips' })
    .getAttribute('value');
  expect(tip).toBeTruthy();
  await settings.getByLabel('Product', { exact: true }).selectOption(tip!);
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  // Its amounts are typed as fans read them, in the product's currency,
  // and saved in cents (#1280). A new jar saved none (ui draws its
  // defaults), so one is added here: 7 is 700 cents, inside the price.
  await expect(settings).toContainText('like 3 or 2.50, in USD');
  await settings.getByRole('button', { name: 'Add amount' }).click();
  const amountBox = settings.locator('[data-money-amount]').first();
  await amountBox.fill('7');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await expect(amountBox).toHaveValue('7');
  const card = settings.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card).toContainText('Seller terms: tips');
  await expect(card).toContainText('When a buyer pays the least, $3');
  await expect(card).toContainText('When a buyer pays the suggested $5');
  await expectNoA11yViolations(page);

  // An amount under the least holds the card back (the tip-amounts
  // gate, unit-tested in gates.test.ts); the default amounts fit.
  await settings.locator('[data-sale-card-confirm]').check();
  await settings.getByRole('button', { name: 'Put on sale' }).click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');
});

test('a fan tips from a preset, with a message only the owner sees', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Tips on the page');
  const { item } = await tipProduct(request, id);
  const blockId = tipJarOnSale(id, item);
  const pageUrl = `${SITES}/${handle}`;
  const buyUrl = `${pageUrl}/buy/${blockId}`;

  // A visitor sees the presets that fit, each a link that fills the box.
  await page.context().clearCookies();
  await page.goto(pageUrl);
  const five = page.locator(`a[href$="/buy/${blockId}?amount=500"]`);
  await expect(five).toBeVisible();
  await expect(
    page.locator(`a[href$="/buy/${blockId}?amount=1000"]`)
  ).toBeVisible();
  await expect(page.locator(`a[href$="?amount=200"]`)).toHaveCount(0);
  await expect(page.locator(`a[href$="/buy/${blockId}"]`)).toBeVisible();
  await expectNoA11yViolations(page);
  await five.click();
  await expect(page).toHaveURL(`${buyUrl}?amount=500`);
  const main = page.locator('main');
  const amount = page.getByLabel('Your tip (USD)');
  await expect(amount).toHaveValue('5.00');
  await expect(main).toContainText('A message for Test seller');
  // A tip's legal line says tipping, not buying (#1280).
  await expect(main).toContainText('By tipping, you agree to');
  await expect(main).not.toContainText('By buying');
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  // ?amount= only fills the box: one under the least is ignored, and the
  // box keeps the suggested amount, as with no ?amount at all.
  await page.goto(`${buyUrl}?amount=200`);
  await expect(amount).toHaveValue('5.00');

  // Under the least: the browser holds the press back (the box's min)...
  await amount.fill('2.00');
  await page.getByLabel('Your name').fill('Test Fan');
  await page.getByLabel('Your email').fill('fan@example.com');
  await page.getByLabel('Message (optional)').fill('Keep going');
  const pressContinue = () =>
    page.getByRole('button', { name: 'Continue to payment' }).click();
  await pressContinue();
  await expect(page).toHaveURL(`${buyUrl}?amount=200`);
  // ...and sent anyway, the server answers with the form again and starts
  // no checkout, as e2e/buy.spec.ts checks for a download.
  await amount.evaluate((el: HTMLInputElement) => {
    if (el.form) el.form.noValidate = true;
  });
  await pressContinue();
  await expect(page).toHaveURL(buyUrl);
  await expect(main).toContainText('Pay at least $3.');
  await expect(page.getByLabel('Message (optional)')).toHaveValue('Keep going');
  expect(await checkouts(request, id)).toEqual([]);
  expect(messagesKept(id)).toBe(0);

  // A message past 300 characters is refused the same way.
  const long = await request.post(buyUrl, {
    headers: { Origin: SITES },
    form: {
      amount: '5.00',
      name: 'Test Fan',
      email: 'fan@example.com',
      'q.message': 'x'.repeat(301),
    },
    maxRedirects: 0,
  });
  expect(long.status()).toBe(422);
  expect(await long.text()).toContain('Keep your message to 300 characters.');
  expect(await checkouts(request, id)).toEqual([]);

  // A tip that fits goes on to pay, and the order page thanks the fan.
  await amount.fill('5.00');
  await page.getByLabel('Message (optional)').fill('Thanks for the songs');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pay 5.00 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(
    new RegExp(`^${pageUrl}/order\\?order=[a-f0-9]{24}&token=\\w+$`)
  );
  await expect(main).toContainText('Thanks for your support');
  await expect(main).toContainText('$5');
  await expect(main).toContainText('From Test seller');
  await expect(main).toContainText('Made-up thanks.');
  await expect(main).toContainText('fan@example.com');
  // The fan's message is never on the order page or the live page.
  await expect(main).not.toContainText('Thanks for the songs');
  await expectNoA11yViolations(page);
  expect(messagesKept(id)).toBe(1);
  await page.goto(pageUrl);
  await expect(page.locator('main')).not.toContainText('Thanks for the songs');

  // The owner reads it beside the paid order.
  await signInAs(page, creator);
  await page.goto(`${APP}/sites/${id}/selling/orders`);
  await page.locator('[data-order-open]').first().click();
  const message = page.locator('[data-order-message]');
  await expect(message).toContainText('Thanks for the songs');
  await expectNoA11yViolations(page);

  // An editor sees no orders and no message.
  const editor = newCreator();
  await setRole(request, id, editor, 'editor');
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/selling/orders`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
  await expect(page.locator('main')).not.toContainText('Thanks for the songs');
  await expect(page.locator('[data-order-message]')).toHaveCount(0);

  // With no script: the presets are plain links, and the box is filled in.
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const noScript = await plain.newPage();
  await noScript.goto(pageUrl);
  await noScript.locator(`a[href$="/buy/${blockId}?amount=1000"]`).click();
  await expect(noScript.getByLabel('Your tip (USD)')).toHaveValue('10.00');
  await expect(noScript.getByLabel('Message (optional)')).toBeVisible();
  await plain.close();
});
