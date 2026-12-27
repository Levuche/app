import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { expectCleanLayout } from './layout';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  newHandle,
  setRole,
  signInAs,
  SITES,
} from './live-page';

// Who sells (#1554), against the stand-in Buildbase and a local D1. While
// Buildbase asks sellers who they are by law (`selling.needsSellerDetails`,
// turned on per workspace with POST /e2e/seller-details, off by default as
// it is today), Start selling asks the legal name, person or business and
// address before payments; a seller who already sells is asked once; Seller
// details changes them and passes them to Buildbase; the buyer's order page
// names who sold it as they were the day it was paid, and an earlier order
// by its shown name alone. Every name and address is MADE UP. Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const siteOf = (handle: string) =>
  `(SELECT s.id FROM sites s JOIN handles h ON h.site_id = s.id
    WHERE h.handle = '${handle}')`;

const step = (page: Page, name: string) =>
  page.locator(`[data-step="${name}"]`);

/** A new bought page in the selling pilot, with Buildbase asking who sells. */
async function askingPage(page: Page, request: APIRequestContext) {
  const session = newCreator();
  await signInAs(page, session);
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Who sells');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  d1(`UPDATE sites SET selling_allowed = 1 WHERE id = ${siteOf(handle)}`);
  await asking(request, id, { on: true });
  return { id, handle, session };
}

/** Buildbase asking who sells for `workspaceId`, or down, or given. */
async function asking(
  request: APIRequestContext,
  workspaceId: string,
  given: { on?: boolean; down?: boolean; details?: Record<string, unknown> }
) {
  const answer = await request.post(`${MOCK}/e2e/seller-details`, {
    data: { workspaceId, ...given },
  });
  expect(answer.ok()).toBe(true);
}

/** Who sells as the stand-in Buildbase keeps it, and how many saves. */
async function kept(request: APIRequestContext, workspaceId: string) {
  const answer = await request.get(
    `${MOCK}/e2e/seller-details?workspaceId=${workspaceId}`
  );
  return (await answer.json()) as {
    asked: boolean;
    details: {
      legalName: string;
      business: boolean | null;
      address: string | null;
    } | null;
    saves: number;
  };
}

/** The owner agrees to the Seller terms on Start selling. */
async function agree(page: Page, id: string) {
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  const terms = step(page, 'sellerTerms');
  await terms
    .getByRole('checkbox', { name: /I’m 18 or over and agree to the/ })
    .check();
  await terms.getByRole('button', { name: 'Agree and continue' }).click();
  await expect(page).toHaveURL(/\?done=agreed#sellerTerms$/);
}

const sellerReady = async (request: APIRequestContext, workspaceId: string) =>
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId, state: 'ready' },
      })
    ).ok()
  ).toBe(true);

