import { type APIRequestContext, expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';
import { CALL_ITEM_TYPE } from './stand-in-selling.mjs';

// Calls and sessions (#369): a Booking section is a card with a link until
// its creator picks a call; then its price, length and link come from the
// call, and its sale card says the hours' zone and the buyer's rules. New
// call asks for a price, since Buildbase saves no call without one.
// Against the stand-in Buildbase server and a local D1. Skipped on a
// deployed preview. Every amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** Weekday hours in London, half-hour calls: made up. */
const HOURS = {
  timeZone: 'Europe/London',
  slotMinutes: 30,
  weekly: Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri'].map((day) => [
      day,
      [{ from: '09:00', to: '17:00' }],
    ])
  ),
  buyerCancel: { minutesBefore: 1440, refund: 'full' },
  buyerReschedule: { minutesBefore: 120, maxTimes: 2 },
};

async function product(
  request: APIRequestContext,
  workspaceId: string,
  given: Record<string, unknown>
) {
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId, ...given },
  });
  expect(made.ok()).toBe(true);
  return ((await made.json()) as { id: string }).id;
}

test('a Booking section picks a call and goes on sale from its card', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Calls in the editor');
  await product(request, id, { title: 'Test guide' });
  const callId = await product(request, id, {
    title: 'Test call',
    typeKey: 'call',
    content: 'link',
    booking: HOURS,
  });

  await page.goto(`${APP}/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.locator('[data-section="booking-card"]').click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Booking',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  const settings = page.locator(
    `#${await panel.getAttribute('aria-controls')}`
  );
  // Without a call it keeps its own link, and lists calls only.
  const pick = settings.getByLabel('Call to sell', { exact: true });
  await expect(settings.getByLabel('Booking page').first()).toBeVisible();
  await expect(settings.locator('[data-sale-card]')).toHaveCount(0);
  await expect(pick.locator('option', { hasText: 'Test call' })).toHaveCount(1);
  await expect(pick.locator('option', { hasText: 'Test guide' })).toHaveCount(
    0
  );

  await pick.selectOption(callId);
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  const card = settings.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card).toContainText(
    '30 min each. Your hours are in Europe/London time.'
  );
  await expect(card).toContainText('Buyers can cancel until 24 hours before');
  await expect(card).toContainText('Seller terms: bookings');
  // The call brings the price, length and link, so its own boxes go.
  await expect(settings.getByLabel('Booking page')).toHaveCount(0);
  await expect(settings.getByLabel('How long')).toHaveCount(0);
  // The save's refresh swaps the head: checked mid-way, there's no title.
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  await settings.locator('[data-sale-card-confirm]').check();
  await settings.getByRole('button', { name: 'Put on sale' }).click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');
});

test('New call asks for a price and makes the call as a draft', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'A new call');
  await product(request, id, { title: 'Test guide' });
  // The stand-in lists no item types, so only this page offers calls.
  await page.route('**/api/v1/public/item-types', (route) =>
    route.fulfill({
      json: { itemTypes: [CALL_ITEM_TYPE] },
      headers: {
        'access-control-allow-origin': APP,
        'access-control-allow-credentials': 'true',
      },
    })
  );
  // Whether the sheet ever says the form can't open, however briefly.
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (document.querySelector('[data-product-sheet-no-type]'))
        document.documentElement.dataset.sawNoType = 'yes';
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${APP}/sites/${id}/selling/products`);
  await page.locator('[data-products-new-call]').click();
  const form = page.locator('[data-new-call]');
  await expect(form).toBeVisible();
  // Opened by its address, as Back and a shared link do.
  await page.reload();
  await expect(form).toBeVisible();
  await expect(page.locator('html')).not.toHaveAttribute(
    'data-saw-no-type',
    'yes'
  );
  // The one main button keeps its fill inside the sheet.
  await expect(form.locator('[data-new-call-make]')).not.toHaveCSS(
    'background-color',
    'rgba(0, 0, 0, 0)'
  );
  const price = form.getByLabel('Price in USD', { exact: true });
  await form.getByLabel('Name', { exact: true }).fill('Test call');
  await form.getByLabel('Your time zone').selectOption('Asia/Kolkata');

  // No price: said beside the box, and nothing is sent.
  await form.locator('[data-new-call-make]').click();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(form).toContainText('Type the price as a number.');
  await page.waitForLoadState('networkidle');
  await expect(page).toHaveTitle(/\S/);
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoA11yViolations(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  await price.fill('0');
  const sent = page.waitForResponse(
    (one) =>
      one.request().method() === 'POST' &&
      one.url().endsWith(`/workspaces/${id}/items`)
  );
  await form.locator('[data-new-call-make]').click();
  const answer = await sent;
  expect(answer.status()).toBe(201);
  const made = (await answer.json()) as {
    status: string;
    variants: { prices: { mode: string }[] }[];
  };
  expect(made.status).toBe('draft');
  expect(made.variants[0].prices[0].mode).toBe('free');
  // Its own form opens next, for the hours and the place.
  await expect(form).toHaveCount(0);
  await expect(
    page.getByRole('dialog', { name: 'Test call', exact: true })
  ).toBeVisible();
});
