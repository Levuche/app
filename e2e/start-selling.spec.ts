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
  MOCK,
  newCreator,
  newHandle,
  setRole,
  signInAs,
} from './live-page';

// Start selling (#187) against the stand-in Buildbase server and a local
// D1: the page's owner works through the checklist, each step ticked as
// it's done. Bought, then the Seller terms (the stand-in's made-up terms,
// e2e-1 in e2e/e2e.env, with the made-up fee example split beside them):
// unticked does nothing, ticked records it and moves on to payments, where
// Buildbase's own seller screen sits. The seller becoming ready (as Stripe
// onboarding would leave it), a contact email saved in its step (#1516),
// the policies linked and a product made move it to Ready. Anyone else on the team is told to ask the owner, and
// Settings > Selling shows the seller's screens once it can sell. Every
// amount and id is MADE UP. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const siteOf = (handle: string) =>
  `(SELECT s.id FROM sites s JOIN handles h ON h.site_id = s.id
    WHERE h.handle = '${handle}')`;

/** A new page in the selling pilot, bought or not; answers its ids. */
async function pilotPage(
  page: Page,
  request: APIRequestContext,
  { paid }: { paid: boolean }
) {
  const session = newCreator();
  await signInAs(page, session);
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Start selling');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  if (paid)
    expect(
      (
        await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })
      ).ok()
    ).toBe(true);
  d1(`UPDATE sites SET selling_allowed = 1 WHERE id = ${siteOf(handle)}`);
  return { id, handle, session };
}

const step = (page: Page, name: string) =>
  page.locator(`[data-step="${name}"]`);

