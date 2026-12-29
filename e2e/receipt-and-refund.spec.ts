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
  setRole,
  signInAs,
  SITES,
} from './live-page';

// An order's sheet in Selling > Orders (#1553): Send the receipt again,
// with each refusal in words (the fourth in a day included), and a refund
// from an old tab, refused with the total of now. Against the stand-in
// Buildbase (e2e/stand-in-selling.mjs), on a desktop and a phone. Skipped
// on a deployed preview. Every amount here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const ORG_KEY = '000000000000000000000e2e:e2e-not-a-key';

async function post(request: APIRequestContext, path: string, data: object) {
  const answer = await request.post(`${MOCK}${path}`, { data });
  expect(answer.ok(), path).toBe(true);
  return answer.json();
}

/** A page that sold one made-up $12 download; its order's id. */
async function sold(page: Page, request: APIRequestContext, name: string) {
  const { id } = await livePage(page, request, name);
  await post(request, '/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = await post(request, '/e2e/item', {
    workspaceId: id,
    title: 'Test wallpapers',
    amount: 1200,
  });
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  const answer = await request.post(
    `${MOCK}/api/v1/server/commerce/guest/items/${item._id}/checkout`,
    {
      data: {
        variantId: item.variants[0].id,
        priceId: item.variants[0].prices[0].id,
        name: 'Test Buyer',
        email: 'buyer@example.com',
        buyerIp: '203.0.113.7',
        successUrl: `${SITES}/order`,
        cancelUrl: SITES,
      },
      headers: { authorization: `Bearer ${ORG_KEY}` },
    }
  );
  expect(answer.ok()).toBe(true);
  const { order } = (await answer.json()) as { order: { _id: string } };
  await page.goto(`${MOCK}/item-checkout?order=${order._id}`);
  await page.getByRole('button', { name: /^Pay/ }).click();
  return { id, orderId: order._id };
}

/** The stand-in's log of this page's calls of one kind. */
async function calls(request: APIRequestContext, id: string, kind: string) {
  const all = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
  ).json()) as { kind: string; asked?: Record<string, unknown> }[];
  return all.filter((call) => call.kind === kind);
}

test('the owner sends a receipt again, and each refusal is said in words', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  const owner = newCreator();
  await signInAs(page, owner);
  const { id, orderId } = await sold(page, request, 'Receipts again');
  await page.goto(`${APP}/sites/${id}/selling/orders?order=${orderId}`);
  const sheet = page.locator('[data-sheet="order-sheet"]');
  const receipt = sheet.locator('[data-order-receipt]');
  const press = receipt.locator('[data-order-receipt-send]');
  const said = receipt.locator('[data-order-receipt-said]');
  await expect(press).toHaveText('Send the receipt again');
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'order-receipt', {
    within: '[data-sheet="order-sheet"]',
  });

  // Sent: to the address it was bought with, masked, and a toast. A
  // double press is one send (a duplicate request).
  await press.dblclick();
  await expect(said).toHaveAttribute('data-order-receipt-said', 'sent');
  await expect(said).toHaveText('Receipt sent again to b•••@example.com.');
  await expect(
    page.getByText('Receipt sent again', { exact: true })
  ).toBeVisible();
  expect(await calls(request, id, 'sale-receipt')).toHaveLength(1);

  // Again at once: wait a minute, in words.
  await press.click();
  await expect(said).toHaveAttribute('data-order-receipt-said', 'refused');
  await expect(said).toContainText('It was sent less than a minute ago.');

  // Three sent today already: the fourth is refused in words.
  await post(request, '/e2e/order', { orderId, receiptSends: 3 });
  await press.click();
  await expect(said).toContainText(
    'It’s been sent three times today, the most for one day.'
  );
  await expectNoA11yViolations(page);

  // Buildbase down: nothing sent, and a next step.
  await post(request, '/e2e/order', {
    orderId,
    receiptSends: 0,
    receiptDown: true,
  });
  await press.click();
  await expect(said).toHaveText(
    'The receipt didn’t send. Try again in a moment.'
  );
  await expect(press).toBeVisible();

  // Buildbase checks the role on each send: a viewer's session is refused.
  const viewer = newCreator();
  await setRole(request, id, viewer, 'viewer');
  const refused = await request.post(
    `${MOCK}/api/v1/public/workspaces/${id}/sales/${orderId}/receipt/resend`,
    { headers: { 'x-session-id': viewer } }
  );
  expect(refused.status()).toBe(403);

  // Today's live server has no such route: the sheet says so once and
  // takes the button away, and Refund works as it always did.
  await post(request, '/e2e/order', { orderId, receiptDown: false });
  await post(request, '/e2e/old-platform', { workspaceId: id, on: true });
  await press.click();
  await expect(said).toHaveText('Sending a receipt again isn’t available yet.');
  await expect(press).toHaveCount(0);
  await sheet.locator('[data-order-refund-start]').click();
  await sheet.locator('[data-order-refund-send]').click();
  await expect(sheet.locator('[data-order-refund]')).toContainText(
    'This order is fully refunded.'
  );
  // The SDK asked once with what the sheet saw, then without it.
  const refunds = await calls(request, id, 'sale-refund');
  expect(refunds.map((call) => call.asked?.seenRefunded)).toEqual([
    0,
    undefined,
  ]);
  // A refunded order has no receipt to send again.
  await page.reload();
  await expect(sheet.locator('[data-order-receipt]')).toHaveCount(0);
  await post(request, '/e2e/old-platform', { workspaceId: id, on: false });
});

