import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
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

// Discount codes (#263) from start to finish: a creator makes one in
// Selling > Discount codes, a buyer applies it on the buy page and pays the
// new price, and the order says so to both. Against the stand-in Buildbase
// (e2e/stand-in-coupons.mjs), on a desktop and a phone. Skipped on a
// deployed preview. Every name, code and amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** The stand-in's user behind a session (mock-buildbase.mjs). */
const userIdOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

/** e2e-1's text hash in e2e.env, as seller-terms.spec.ts has it. */
const E2E_1_TEXT =
  'bd4cd930be4831ecf7249cb6475f53639e06f0ce947d72b0405d84f90e35ae4f';

async function post(request: APIRequestContext, path: string, data: object) {
  const answer = await request.post(`${MOCK}${path}`, { data });
  expect(answer.ok(), path).toBe(true);
  return answer.json();
}

/**
 * A page that can sell, with a $12 download on sale on the live page: as a
 * Put on sale press and a publish leave it, made in the database, since no
 * test agrees to the Seller terms (buy.spec.ts).
 */
async function selling(page: Page, request: APIRequestContext, name: string) {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, name);
  await post(request, '/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = await post(request, '/e2e/item', {
    workspaceId: id,
    title: 'Test wallpapers',
    amount: 1200,
  });
  const { item: second } = await post(request, '/e2e/item', {
    workspaceId: id,
    title: 'Test brushes',
    amount: 900,
  });
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const variantId = item.variants[0].id;
  const priceId = item.variants[0].prices[0].id;
  const blockId = `buy-${randomUUID().slice(0, 8)}`;
  const confirmation = randomUUID();
  const block = JSON.stringify({
    id: blockId,
    type: 'featured-pack',
    props: {
      title: 'Test wallpapers',
      sell: { itemId: item._id, variantId, priceId },
    },
  });
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com', address: '1 Test Street' },
    terms: 'https://seller.example/terms',
    refund: 'https://seller.example/refund',
  });
  d1(
    `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version,
       text_hash, via)
       SELECT '${randomUUID()}', id, '${userIdOf(creator)}', 'seller-terms',
         'seller-terms', 'e2e-1', '${E2E_1_TEXT}', 'dashboard'
       FROM sites WHERE workspace_id = '${id}';
     INSERT INTO versions (site_id, number, snapshot, published_by)
       SELECT site_id, 2,
         json_set(
           json_insert(snapshot, '$.pages[0].blocks[#]', json('${block}')),
           '$.legal', json('${legal}')
         ), 'e2e'
       FROM versions WHERE site_id = ${site} AND number = 1;
     INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode)
       VALUES ('${confirmation}', ${site}, '${blockId}', '${item._id}',
       '${variantId}', '${priceId}', 1200, 'usd', 'download',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', 'fixed');
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return {
    id,
    creator,
    second,
    screen: `${APP}/sites/${id}/selling/codes`,
    orders: `${APP}/sites/${id}/selling/orders`,
    buy: `${SITES}/${handle}/buy/${blockId}`,
  };
}

test('a creator makes a code, a buyer pays less with it, and the order says so (#263)', async ({
  page,
  request,
}, info) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(20_000);
  const { creator, screen, orders, buy } = await selling(
    page,
    request,
    'Codes for sale'
  );
  // Kept with the help guides' pictures (ci.yml), to look at each screen at
  // the sizes a review wants, in light and dark. Once, on the desktop run.
  const shot = async (name: string) => {
    if (info.project.name !== 'desktop') return;
    const was = page.viewportSize();
    for (const [width, colorScheme] of [
      [320, 'light'],
      [390, 'light'],
      [390, 'dark'],
      [1024, 'light'],
      [1440, 'light'],
      [1440, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      // Nothing runs off the side of the screen.
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${name} at ${width} px`
        )
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: join(
          'test-results/help-pictures/codes',
          `${name}-${width}-${colorScheme}.png`
        ),
        fullPage: true,
      });
    }
    await page.emulateMedia({ colorScheme: null });
    if (was) await page.setViewportSize(was);
  };

  // Nothing yet: a buyer isn't asked for a code nobody has.
  await page.goto(buy);
  await expect(
    page.getByRole('button', { name: 'Continue to payment' })
  ).toBeVisible();
  await expect(page.locator('[data-buy-code]')).toHaveCount(0);

  await page.goto(screen);
  await expect(page.locator('[data-discount-codes-first]')).toBeVisible();
  await expect(
    page.locator('[data-sub-menu-item="codes"]:visible')
  ).toBeInViewport({ ratio: 1 });
  await expectNoA11yViolations(page, '[data-selling-screen]');
  await shot('first');

  // What can't be saved is said at its field, before anything is sent.
  await page.getByRole('button', { name: 'New code' }).click();
  const form = page.getByRole('dialog', { name: 'New discount code' });
  await form.getByRole('button', { name: 'Make code' }).click();
  await expect(form).toContainText('Use 3 to 20 letters and numbers.');
  await expect(form.getByLabel('Code', { exact: true })).toBeFocused();
  await form.getByLabel('Code', { exact: true }).fill('summer');
  await expect(form.getByLabel('Code', { exact: true })).toHaveValue('SUMMER');
  await form.getByLabel('Percent off').fill('100');
  await expect(form).toContainText('Choose a whole number from 1% to 99%.');
  await form.getByLabel('Percent off').fill('25');
  await form.getByText('Only the products I pick').click();
  await form.getByText('Test wallpapers').click();
  await form.getByLabel('How many times it can be used').fill('50');
  // A date its field can't take is never dropped in silence, nor a time
  // with no day.
  const ends = form.getByRole('group', { name: /^Ends/ });
  const time = ends.getByRole('combobox', { name: 'Time' });
  await ends.getByLabel('Day').fill('31 Jan 2020');
  await ends.getByLabel('Day').press('Tab');
  await expect(ends).toContainText('or later');
  await form.getByRole('button', { name: 'Make code' }).click();
  await expect(ends.getByLabel('Day')).toBeFocused();
  await ends.getByLabel('Day').fill('');
  await time.fill('18:00');
  await expect(ends).not.toContainText('or later');
  await form.getByRole('button', { name: 'Make code' }).click();
  await expect(ends).toContainText('Choose a day too, or clear the time.');
  await time.fill('');
  await expectNoA11yViolations(page, '#discount-code');
  await shot('form');
  await form.getByRole('button', { name: 'Make code' }).click();
  await expect(form).toBeHidden();
  // It closes without saying that the code it just made is taken.
  await expect(page.locator('#discount-code')).not.toContainText(
    'You already have this code'
  );
  const card = page.locator('[data-discount-code="SUMMER"]');
  await expect(card).toContainText(
    '25% off Test wallpapers, used 0 of 50 times, one use for each buyer'
  );
  await expect(card).toContainText('Active');
  await expectNoA11yViolations(page, '[data-selling-screen]');
  await shot('list');

  // The buy page asks once the screen has told it.
  await page.context().clearCookies();
  const box = page.locator('[data-buy-code]');
  await expect(async () => {
    await page.goto(buy);
    await expect(box).toBeVisible({ timeout: 1000 });
  }).toPass();
  await box.getByText('Have a discount code?').click();
  await box.getByLabel('Discount code').fill('winter');
  await box.getByRole('button', { name: 'Apply' }).click();
  await expect(box.getByRole('alert')).toHaveText(
    'That code doesn’t work here. Check it, or go on without it.'
  );
  await expectNoA11yViolations(page);
  await page.getByLabel('Your name').fill('Test Buyer');
  await box.getByLabel('Discount code').fill('summer');
  await box.getByRole('button', { name: 'Apply' }).click();
  await expect(box.getByRole('status')).toHaveText(
    'SUMMER takes $3 off. You pay $9 instead of $12.'
  );
  await expect(page.locator('[data-price]')).toHaveText('$9 with SUMMER');
  // What was typed stays, and Enter goes on to pay, never to Apply.
  await expect(page.getByLabel('Your name')).toHaveValue('Test Buyer');
  await expectNoA11yViolations(page);
  await shot('buy');
  await page.getByLabel('Your email').fill('buyer@example.com');
  await page.getByLabel('Your email').press('Enter');
  await expect(page.locator('body')).toContainText('9.00');
  await page.getByRole('button', { name: /^Pay/ }).click();
  await expect(page.locator('[data-order-discount]')).toHaveText(
    'SUMMER took $3 off.'
  );
  await expectNoA11yViolations(page);

  // The creator sees it on the order, and the code counted.
  await signInAs(page, creator);
  await page.goto(orders);
  await page.getByRole('button', { name: /^Open the order for/ }).click();
  await expect(page.locator('[data-order-discount="SUMMER"]')).toBeVisible();
  // The price, what the code took off and what was paid add up.
  await expect(page.locator('[data-order-sheet]')).toContainText(
    /Test wallpapers\s*\$12[\s\S]*SUMMER\s*−\$3\s*Buyer paid\s*\$9/
  );
  await page.goto(screen);
  await expect(card).toContainText('used 1 of 50 times');

  // Turned off, it stops working at once, link or not.
  await card.getByRole('button', { name: 'More for SUMMER' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Copy link to Test wallpapers' })
  ).toBeVisible();
  await page.getByRole('menuitem', { name: 'Turn off' }).click();
  await expect(card).toContainText('Off');
  await page.goto(`${buy}?code=SUMMER`);
  await expect(box.getByRole('alert')).toContainText(
    'That code doesn’t work here.'
  );

  // Deleted, there's nothing left to ask a buyer for.
  await page.goto(screen);
  await card.getByRole('button', { name: 'More for SUMMER' }).click();
  await page.getByRole('menuitem', { name: 'Delete code' }).click();
  await page.getByRole('button', { name: 'Delete code' }).click();
  await expect(page.locator('[data-discount-codes-first]')).toBeVisible();
});

