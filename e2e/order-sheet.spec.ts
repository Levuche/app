import {
  type APIRequestContext,
  expect,
  type Page,
  test,
  type TestInfo,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { expectCleanLayout } from './layout';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';

// What the owner does with one sale on Selling > Orders: the receipt sent
// again, and a refund when someone was faster. The order is a guest's, paid
// on the stand-in's checkout page. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** A page that sells, with one paid order; answers its orders' address. */
async function soldOnce(page: Page, request: APIRequestContext) {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'One sale');
  d1(
    `UPDATE sites SET selling_allowed = 1 WHERE workspace_id = '${id}';
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  const post = async (path: string, data: object) => {
    const answer = await request.post(`${MOCK}${path}`, {
      headers: {
        authorization: 'Bearer 000000000000000000000e2e:e2e-not-a-key',
      },
      data,
    });
    expect(answer.ok(), `${path}: ${answer.status()}`).toBe(true);
    return answer.json();
  };
  await post('/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = (await post('/e2e/item', {
    workspaceId: id,
    title: 'Test wallpapers',
    amount: 1200,
  })) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  const { order } = (await post(
    `/api/v1/server/commerce/guest/items/${item._id}/checkout`,
    {
      variantId: item.variants[0].id,
      priceId: item.variants[0].prices[0].id,
      name: 'Test Buyer',
      email: 'buyer@example.com',
      buyerIp: '192.0.2.1',
      successUrl: `${MOCK}/health`,
      cancelUrl: `${MOCK}/health`,
    }
  )) as { order: { _id: string } };
  const buyer = await page.context().newPage();
  await buyer.goto(`${MOCK}/item-checkout?order=${order._id}`);
  await buyer.getByRole('button', { name: 'Pay' }).click();
  await buyer.waitForURL(/\/health/);
  await buyer.close();
  return `${APP}/sites/${id}/selling/orders?order=${order._id}`;
}

/** The screen as it stands, at each width and both themes (layout.spec.ts). */
async function everyWidth(page: Page, testInfo: TestInfo, name: string) {
  const own = page.viewportSize();
  for (const [colorScheme, widths] of [
    ['light', [320, 390, 768, 1024, 1280, 1440]],
    ['dark', [390, 1280]],
  ] as const) {
    await page.emulateMedia({ colorScheme });
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expectCleanLayout(
        page,
        testInfo,
        `${name}-${width}-${colorScheme}`
      );
    }
  }
  await page.emulateMedia({ colorScheme: null });
  if (own) await page.setViewportSize(own);
}

const sheetOf = (page: Page) => page.locator('[data-sheet="order-sheet"]');

test('the owner sends a receipt again, and the fourth in a day is refused in words', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.goto(await soldOnce(page, request));
  const sheet = sheetOf(page);
  const again = sheet.getByRole('button', { name: 'Send the receipt again' });
  const send = sheet.getByRole('button', { name: 'Send it' });
  for (let n = 0; n < 3; n++) {
    await again.click();
    await expect(sheet).toContainText(
      'Send the receipt to buyer@example.com again?'
    );
    // The question has the focus, so the keyboard goes on from it.
    await expect(send).toBeFocused();
    if (!n) {
      await expectNoA11yViolations(page);
      await everyWidth(page, testInfo, 'receipt-again');
    }
    await send.click();
    // Where it went, as Buildbase answers it, and the button is back.
    await expect(
      page.getByText('Sent to b•••@example.com').last()
    ).toBeVisible();
    await expect(again).toBeFocused();
  }
  await again.click();
  await send.click();
  await expect(sheet.getByRole('alert')).toContainText('Try again later');
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await expect(again).toBeVisible();
});

test('a refund from an old tab is refused, and the sheet shows the total of now', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const address = await soldOnce(page, request);
  await page.goto(address);
  const old = sheetOf(page);
  await old.getByRole('button', { name: 'Refund $12' }).click();

  // The same person, or a teammate, refunds it in another tab first.
  const other = await page.context().newPage();
  await other.goto(address);
  const first = sheetOf(other);
  await first.getByRole('button', { name: 'Refund $12' }).click();
  await first.locator('[data-order-refund-send]').click();
  await expect(first).toContainText('This order is fully refunded.');

  await old.locator('[data-order-refund-send]').click();
  await expect(old).toContainText('This order is fully refunded.');
  await expect(old.locator('[data-order-sheet-status]')).toHaveText('Refunded');
  await expect(old.locator('[data-order-refund-send]')).toHaveCount(0);

  // One refund was made, and the second was asked with what its tab knew.
  const calls = (await (
    await request.get(
      `${MOCK}/e2e/calls?workspaceId=${address.split('/sites/')[1].split('/')[0]}`
    )
  ).json()) as { kind: string; asked?: { seenRefunded?: number } }[];
  expect(
    calls
      .filter((call) => call.kind === 'sale-refund')
      .map((call) => call.asked?.seenRefunded)
  ).toEqual([0, 0]);
});

test('a refund whose answer is lost is asked again as the same one, a refused one as a new one', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto(await soldOnce(page, request));
  const sheet = sheetOf(page);
  const keys: (string | undefined)[] = [];
  let tries = 0;
  await page.route(/\/sales\/[a-f0-9]{24}\/refund$/, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    keys.push(route.request().headers()['idempotency-key']);
    tries += 1;
    // No answer, then a refusal, then the stand-in's own.
    if (tries === 1) return route.abort();
    if (tries === 2)
      return route.fulfill({
        status: 422,
        headers: { 'access-control-allow-origin': APP },
        json: { error: true, message: 'Refused', code: 'REFUND_REFUSED' },
      });
    return route.fallback();
  });
  await sheet.getByRole('button', { name: 'Refund $12' }).click();
  const send = sheet.locator('[data-order-refund-send]');
  for (const refused of ['Couldn’t refund', 'cannot be made as asked']) {
    await send.click();
    await expect(sheet.getByRole('alert')).toContainText(refused);
  }
  await send.click();
  await expect(sheet).toContainText('This order is fully refunded.');
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[1]);
});
