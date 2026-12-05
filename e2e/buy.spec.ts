import { expect, test } from '@playwright/test';
import { livePage, MOCK, newCreator, signInAs, SITES } from './live-page';

// Buying from a creator page, in Chromium, Firefox and WebKit (the buy-*
// projects in playwright.config.ts, #185). Until the page's own /buy screen
// exists, this proves the round trip it will make: a live page read from
// the sites Worker, a guest checkout at the stand-in Buildbase, its
// checkout page (standing in for Stripe's), and the way back to the page
// with the order paid. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const ORG = '000000000000000000000e2e';

test('a visitor checks out from a live page and comes back paid', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Shop in every browser');

  // The creator sells one item, through a seller that's ready.
  const seller = await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'ready' },
  });
  expect(seller.ok()).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Test wallpapers', amount: 1200 },
  });
  const { id: itemId } = (await made.json()) as { id: string };

  // A visitor with no account, on the live page.
  await page.context().clearCookies();
  const pageUrl = `${SITES}/${handle}`;
  await page.goto(pageUrl);
  await expect(page).toHaveTitle('Shop in every browser');

  const startCheckout = async () => {
    const started = await request.post(
      `${MOCK}/api/v1/guest/${ORG}/items/${itemId}/checkout`,
      {
        data: {
          successUrl: `${pageUrl}?paid=1`,
          cancelUrl: pageUrl,
          name: 'Test Buyer',
          email: 'buyer@example.com',
        },
      }
    );
    expect(started.status()).toBe(200);
    return (await started.json()) as {
      order: { _id: string };
      url: string;
      token: string;
    };
  };

  // Cancelling goes back to the page.
  const cancelled = await startCheckout();
  await page.goto(cancelled.url);
  await expect(
    page.getByRole('heading', { name: 'Pay 12.00 USD' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(pageUrl);

  // Paying comes back paid.
  const paid = await startCheckout();
  await page.goto(paid.url);
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(`${pageUrl}?paid=1`);
  await expect(page).toHaveTitle('Shop in every browser');

  const order = await request.get(
    `${MOCK}/api/v1/guest/${ORG}/orders/${paid.order._id}`,
    { headers: { 'x-order-token': paid.token } }
  );
  expect(
    ((await order.json()) as { paymentStatus: string }).paymentStatus
  ).toBe('paid');

  // Both checkouts are in the stand-in's log, with no buyer's details.
  const calls = (await (
    await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
  ).json()) as { kind: string; status: number }[];
  expect(calls.map((call) => [call.kind, call.status])).toEqual([
    ['checkout', 200],
    ['checkout', 200],
  ]);
  expect(JSON.stringify(calls)).not.toContain('buyer@example.com');
});