test('a code’s menu names each link once, and none before its name is known (#263)', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id, second, screen } = await selling(page, request, 'Codes menu');
  // The second product is on sale on the live page too.
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const confirmation = randomUUID();
  const variant = second.variants[0];
  d1(
    `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id, price_mode)
       VALUES ('${confirmation}', ${site}, 'buy-second', '${second._id}',
       '${variant.id}', '${variant.prices[0].id}', 900, 'usd', 'download',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', 'fixed');
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');`
  );
  await page.goto(screen);
  await page.getByRole('button', { name: 'New code' }).click();
  const form = page.getByRole('dialog', { name: 'New discount code' });
  await form.getByLabel('Code', { exact: true }).fill('MENU');
  await form.getByLabel('Percent off').fill('10');
  await form.getByRole('button', { name: 'Make code' }).click();
  const more = page.getByRole('button', { name: 'More for MENU' });
  await expect(more).toBeVisible();

  // The products' names come after the codes.
  let answer = () => {};
  const asked = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**/workspaces/${id}/items**`, async (route) => {
    await asked;
    await route.continue();
  });
  await page.reload();
  await more.click();
  const menu = page.getByRole('menu', { name: 'More for MENU' });
  const items = menu.getByRole('menuitem');
  await expect(items).toHaveText([
    'Copy code',
    'Change',
    'Turn off',
    'Delete code',
  ]);
  answer();
  await expect(menu).toContainText('Copy link to Test brushes');
  expect((await items.allTextContents()).sort()).toEqual([
    'Change',
    'Copy code',
    'Copy link to Test brushes',
    'Copy link to Test wallpapers',
    'Delete code',
    'Turn off',
  ]);
});

test('only the owner and admins see the page’s codes (#263)', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id, screen } = await selling(page, request, 'Codes by role');
  for (const role of ['admin', 'editor', 'viewer'] as const) {
    const member = newCreator();
    await setRole(request, id, member, role);
    await signInAs(page, member);
    await page.goto(screen);
    if (role === 'admin') {
      await expect(page.locator('[data-discount-codes-first]')).toBeVisible();
      continue;
    }
    await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
    await expect(page.locator('[data-sub-menu-item="codes"]')).toHaveCount(0);
  }
});