test('a refund from an old tab is refused with the total of now', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, orderId } = await sold(page, request, 'Refunds raced');
  await page.goto(`${APP}/sites/${id}/selling/orders?order=${orderId}`);
  const sheet = page.locator('[data-sheet="order-sheet"]');
  const refund = sheet.locator('[data-order-refund]');
  await expect(sheet.locator('[data-order-refund-start]')).toHaveText(
    'Refund $12'
  );

  // Somebody else refunds $5 in another tab while this sheet is open.
  await post(request, '/e2e/order', { orderId, refundedBy: 500 });
  await sheet.locator('[data-order-refund-start]').click();
  await sheet.locator('[data-order-refund-send]').click();
  const raced = refund.locator('[data-order-refund-raced]');
  await expect(raced).toHaveText(
    'Someone else refunded this order while you had it open: $5 has gone back in all, so nothing more was sent. $7 is left to refund.'
  );
  // The sheet reads the order again: what is refunded and left now.
  await expect(sheet.locator('[data-order-refund-start]')).toHaveText(
    'Refund $7'
  );
  await expect(
    sheet.locator('dt', { hasText: /^Refunded$/ }).locator('+ dd')
  ).toHaveText('$5');
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'refund-raced', {
    within: '[data-sheet="order-sheet"]',
  });

  // Asked again with the total of now, the rest goes back.
  await sheet.locator('[data-order-refund-start]').click();
  await expect(raced).toHaveCount(0);
  await sheet.locator('[data-order-refund-send]').click();
  await expect(refund).toContainText('This order is fully refunded.');
  const asked = await calls(request, id, 'sale-refund');
  expect(asked.map((call) => call.asked?.seenRefunded)).toEqual([0, 500]);
});

test('a refund the bank sent back says so, and can be sent again', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, orderId } = await sold(page, request, 'Refund sent back');
  await post(request, '/e2e/order', { orderId, refundFailed: true });
  await page.goto(`${APP}/sites/${id}/selling/orders?order=${orderId}`);
  const sheet = page.locator('[data-sheet="order-sheet"]');
  const failed = sheet.locator('[data-order-refund-failed]');
  await expect(failed).toHaveText(
    'It didn’t go through. The buyer is still owed this.'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'refund-failed', {
    within: '[data-sheet="order-sheet"]',
  });

  // Sent again: the new one has no such line, the first keeps it.
  await sheet.locator('[data-order-refund-start]').click();
  await sheet.locator('[data-order-refund-send]').click();
  await expect(sheet.locator('[data-order-refund]')).toContainText(
    'This order is fully refunded.'
  );
  await expect(failed).toHaveCount(1);
});