test('the owner works through Start selling, one step at a time', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  // Buildbase's own seller screens must load without breaking the page.
  const broke: string[] = [];
  page.on('pageerror', (error) => broke.push(error.message));
  const settled = async () => {
    await page.waitForLoadState('networkidle');
    expect(broke).toEqual([]);
  };
  const { id, handle } = await pilotPage(page, request, { paid: true });
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Start selling' })
  ).toBeVisible();

  // Bought already: the Seller terms are the step to do.
  await expect(step(page, 'buyPage')).toHaveAttribute(
    'data-step-state',
    'done'
  );
  await expect(step(page, 'buyPage')).toContainText('Your page is bought');
  const terms = step(page, 'sellerTerms');
  await expect(terms).toHaveAttribute('data-step-state', 'current');
  // The made-up sale ($20.00 in e2e.env), split by the stand-in's made-up
  // fee rule (4%) and Stripe estimate (3%).
  const example = terms.locator('[data-fee-example]');
  await expect(example).toContainText('For a sale at $20');
  await expect(example).toContainText('Levuche fee (4%)');
  await expect(terms.locator('[data-terms-text="e2e-1"]')).toBeAttached();
  await terms.getByText('Read the Seller terms').click();
  await expect(terms).toContainText('Made-up Seller terms for the tests');
  await expect(terms).toContainText('You are the seller.');
  // Later steps wait, closed.
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'later'
  );
  await expect(page.locator('[data-seller-home]')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-start-selling]');

  // The box has to be ticked: the browser won't send it otherwise.
  const agree = terms.getByRole('button', { name: 'Agree and continue' });
  await agree.click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
  await terms
    .getByRole('checkbox', { name: /I’m 18 or over and agree to the/ })
    .check();
  await agree.click();
  await expect(page).toHaveURL(/\?done=agreed#sellerTerms$/);
  await expect(page.locator('[data-agree-outcome="agreed"]')).toHaveText(
    'Seller terms agreed. Next, set up payments with Stripe.'
  );
  await expect(terms).toHaveAttribute('data-step-state', 'done');
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'current'
  );
  await expect(page.locator('[data-seller-home]')).toBeAttached();
  await settled();

  // Seller details before payments: the contact form is open, and the
  // invoice details wait for the seller Buildbase keeps them on.
  await page.goto(`${APP}/sites/${id}/selling/details`);
  await expect(page.locator('[data-seller-contact]')).toBeVisible();
  await expect(page.locator('[data-seller-invoicing-not-yet]')).toHaveText(
    'You can add these once payments are set up.'
  );
  await expect(page.locator('[data-seller-invoicing]')).toHaveCount(0);

  // One row, for the text shown, and the owner is the page's holder.
  const rows = d1(
    `SELECT c.version, c.text_hash, c.via, s.selling_holder = c.user_id AS held
     FROM consents c JOIN sites s ON s.id = c.site_id
     WHERE c.site_id = ${siteOf(handle)} AND c.kind = 'seller-terms'`
  );
  expect(rows).toEqual([
    {
      version: 'e2e-1',
      text_hash:
        'bd4cd930be4831ecf7249cb6475f53639e06f0ce947d72b0405d84f90e35ae4f',
      via: 'dashboard',
      held: 1,
    },
  ]);

  // Stripe done (the stand-in's seller ready): the contact email is next.
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'done'
  );
  // Saved in the step itself: it's ticked, and the policies are next.
  const contact = step(page, 'contact');
  await expect(contact).toHaveAttribute('data-step-state', 'current');
  await expectNoA11yViolations(page, '[data-start-selling]');
  await contact.getByLabel('Email buyers write to').fill('hello@example.com');
  await contact.getByRole('button', { name: 'Save contact details' }).click();
  await expect(contact).toHaveAttribute('data-step-state', 'done');
  await expect(contact).toContainText('Contact email added');
  const policies = step(page, 'policies');
  await expect(policies).toHaveAttribute('data-step-state', 'current');
  await expect(policies.locator('[data-policy="refund"]')).toHaveText(
    'Refund policy: Not written yet'
  );

  // A refund policy written but never published: a draft, still not done.
  // Its ids carry the handle, as each screen size runs this on the same D1.
  const policyId = `e2e-refund-${handle}`;
  d1(
    `INSERT INTO policies (id, site_id, kind, position)
     VALUES ('${policyId}', ${siteOf(handle)}, 'refund', 0)`
  );
  d1(
    `INSERT INTO policy_versions (id, policy_id, status, title, slug)
     VALUES ('${policyId}-draft', '${policyId}', 'draft', 'Refund policy', 'refunds')`
  );
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(policies).toHaveAttribute('data-step-state', 'current');
  await expect(policies.locator('[data-policy="refund"]')).toHaveText(
    'Refund policy: Draft, not published yet'
  );
  await expect(
    policies.getByRole('link', { name: 'Write your policies' })
  ).toHaveAttribute('href', `/sites/${id}/settings?open=policies#policies`);

  // Policies linked: the first product is next, made in Buildbase's screen.
  d1(
    `UPDATE sites SET legal = json_patch(legal, '${JSON.stringify({
      terms: 'https://example.com/terms',
      refund: 'https://example.com/refunds',
      privacy: 'https://example.com/privacy',
    })}') WHERE id = ${siteOf(handle)}`
  );
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(step(page, 'firstProduct')).toHaveAttribute(
    'data-step-state',
    'current'
  );
  // The products table (#1035), with no products yet.
  await expect(page.locator('[data-products-table]')).toContainText(
    'No products yet'
  );
  await settled();

  // A product made: the page can sell.
  expect(
    (
      await request.post(`${MOCK}/e2e/item`, {
        data: { workspaceId: id, title: 'Made-up guide', amount: 1234 },
      })
    ).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(page.locator('[data-ready]')).toContainText(
    'Your page can sell.'
  );
  await expect(page.locator('[data-step-state="done"]')).toHaveCount(6);
  await expectNoA11yViolations(page, '[data-start-selling]');

  // Selling is its own area now (#1065), with a sub-menu: Overview first,
  // and nothing left to set up.
  const menu = (tab: string) =>
    page.locator(`[data-selling-area] [data-sub-menu-item="${tab}"]:visible`);
  await page.goto(`${APP}/sites/${id}/selling`);
  await expect(page.locator('[data-selling-screen="overview"]')).toBeVisible();
  await expect(menu('overview')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-seller-stats]')).toBeAttached();
  await expect(page.locator('[data-selling-left]')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-selling-area]');

  // The page's own affiliate programs (app#1022): the terms the owner just
  // agreed to cover them, so there's one to start (affiliates.spec.ts).
  await menu('affiliates').click();
  await expect(page.locator('[data-owner-affiliates-first]')).toBeVisible();

  // Orders and refunds.
  await menu('orders').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/orders$`));
  // One orders table (#1036), with no orders yet.
  await expect(page.locator('[data-orders-table]')).toContainText(
    'No orders yet'
  );
  await expect(page.locator('[data-seller-home]')).toHaveCount(0);

  // Payouts: the seller's Stripe account. The old Payments tab's address
  // opens it.
  await page.goto(
    `${APP}/sites/${id}/settings?open=selling&tab=payments#selling`
  );
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/payouts`));
  await settled();
  // The account's line, then the balance and payouts; nothing else.
  await expect(page.locator('[data-payouts-account]')).toBeVisible();
  await expect(page.locator('[data-seller-stripe="payouts"]')).toBeAttached();
  await expect(page.locator('[data-seller-home]')).toHaveCount(0);
  await expect(page.locator('[data-seller-tax]')).toHaveCount(0);

  // Documents, Bank account and Tax at checkout are screens of their own.
  await menu('documents').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/documents$`));
  await expect(page.locator('[data-seller-stripe="documents"]')).toBeAttached();
  await menu('bank').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/bank$`));
  await expect(page.locator('[data-seller-stripe="bank"]')).toBeAttached();
  await menu('tax').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/tax$`));
  // The stand-in's app sets tax itself, so the screen says so.
  await expect(page.locator('[data-seller-tax]')).toBeVisible();
  await expect(page.locator('[data-seller-tax]')).not.toBeEmpty();
  await expectNoA11yViolations(page, '[data-selling-area]');

  // Seller details: how buyers reach the seller, and (#799) the details on
  // the invoice buyers download. Until those are saved, buyers get none.
  await menu('details').click();
  await expect(page.locator('[data-seller-contact]')).toBeVisible();
  const invoicing = page.locator('[data-seller-invoicing]');
  await expect(invoicing).toContainText('Add your details');
  await invoicing.getByLabel('Legal name').fill('Made-up Studio');
  await invoicing.getByLabel('Postal address').fill('1 Example Street');
  await invoicing.getByRole('button', { name: 'Save' }).click();
  await expect(invoicing).toContainText('Invoice details saved.');
  await expect(invoicing).toContainText(
    'Invoices of your sales can be issued.'
  );
  await expectNoA11yViolations(page, '[data-seller-invoicing-section]');

  // Products (#1035): the download made above is a row of the table, and
  // opening it shows it in a sheet, with its files, at its own address.
  await page.goto(`${APP}/sites/${id}/selling/products`);
  const product = page.locator('[data-product-row]', {
    hasText: 'Made-up guide',
  });
  await expect(product).toBeVisible();
  await expect(product).toContainText('Not on your page');
  await expectNoA11yViolations(page, '[data-products-table]');
  // Buildbase's names for the types aren't here (the stand-in lists none),
  // so the Type column says our own word, never the bare key.
  await expect(
    product.getByText('Download', { exact: true }).first()
  ).toBeVisible();
  await expect(product.getByText('download', { exact: true })).toHaveCount(0);
  // While the products are on their way, All has no number: not "All 0".
  const all = page.locator('[data-filter="all"]');
  await expect(all).toHaveText(/^All\s*1$/);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  const list = new RegExp(`/public/workspaces/${id}/items(\\?|$)`);
  await page.route(list, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(all).toHaveText('All');
  answer();
  await expect(product).toBeVisible();
  await expect(all).toHaveText(/^All\s*1$/);
  await page.unroute(list);
  // Help with this screen's words (#1040): the Selling guide opens beside
  // the screen, at its part about Products, and the address stays put.
  const help = page.locator(
    '[data-selling-screen="products"] [data-guide-link="selling"]'
  );
  await expect(help).toHaveAttribute('href', '/help/selling#products');
  await help.click();
  const helpPanel = page.locator('[data-help-panel]');
  await expect(
    helpPanel.getByRole('heading', { level: 2, name: 'Selling from your page' })
  ).toBeVisible();
  await expect(
    helpPanel.getByRole('heading', { name: 'Products', exact: true })
  ).toBeInViewport();
  await expect(page).toHaveURL(/\/selling\/products$/);
  await helpPanel.getByRole('button', { name: 'Close help' }).click();
  await expect(helpPanel).toBeHidden();
  await product.locator('[data-product-open]').click();
  await expect(page).toHaveURL(/[?&]product=/);
  const sheet = page.locator('[data-sheet="product-sheet"]');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-product-files]')).toBeAttached();
  // Help from inside the product (#1040): the guide opens over its sheet,
  // where it can be read and used, and Escape closes the guide alone.
  const productHelp = sheet.locator('[data-guide-link="selling"]');
  await expect(productHelp).toHaveAttribute('href', '/help/selling#products');
  await productHelp.click();
  await expect(helpPanel).toHaveAttribute('data-over-sheet', 'true');
  await expect(
    helpPanel.getByRole('heading', { name: 'Products', exact: true })
  ).toBeInViewport();
  await expectNoA11yViolations(page, '[data-help-panel]');
  // A real press: it fails if the sheet covers the guide or holds it dead.
  await helpPanel.getByRole('button', { name: 'All guides' }).click();
  await expect(helpPanel.locator('[data-help-guides]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(helpPanel).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(productHelp).toBeFocused();
  // Back closes it.
  await page.goBack();
  await expect(sheet).toBeHidden();
  await expect(page).not.toHaveURL(/[?&]product=/);
  // The whole row opens it too (#1065): a press on a plain cell, here the
  // one that says where the product shows. The first cell's button stays
  // the keyboard's way in, so the row itself takes no focus.
  await product.locator('td', { hasText: 'Not on your page' }).click();
  await expect(page).toHaveURL(/[?&]product=/);
  await expect(sheet).toBeVisible();
  await page.goBack();
  await expect(sheet).toBeHidden();

  // An admin on Bank account and Documents reads who to ask, with nothing
  // of Stripe's in the way.
  const admin = newCreator();
  await setRole(request, id, admin, 'admin');
  await signInAs(page, admin);
  for (const [tab, words] of [
    [
      'bank',
      'Only the page’s owner can see and change the bank account. Ask Sam Rivera.',
    ],
    [
      'documents',
      'Only the page’s owner can see the payments account’s documents. Ask Sam Rivera.',
    ],
  ]) {
    await page.goto(`${APP}/sites/${id}/selling/${tab}`);
    await expect(page.locator(`[data-selling-owner-only="${tab}"]`)).toHaveText(
      words
    );
    await expect(page.locator('[data-seller-stripe]')).toHaveCount(0);
  }
  await expectNoA11yViolations(page, '[data-selling-area]');
});

