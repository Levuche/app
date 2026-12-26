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
import { ask, everyWidth, paidOrder, sellingPage } from './orders';

// Who sells, by law (#1554), while the stand-in Buildbase asks for it: our
// form before payments, the details handed on with the start, changed in
// Seller details, and "Sold by" on the order page. With nobody asking, the
// other specs hold the screens as they were. Every name is MADE UP. Skipped
// on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

type Asked = {
  legalName?: string;
  business?: boolean;
  address?: string;
  contactEmail?: string;
};

/** What Buildbase was told about the seller, oldest first. */
async function told(request: APIRequestContext, id: string, kind: string) {
  const calls = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
  ).json()) as { kind: string; asked?: Asked }[];
  return calls.filter((call) => call.kind === kind).map((call) => call.asked);
}

/** Kept on the page, as the screens saved it. */
const kept = (id: string) =>
  JSON.parse(
    d1<{ contact: string }>(
      `SELECT json_extract(legal, '$.contact') AS contact FROM sites
       WHERE workspace_id = '${id}'`
    )[0].contact
  ) as Asked & { email?: string };

/** Once who sells changed: receipts have it at once, the page on Publish. */
const SAVED_WHO =
  'Saved. Receipts and invoices for new orders use them now. Your page shows them once you publish.';

/** The browser's own check for empty fields off, to see the server's. */
const unchecked = (page: Page, form: string) =>
  page.locator(form).evaluate((el: HTMLFormElement) => {
    el.noValidate = true;
  });

test('who sells is asked before payments, and goes along with the start', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Desi Origins');
  d1(`UPDATE sites SET selling_allowed = 1 WHERE workspace_id = '${id}'`);
  await ask(request, '/e2e/asks-who', { workspaceId: id });
  const setup = `${APP}/sites/${id}/selling/setup`;
  await page.goto(setup);
  await page.getByRole('checkbox', { name: /I’m 18 or over/ }).check();
  await page.getByRole('button', { name: 'Agree and continue' }).click();

  // Our form first; Buildbase's isn't drawn, so nothing can start unnamed.
  const step = page.locator('[data-step="payments"]');
  await expect(step).toHaveAttribute('data-step-state', 'current');
  await expect(step.getByRole('heading', { name: 'Who sells?' })).toBeVisible();
  await expect(page.locator('[data-seller-home]')).toHaveCount(0);
  const name = step.getByLabel('Your legal or business name');
  await expect(name).toHaveAccessibleDescription(
    /Buyers see it on their receipt, invoice and order: Sold by Desi Origins/
  );
  await expectNoA11yViolations(page, '[data-start-selling]');
  await everyWidth(page, testInfo, 'who-sells');

  // Nothing without a name: said at the field, with the rest kept.
  const address = step.getByLabel('Address (optional)');
  await address.fill('1 Example Street\nTestville');
  await step.getByText('I sell as a business').click();
  await unchecked(page, '[data-who-sells="form"]');
  await step.getByRole('button', { name: 'Continue' }).click();
  await expect(name).toHaveAccessibleDescription(
    'Add your legal or business name.'
  );
  await expect(name).toBeFocused();
  await expect(address).toHaveValue('1 Example Street\nTestville');
  await expect(step.getByLabel('I sell as a business')).toBeChecked();
  expect(await told(request, id, 'start-selling')).toEqual([]);

  // Named: it folds to the name, and payments follow without asking again.
  await name.fill('Asha Rao Studio');
  await page.keyboard.press('Enter');
  const line = step.locator('[data-who-sells="saved"]');
  await expect(line).toContainText('Asha Rao Studio');
  await expect(line).toBeFocused();
  const start = page.locator('[data-seller-home]');
  await expect(start.getByLabel('Name buyers see')).toHaveValue('Desi Origins');
  await expect(start.getByText('Legal name')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-who-sells]');
  await everyWidth(page, testInfo, 'who-sells-saved');

  // Changed before the start: the form is back, as saved.
  await line.getByRole('button', { name: 'Change' }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('Asha Rao Studio');
  await name.fill('Rao Studio');
  await step.getByRole('button', { name: 'Continue' }).click();
  await expect(line).toContainText('Rao Studio');

  // The start takes all three along, so Buildbase has nothing to refuse.
  await start.getByRole('combobox').click();
  await page.getByRole('option', { name: 'Canada' }).click();
  await start.getByRole('button', { name: 'Continue to Stripe' }).click();
  await expect
    .poll(() => told(request, id, 'start-selling'))
    .toEqual([
      {
        country: 'CA',
        displayName: 'Desi Origins',
        legalName: 'Rao Studio',
        business: true,
        address: '1 Example Street\nTestville',
      },
    ]);

  // Payments done: the next step has it filled in, and asks for the email.
  await ask(request, '/e2e/seller', { workspaceId: id, state: 'ready' });
  await page.goto(setup);
  const contact = page.locator('[data-step="contact"]');
  await expect(
    contact.getByRole('heading', {
      name: 'Say who sells, and how buyers reach you',
    })
  ).toBeVisible();
  await expect(contact.getByLabel('Your legal or business name')).toHaveValue(
    'Rao Studio'
  );
  await expect(contact.getByLabel('Address (optional)')).toHaveValue(
    '1 Example Street\nTestville'
  );
  await contact.getByLabel('Email buyers write to').fill('hello@example.com');
  await contact.getByRole('button', { name: 'Save contact details' }).click();
  await expect(contact).toHaveAttribute('data-step-state', 'done');
  expect(kept(id)).toEqual({
    email: 'hello@example.com',
    legalName: 'Rao Studio',
    business: true,
    address: '1 Example Street\nTestville',
  });
});

