import {
  type APIRequestContext,
  expect,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { d1 } from './database';
import { expectCleanLayout } from './layout';
import { livePage, MOCK, newCreator, signInAs } from './live-page';

// Paid orders for tests of what comes after a sale, made on the stand-in
// Buildbase as the sites Worker makes them, without walking a buy page.

const ORG_KEY = '000000000000000000000e2e:e2e-not-a-key';

/** Asks the stand-in Buildbase, with the made-up org key. */
export async function ask(
  request: APIRequestContext,
  path: string,
  data: object
) {
  const answer = await request.post(`${MOCK}${path}`, {
    headers: { authorization: `Bearer ${ORG_KEY}` },
    data,
  });
  expect(answer.ok(), `${path}: ${answer.status()}`).toBe(true);
  return answer.json();
}

/** A live page of a new creator, signed in, with one download on sale. */
export async function sellingPage(page: Page, request: APIRequestContext) {
  const session = newCreator();
  await signInAs(page, session);
  const { id, handle } = await livePage(page, request, 'One sale');
  d1(
    `UPDATE sites SET selling_allowed = 1 WHERE workspace_id = '${id}';
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  await ask(request, '/e2e/seller', { workspaceId: id, state: 'ready' });
  const { item } = (await ask(request, '/e2e/item', {
    workspaceId: id,
    title: 'Test wallpapers',
    amount: 1200,
  })) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  return { id, handle, session, item };
}

/** Buys the page's download as a guest and pays; the order and its token. */
export async function paidOrder(
  page: Page,
  request: APIRequestContext,
  { item }: Awaited<ReturnType<typeof sellingPage>>
) {
  const { order, token } = (await ask(
    request,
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
  )) as { order: { _id: string }; token: string };
  const buyer = await page.context().newPage();
  await buyer.goto(`${MOCK}/item-checkout?order=${order._id}`);
  await buyer.getByRole('button', { name: 'Pay' }).click();
  await buyer.waitForURL(/\/health/);
  await buyer.close();
  return { orderId: order._id, token };
}

/** The screen as it stands, at each width and both themes (layout.spec.ts). */
export async function everyWidth(page: Page, testInfo: TestInfo, name: string) {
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