test('Start selling asks who sells before payments, once, and passes it on', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const { id } = await askingPage(page, request);
  await agree(page, id);

  // Next is who sells, before payments, and it says so.
  await expect(page.locator('[data-agree-outcome="agreed"]')).toHaveText(
    'Seller terms agreed. Next, say who sells.'
  );
  await expect(page.locator('[data-step]')).toHaveCount(6);
  expect(
    await page
      .locator('[data-step]')
      .evaluateAll((all) => all.map((one) => one.getAttribute('data-step')))
  ).toEqual([
    'buyPage',
    'sellerTerms',
    'contact',
    'payments',
    'policies',
    'firstProduct',
  ]);
  const who = step(page, 'contact');
  await expect(who).toHaveAttribute('data-step-state', 'current');
  await expect(who.getByRole('heading', { level: 2 })).toHaveText(
    'Say who sells'
  );
  // Who will read it is said before anything is typed.
  await expect(who.locator('[data-seller-details-who-reads]')).toContainText(
    'Buyers see your legal name and address on their receipt and order page'
  );
  await expect(page.locator('[data-seller-home]')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-start-selling]');
  await expectCleanLayout(page, testInfo, 'who-sells-step');

  // Bad input: a name shorter than Buildbase takes is marked, nothing saved.
  await who.getByLabel('Legal or business name', { exact: true }).fill('A');
  await who.getByLabel('Email buyers write to').fill('hello@example.com');
  await who.getByRole('button', { name: 'Save contact details' }).click();
  await expect(who).toContainText('Use at least 2 characters.');
  await expect(who).toHaveAttribute('data-step-state', 'current');
  // What was typed is still there to correct, not emptied by the refusal.
  await expect(who.getByLabel('Email buyers write to')).toHaveValue(
    'hello@example.com'
  );

  // Given: the step is done and payments is next, with Buildbase's own
  // form there. No seller yet, so nothing went to Buildbase: it goes with
  // the start.
  await who
    .getByLabel('Legal or business name', { exact: true })
    .fill('Made Up Studio');
  await who.getByRole('radio', { name: 'A business' }).check();
  await who
    .getByLabel('Address buyers see (optional)')
    .fill('1 Made Up Road\nTown');
  await who.getByRole('button', { name: 'Save contact details' }).click();
  await expect(who).toHaveAttribute('data-step-state', 'done');
  await expect(who).toContainText('Who sells added');
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'current'
  );
  await expect(page.locator('[data-seller-home]')).toBeAttached();
  expect((await kept(request, id)).saves).toBe(0);

  // Stripe done: Seller details shows what was given, and saving passes it
  // to Buildbase; saving it again is the same.
  await sellerReady(request, id);
  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('[data-seller-contact]');
  await expect(
    form.getByLabel('Legal or business name', { exact: true })
  ).toHaveValue('Made Up Studio');
  await expect(form.getByRole('radio', { name: 'A business' })).toBeChecked();
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'seller-details');
  const save = form.getByRole('button', { name: 'Save contact details' });
  const status = form.locator('[data-seller-contact-status]');
  await save.click();
  await expect(status).toHaveText('Saved. Buyers see them once you publish.');
  await save.click();
  // The words don't change on the second save, so wait for it to arrive.
  await expect.poll(async () => (await kept(request, id)).saves).toBe(2);
  await expect(status).toHaveText('Saved. Buyers see them once you publish.');
  const twice = await kept(request, id);
  expect(twice.details).toEqual({
    legalName: 'Made Up Studio',
    business: true,
    address: '1 Made Up Road\nTown',
  });

  // Buildbase down: kept here, and said to save again.
  await asking(request, id, { down: true });
  await form
    .getByLabel('Legal or business name', { exact: true })
    .fill('Made Up Studio Two');
  await save.click();
  await expect(status).toHaveText(
    'Saved here, but your payments account didn’t take the change. Save again in a moment.'
  );
  expect((await kept(request, id)).details?.legalName).toBe('Made Up Studio');
  await asking(request, id, { down: false });
  await save.click();
  await expect(status).toHaveText('Saved. Buyers see them once you publish.');
  expect((await kept(request, id)).details?.legalName).toBe(
    'Made Up Studio Two'
  );
});

test('a seller who already sells is asked who sells once, and nothing else moves back', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id } = await askingPage(page, request);
  // Selling before Buildbase asked: terms agreed, payments done, contact
  // email saved, as Start selling left them.
  await asking(request, id, { on: false });
  await agree(page, id);
  await sellerReady(request, id);
  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('[data-seller-contact]');
  await form.getByLabel('Email buyers write to').fill('hello@example.com');
  await form.getByRole('button', { name: 'Save contact details' }).click();
  await expect(form.locator('[data-seller-contact-status]')).toHaveText(
    'Saved. Buyers see them once you publish.'
  );

  // Buildbase starts asking: Overview says what's left, by name.
  await asking(request, id, { on: true });
  await page.goto(`${APP}/sites/${id}/selling`);
  await expect(page.locator('[data-selling-left]')).toContainText(
    'Say who sells'
  );
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  const who = step(page, 'contact');
  await expect(who).toHaveAttribute('data-step-state', 'current');
  for (const done of ['buyPage', 'sellerTerms', 'payments'])
    await expect(step(page, done)).toHaveAttribute('data-step-state', 'done');
  // The email is already there; only the name is asked.
  await expect(who.getByLabel('Email buyers write to')).toHaveValue(
    'hello@example.com'
  );
  await who
    .getByLabel('Legal or business name', { exact: true })
    .fill('Made Up Person');
  await who.getByRole('radio', { name: 'A person' }).check();
  await who.getByRole('button', { name: 'Save contact details' }).click();
  await expect(who).toHaveAttribute('data-step-state', 'done');
  // A seller already: it went to Buildbase straight away.
  const now = await kept(request, id);
  expect(now.saves).toBe(1);
  expect(now.details?.legalName).toBe('Made Up Person');
  expect(now.details?.business).toBe(false);
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'done'
  );
});