test('someone who sells already is only asked, and an order keeps who sold it', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150_000);
  const shop = await sellingPage(page, request);
  const { id, handle } = shop;
  const before = await paidOrder(page, request, shop);
  await ask(request, '/e2e/asks-who', { workspaceId: id });

  // Nothing is held up: orders open as before, with no name given.
  await page.goto(`${APP}/sites/${id}/selling/orders`);
  await expect(page.locator('[data-sale]')).toHaveCount(1);

  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('form[data-seller-contact]');
  const name = form.getByLabel('Your legal or business name');
  await expect(name).toHaveValue('');
  await expectNoA11yViolations(page, '[data-selling-area]');
  await everyWidth(page, testInfo, 'seller-details');
  const save = form.getByRole('button', { name: 'Save contact details' });
  const status = form.locator('[data-seller-contact-status]');
  await name.fill('Asha Rao');
  await form.getByText('I sell as a person').click();
  await form.getByLabel('Email buyers write to').fill('hello@example.com');
  await save.click();
  await expect(status).toHaveText(SAVED_WHO);
  await expect(page.locator('[data-seller-sold-by]')).toHaveText(
    'What buyers see: Sold by Test seller (Asha Rao). Orders already made keep the name they were sold under.'
  );
  // Buildbase hears who sells, and never the email.
  expect(await told(request, id, 'seller-contact')).toEqual([
    { legalName: 'Asha Rao', business: false },
  ]);

  // The name can change, and can't be taken away.
  await name.fill('');
  await unchecked(page, 'form[data-seller-contact]');
  await save.click();
  await expect(name).toHaveAccessibleDescription(
    'Buyers have to know who sold it.'
  );
  expect(kept(id).legalName).toBe('Asha Rao');
  const sold = await paidOrder(page, request, shop);
  await page.reload();
  await name.fill('Rao Studio');
  await save.click();
  await expect(page.locator('[data-seller-sold-by]')).toContainText(
    '(Rao Studio)'
  );

  // An order names who sold it that day; one from before, the shown name.
  const order = (one: { orderId: string; token: string }) =>
    `${SITES}/${handle}/order?order=${one.orderId}&token=${one.token}`;
  await page.goto(order(sold));
  await expect(page.locator('[data-sold-by]')).toHaveText(
    'Sold by Test seller (Asha Rao)'
  );
  await expectNoA11yViolations(page);
  await page.goto(order(before));
  await expect(page.locator('[data-sold-by]')).toHaveText(
    'Sold by Test seller'
  );
});