test('a page not bought yet starts with buying it', async ({
  page,
  request,
}) => {
  const { id } = await pilotPage(page, request, { paid: false });
  // Until the page can sell, each screen that needs sales stays put and
  // says what's left, with a button to carry on: nothing jumps.
  for (const tab of [
    '',
    '/products',
    '/orders',
    '/bookings',
    '/payouts',
    '/documents',
    '/bank',
    '/tax',
  ]) {
    await page.goto(`${APP}/sites/${id}/selling${tab}`);
    await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling${tab}$`));
    const pending = page.locator('[data-selling-pending]');
    await expect(pending).toContainText('Finish setting up to start selling');
    await expect(pending.locator('[data-selling-pending-progress]')).toHaveText(
      /^\d of 6 steps done\. Next: Buy your page\.$/
    );
  }
  await expectNoA11yViolations(page, '[data-selling-area]');
  await page.locator('[data-selling-pending-continue]').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));
  const buy = step(page, 'buyPage');
  await expect(buy).toHaveAttribute('data-step-state', 'current');
  await expect(buy.getByRole('button', { name: /^Buy for / })).toBeVisible();
  await expect(page.locator('[data-agree-form]')).toHaveCount(0);

  // The old Settings > Selling row's address opens Selling too.
  await page.goto(`${APP}/sites/${id}/settings?open=selling#selling`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling(#|$)`));
  await expect(page.locator('[data-selling-pending]')).toBeVisible();
});

test('a page that sold keeps its screens when it is stopped, and says why', async ({
  page,
  request,
}) => {
  const { id } = await pilotPage(page, request, { paid: true });
  const seller = async (state: string) =>
    expect(
      (
        await request.post(`${MOCK}/e2e/seller`, {
          data: { workspaceId: id, state },
        })
      ).ok()
    ).toBe(true);
  const stopped = page.locator('[data-selling-stopped]');

  await seller('paused');
  for (const tab of ['', '/products', '/orders', '/payouts']) {
    await page.goto(`${APP}/sites/${id}/selling${tab}`);
    await expect(stopped).toContainText(
      'The Levuche team paused selling on your page'
    );
    await expect(page.locator('[data-selling-pending]')).toHaveCount(0);
  }
  await expectNoA11yViolations(page, '[data-selling-area]');
  // Nothing of Stripe's is asked again: the pause isn't the creator's step.
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(stopped).toHaveAttribute('data-selling-stopped', 'team');
  await expect(step(page, 'payments')).toHaveAttribute(
    'data-step-state',
    'done'
  );
  await expect(page.locator('[data-ready]')).toHaveCount(0);

  // An account Stripe needs something from: the way to it is one press.
  await seller('restricted');
  await page.goto(`${APP}/sites/${id}/selling/orders`);
  await expect(stopped).toContainText('Your page can’t sell right now');
  await stopped.getByRole('link', { name: 'See what’s needed' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/selling/setup$`));

  // Back to selling: nothing to say.
  await seller('ready');
  await page.goto(`${APP}/sites/${id}/selling/orders`);
  await expect(page.locator('[data-selling-screen="orders"]')).toBeVisible();
  await expect(stopped).toHaveCount(0);
});

test('the yearly limit on the fee: said before agreeing, counted in the Store', async ({
  page,
  request,
}) => {
  const { id } = await pilotPage(page, request, { paid: true });
  const post = async (path: string, data: object) =>
    expect(
      (
        await request.post(`${MOCK}/e2e/${path}`, {
          data: { workspaceId: id, ...data },
        })
      ).ok()
    ).toBe(true);
  const card = page.locator('[data-fee-year]');
  const setup = `${APP}/sites/${id}/selling/setup`;
  const store = `${APP}/sites/${id}/selling`;

  // No limit in Buildbase: not a word about one.
  await page.goto(setup);
  await expect(page.locator('[data-fee-example]')).toBeVisible();
  await expect(page.locator('[data-fee-yearly-limit]')).toHaveCount(0);

  await post('fee-year', { limit: 7000 });
  await page.reload();
  await expect(page.locator('[data-fee-yearly-limit]')).toContainText(
    'Levuche never takes more than $70 a year from your page.'
  );
  await expectNoA11yViolations(page, '[data-step="sellerTerms"]');

  // Before a first sale, part of the way, and at the limit.
  await post('seller', { state: 'paused' });
  await page.goto(store);
  await expect(card).toHaveAttribute('data-fee-year', 'not-started');
  await expect(card).toContainText('$0 of $70');
  await expect(card).toContainText(
    'Your year starts with your first paid sale.'
  );

  const endsAt = '2030-03-04T12:00:00.000Z';
  await post('fee-year', { limit: 7000, paid: 1234, endsAt });
  await page.reload();
  await expect(card).toHaveAttribute('data-fee-year', 'counting');
  await expect(card).toContainText('$12.34 of $70');
  await expect(card).toContainText(
    'Once you’ve paid $70, Levuche’s fee is 0% until 4 Mar 2030.'
  );
  await expectNoA11yViolations(page, '[data-fee-year]');

  await post('fee-year', { limit: 7000, paid: 7000, endsAt });
  await page.reload();
  await expect(card).toHaveAttribute('data-fee-year', 'reached');
  await expect(card).toContainText(
    'Its fee on your sales is 0% until 4 Mar 2030.'
  );
});

test('only the owner agrees: an admin is told to ask them', async ({
  page,
  request,
}) => {
  const { id } = await pilotPage(page, request, { paid: true });
  const admin = newCreator();
  expect(
    (
      await request.post(`${MOCK}/e2e/members`, {
        data: { workspaceId: id, session: admin, role: 'admin' },
      })
    ).ok()
  ).toBe(true);
  await signInAs(page, admin);
  await page.goto(`${APP}/sites/${id}/selling`);
  await page.locator('[data-selling-pending-continue]').click();
  await expect(page.locator('[data-ask-owner]')).toContainText(
    'Only the owner can agree to the Seller terms and set up payments.'
  );
  await expect(page.locator('[data-step]')).toHaveCount(0);
  await expect(page.locator('[data-agree-form]')).toHaveCount(0);
});

test('a page staff turned selling off for is told so', async ({ page }) => {
  const session = newCreator();
  await signInAs(page, session);
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Selling turned off');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  // Every new page can sell; staff turn it off for this one, as /staff does.
  d1(`UPDATE sites SET selling_allowed = 0 WHERE workspace_id = '${id}'`);
  await page.goto(`${APP}/sites/${id}/selling`);
  await expect(page.locator('[data-not-open]')).toHaveText(
    'The Levuche team turned selling off for this page.'
  );
});