test('only the owner starts selling; an admin changes who sells, an editor can’t open it', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id } = await askingPage(page, request);
  const admin = newCreator();
  const editor = newCreator();
  await setRole(request, id, admin, 'admin');
  await setRole(request, id, editor, 'editor');

  // An admin is told to ask the owner on Start selling...
  await signInAs(page, admin);
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(page.locator('[data-ask-owner]')).toBeVisible();
  await expect(page.locator('[data-step]')).toHaveCount(0);
  // ...and changes who sells on Seller details, as today.
  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('[data-seller-contact]');
  await form.getByLabel('Email buyers write to').fill('hello@example.com');
  await form
    .getByLabel('Legal or business name', { exact: true })
    .fill('Made Up Studio');
  await form.getByRole('button', { name: 'Save contact details' }).click();
  await expect(form.locator('[data-seller-contact-status]')).toHaveText(
    'Saved. Buyers see them once you publish.'
  );

  // An editor never reaches Seller details: it lands on Start selling,
  // told to ask the owner.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/selling/details`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
  await expect(page.locator('[data-ask-owner]')).toBeVisible();
  await expect(page.locator('[data-seller-contact]')).toHaveCount(0);
});

/**
 * A Featured product on sale on the live page, made in the database as
 * buy.spec.ts makes it: a page that sells can't publish in a test.
 */
async function onSale(request: APIRequestContext, id: string) {
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  await sellerReady(request, id);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Made-up wallpapers', amount: 1200 },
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
    type: 'featured-pack',
    props: {
      title: 'Made-up wallpapers',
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
       '${variantId}', '${priceId}', 1200, 'usd', 'download',
       '${'a'.repeat(64)}', 'e2e-1', 'e2e', 'fixed', NULL, NULL, NULL);
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${confirmation}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return { blockId };
}

/** A visitor buys it and lands on the page's order page. */
async function buy(page: Page, handle: string, blockId: string) {
  await page.goto(`${SITES}/${handle}/buy/${blockId}`);
  await page.getByLabel('Your name').fill('Made Up Buyer');
  await page.getByLabel('Your email').fill('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(
    new RegExp(`^${SITES}/${handle}/order\\?order=[a-f0-9]{24}&token=\\w+$`)
  );
}

test('the order page names who sold it that day, and an earlier order by its shown name', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Sold by');
  const { blockId } = await onSale(request, id);
  await page.context().clearCookies();
  const main = page.locator('main');

  // Paid before Buildbase asked: the shown name alone.
  await buy(page, handle, blockId);
  await expect(main).toContainText('Thanks, it’s yours');
  await expect(main.locator('[data-sold-by]')).toHaveText(
    'Sold by Test seller'
  );
  await expect(main.locator('[data-order-sold-by]')).toHaveCount(0);
  const earlier = page.url();

  // Paid while it asks, with who sells given: the names and address of
  // that day, under the order.
  await asking(request, id, {
    on: true,
    details: {
      legalName: 'Made Up Studio',
      business: true,
      address: '1 Made Up Road\nTown',
    },
  });
  await buy(page, handle, blockId);
  const soldBy = main.locator('[data-order-sold-by]');
  await expect(soldBy).toContainText('Sold by');
  await expect(soldBy.locator('[data-order-sold-by-name]')).toHaveText(
    'Test seller (Made Up Studio)'
  );
  await expect(soldBy.locator('[data-order-sold-by-address]')).toHaveText(
    '1 Made Up Road\nTown'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'order-sold-by');

  // A later change doesn't touch an order paid, and the earlier one still
  // shows the shown name alone.
  await asking(request, id, {
    details: { legalName: 'Made Up Later', address: null },
  });
  await page.reload();
  await expect(soldBy.locator('[data-order-sold-by-name]')).toHaveText(
    'Test seller (Made Up Studio)'
  );
  await page.goto(earlier);
  await expect(main.locator('[data-order-sold-by]')).toHaveCount(0);
});