test('the invoice details are shown, and a save writes over nothing in them', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { id, session } = await sellingPage(page, request);
  // On the invoice details since before anybody asked who sells.
  const invoicing = `${MOCK}/api/v1/public/workspaces/${id}/selling/invoicing`;
  const correct = (legalName: string) =>
    page.request.put(invoicing, {
      headers: { 'x-session-id': session },
      data: { invoiceIssuer: { legalName, address: '1 Example Street' } },
    });
  const issuer = async () =>
    (
      (await (
        await page.request.get(invoicing, {
          headers: { 'x-session-id': session },
        })
      ).json()) as { invoiceIssuer: Asked }
    ).invoiceIssuer;
  await correct('Asha Rao');
  await ask(request, '/e2e/asks-who', { workspaceId: id });

  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('form[data-seller-contact]');
  const name = form.getByLabel('Your legal or business name');
  const address = form.getByLabel('Address (optional)');
  const email = form.getByLabel('Email buyers write to');
  const save = form.getByRole('button', { name: 'Save contact details' });
  const status = form.locator('[data-seller-contact-status]');
  await expect(name).toHaveValue('Asha Rao');
  await expect(address).toHaveValue('1 Example Street');
  await form.getByText('I sell as a person').click();
  await email.fill('hello@example.com');
  await save.click();
  await expect(status).toHaveText(SAVED_WHO);
  expect(await told(request, id, 'seller-contact')).toEqual([
    { business: false },
  ]);

  // Corrected there while this form is open: changing the email keeps it,
  // and nothing but the page is said to change.
  await correct('Rao Studio');
  await email.fill('shop@example.com');
  await save.click();
  await expect(status).toHaveText('Saved. Buyers see them once you publish.');
  expect((await issuer()).legalName).toBe('Rao Studio');
  await page.reload();
  await expect(name).toHaveValue('Rao Studio');

  // Taken away on purpose, it's taken away there too. While that can't be
  // told, nothing is saved here either, and pressing again sends it.
  await ask(request, '/e2e/asks-who', { workspaceId: id, down: true });
  const before = kept(id);
  await address.fill('');
  await save.click();
  await expect(status).toHaveText('That didn’t save. Reload and try again.');
  await expect(address).toHaveValue('');
  expect(kept(id)).toEqual(before);
  await ask(request, '/e2e/asks-who', { workspaceId: id });
  await save.click();
  await expect(status).toHaveText(SAVED_WHO);
  expect(await issuer()).toMatchObject({
    legalName: 'Rao Studio',
    address: '',
  });
});

test('a very long legal name wraps on every screen', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const shop = await sellingPage(page, request);
  const { id, handle, session } = shop;
  await ask(request, '/e2e/asks-who', { workspaceId: id });
  const long = 'Rao'.repeat(60);
  d1(
    `UPDATE sites SET legal = json_set(legal, '$.contact',
       json('${JSON.stringify({ legalName: long, business: true })}'))
       WHERE workspace_id = '${id}'`
  );
  await page.request.put(
    `${MOCK}/api/v1/public/workspaces/${id}/selling/contact`,
    {
      headers: { 'x-session-id': session },
      data: { legalName: long, business: true },
    }
  );
  const { orderId, token } = await paidOrder(page, request, shop);
  await page.goto(`${APP}/sites/${id}/selling/details`);
  await expect(page.locator('[data-seller-sold-by]')).toContainText(long);
  await everyWidth(page, testInfo, 'long-legal-name-details');
  await page.goto(`${SITES}/${handle}/order?order=${orderId}&token=${token}`);
  await expect(page.locator('[data-sold-by]')).toContainText(long);
  await everyWidth(page, testInfo, 'long-legal-name-order');
});

test('an admin changes who sells, and only the owner starts', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const { id } = await sellingPage(page, request);
  await ask(request, '/e2e/asks-who', { workspaceId: id });
  const admin = newCreator();
  await setRole(request, id, admin, 'admin');
  await signInAs(page, admin);
  await page.goto(`${APP}/sites/${id}/selling/setup`);
  await expect(page.locator('[data-ask-owner]')).toBeVisible();
  await expect(page.locator('[data-who-sells]')).toHaveCount(0);
  await page.goto(`${APP}/sites/${id}/selling/details`);
  const form = page.locator('form[data-seller-contact]');
  await form.getByLabel('Your legal or business name').fill('Asha Rao');
  await form.getByText('I sell as a person').click();
  await form.getByLabel('Email buyers write to').fill('hello@example.com');
  await form.getByRole('button', { name: 'Save contact details' }).click();
  await expect(form.locator('[data-seller-contact-status]')).toContainText(
    'Saved.'
  );
});
