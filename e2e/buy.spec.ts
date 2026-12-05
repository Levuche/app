import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { livePage, MOCK, newCreator, signInAs, SITES } from './live-page';

// Buying from a creator page, in Chromium, Firefox and WebKit (the buy-*
// projects in playwright.config.ts, #185). The first test is the round
// trip at the stand-in Buildbase: a guest checkout, its checkout page
// (standing in for Stripe's), and the way back to the page with the order
// paid. The second is the page's own /buy summary (#190) on the sites
// Worker: the form, the 303 to the allowed checkout address, and the
// states when the price changes or the seller is paused. Skipped on a
// deployed preview.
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

/** Runs one statement on the app's local D1 and answers its rows. */
function d1(sql: string) {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  ).toString();
  return (JSON.parse(out.slice(out.indexOf('['))) as { results: Record<string, unknown>[] }[])[0]
    .results;
}

const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`;

/**
 * Makes the live page sell `itemId` from a new section, as a publish with
 * the sale card's press (#187, #189) will: a confirmation, a version 2 with
 * the section and the creator's policies, its pin, the page in the pilot
 * and the kill switch on. Straight into D1, since no screen does all of
 * this yet. Answers the section's id.
 */
function sellFromLivePage(workspaceId: string, itemId: string, sellerRef: string) {
  const [site] = d1(
    `SELECT s.id AS id, v.snapshot AS snapshot FROM sites s
     JOIN versions v ON v.site_id = s.id AND v.number = s.live_version
     WHERE s.workspace_id = ${quoted(workspaceId)}`
  ) as { id: string; snapshot: string }[];
  const blockId = randomUUID();
  const confirmationId = randomUUID();
  const legal = {
    terms: 'https://example.com/terms',
    refund: 'https://example.com/refunds',
    privacy: 'https://example.com/privacy',
  };
  const snapshot = JSON.parse(site.snapshot) as {
    pages: { path: string; blocks: unknown[] }[];
    legal?: unknown;
  };
  const home =
    snapshot.pages.find((one) => one.path === '') ?? snapshot.pages[0];
  home.blocks.push({
    id: blockId,
    type: 'featured-pack',
    props: {
      title: 'Test wallpapers',
      sell: { itemId, variantId: 'default', priceId: `usd-${MADE_UP_AMOUNT}` },
    },
  });
  snapshot.legal = legal;
  d1(
    `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
     VALUES (${quoted(confirmationId)}, ${quoted(site.id)}, ${quoted(blockId)},
       ${quoted(itemId)}, 'default', 'usd-${MADE_UP_AMOUNT}', ${MADE_UP_AMOUNT},
       'usd', 'download', '${'f'.repeat(64)}', 'made-up-1', 'e2e')`
  );
  d1(
    `INSERT INTO versions (site_id, number, snapshot, published_by)
     VALUES (${quoted(site.id)}, 2, ${quoted(JSON.stringify(snapshot))}, 'e2e')`
  );
  d1(
    `INSERT INTO version_sales (site_id, version, confirmation_id)
     VALUES (${quoted(site.id)}, 2, ${quoted(confirmationId)})`
  );
  d1(
    `UPDATE sites SET live_version = 2, selling_allowed = 1,
       seller_ref = ${quoted(sellerRef)}, legal = ${quoted(JSON.stringify(legal))}
     WHERE id = ${quoted(site.id)}`
  );
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  return blockId;
}

/** Made up: no real price is ever written down. */
const MADE_UP_AMOUNT = 1200;

test('a visitor buys from the page’s own /buy summary (#190)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Buy in every browser');
  const seller = await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'ready' },
  });
  expect(seller.ok()).toBe(true);
  const { seller: account } = (await seller.json()) as {
    seller: { _id: string };
  };
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Test wallpapers', amount: MADE_UP_AMOUNT },
  });
  const { id: itemId } = (await made.json()) as { id: string };
  const blockId = sellFromLivePage(id, itemId, account._id);

  const checkouts = async () =>
    (
      (await (
        await request.get(`${MOCK}/e2e/calls?workspaceId=${id}`)
      ).json()) as { kind: string }[]
    ).filter((call) => call.kind === 'checkout').length;

  // A visitor with no account, on the live page. Live pages draw selling
  // sections only once the Featured product lands (#188): press its Buy
  // when it's there, else go to the section's /buy address as Buy would.
  await page.context().clearCookies();
  const pageUrl = `${SITES}/${handle}`;
  const buyUrl = `${pageUrl}/buy/${blockId}`;
  await page.goto(pageUrl);
  const buy = page.locator(`a[href$="/buy/${blockId}"]`);
  if (await buy.count()) await buy.first().click();
  else await page.goto(buyUrl);
  await expect(page).toHaveURL(buyUrl);

  // The summary: the product, its price, who sells it, their policies.
  await expect(
    page.getByRole('heading', { name: 'Test wallpapers', level: 1 })
  ).toBeVisible();
  await expect(page.getByText('Sold by Test seller')).toBeVisible();
  await expect(page.locator('[data-price]')).toHaveText('$12.00');
  for (const [name, href] of [
    ['Terms', 'https://example.com/terms'],
    ['Refund policy', 'https://example.com/refunds'],
    ['Privacy policy', 'https://example.com/privacy'],
  ])
    await expect(
      page.getByRole('link', { name, exact: true }).first()
    ).toHaveAttribute('href', href);
  await expectNoA11yViolations(page);

  // Continue goes (303) to the stand-in's checkout page, for this price.
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Email').fill('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(/^http:\/\/localhost:3101\/item-checkout\?/);
  await expect(
    page.getByRole('heading', { name: 'Pay 12.00 USD' })
  ).toBeVisible();
  expect(await checkouts()).toBe(1);

  // The price changes after the press: not on sale, and nothing asked.
  await request.post(`${MOCK}/e2e/item`, {
    data: { id: itemId, amount: MADE_UP_AMOUNT + 300 },
  });
  await page.goto(buyUrl);
  await expect(page.getByText('Not on sale right now.')).toBeVisible();
  await expect(page.locator('[data-price]')).toHaveCount(0);
  expect(await checkouts()).toBe(1);

  // Back at the confirmed price, but the seller is paused: the summary
  // still shows, and Continue answers not taking orders at once.
  await request.post(`${MOCK}/e2e/item`, {
    data: { id: itemId, amount: MADE_UP_AMOUNT },
  });
  await page.goto(buyUrl);
  await expect(page.locator('[data-price]')).toHaveText('$12.00');
  await request.post(`${MOCK}/e2e/seller`, {
    data: { workspaceId: id, state: 'paused' },
  });
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByLabel('Email').fill('buyer@example.com');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page).toHaveURL(buyUrl);
  await expect(page.getByText('Not taking orders right now.')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Back to the page' })
  ).toHaveAttribute('href', `/${handle}/`);
  expect(await checkouts()).toBe(1);
});
