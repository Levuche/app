import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, MOCK, newCreator, newHandle, signInAs } from './live-page';
import { WEBSITE } from './website';

// A new Seller terms or fee version (#198) against the stand-in Buildbase
// server and a local D1. A page that sells, agreed to version e2e-1 and live
// with one section on sale, sees "Seller terms change on [date]" on Home for
// version e2e-2, a fee rise still to come (both MADE UP, in e2e/e2e.env).
// Its sheet shows the section's net now; once the stand-in's fee rule is
// bumped to the new one, the net after too. A person presses Agree, once
// for the page, the card goes, and publishing a change still works with
// the section's sale card current. What happens on and after the date is
// for the unit tests, with an injected clock. Start selling (#187) and the
// sale card (#189) aren't built yet, so the page's selling set-up goes
// straight into the stand-in and the database. Every rule, amount and id
// is MADE UP. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** MADE UP: no real price is ever written down. */
const MADE_UP_AMOUNT = 4321;
/**
 * MADE UP: "You get about" for the made-up sale, worked by hand from the
 * stand-in's MADE_UP_FEE_RULES and e2e.env's made-up Stripe estimate
 * (300 bps, no fixed part): now (400 bps) 4321 − 173 − 130 = 4018; raised
 * (800 bps) 4321 − 346 − 130 = 3845. None of these is a real fee.
 */
const NET_NOW = '$40.18';
const NET_RAISED = '$38.45';
/** e2e-2's date, 2099-01-01, as the app writes it. */
const DATE = '1 Jan 2099';
/** The stand-in's 'now' rule, as the app keeps it (fees.ts feeRuleText). */
/** e2e-1's text hash in e2e.env: the stand-in's MADE_UP_SELLER_TERMS. */
const E2E_1_TEXT =
  'bd4cd930be4831ecf7249cb6475f53639e06f0ce947d72b0405d84f90e35ae4f';
const RULE_NOW = '{"percentBps":400,"fixed":[],"minimum":[],"maximum":[]}';
const HASH_NOW =
  '19ab0b85d5c5227f5078688e7d413cd07f0b0ab73a456ebdf1599afdb52122e5';

/** Runs one statement on the app's local D1, as e2e/sites.spec.ts does. */
function d1(sql: string) {
  execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  );
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** The stand-in's user id for a session (e2e/mock-buildbase.mjs). */
const userIdOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

/**
 * A page that sells one made-up product, set up as Start selling and the
 * sale card will leave it: bought, in the pilot, seller ready, account
 * holder recorded, Seller terms e2e-1 agreed with the 'now' fee shown,
 * policies and the contact buyers write to set, and the section's Put on
 * sale press recorded.
 */
async function sellingPage(page: Page, request: APIRequestContext) {
  const session = newCreator();
  await signInAs(page, session);
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Seller terms');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await saved(page);
  }
  for (const [path, data] of [
    ['/e2e/paid', { workspaceId: id }],
    ['/e2e/seller', { workspaceId: id, state: 'ready' }],
  ] as const)
    expect((await request.post(`${MOCK}${path}`, { data })).ok()).toBe(true);
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Made-up guide', amount: MADE_UP_AMOUNT },
  });
  expect(made.ok()).toBe(true);
  const { item } = (await made.json()) as {
    item: {
      _id: string;
      typeKey: string;
      variants: { id: string; prices: { id: string; currency: string }[] }[];
    };
  };
  const variant = item.variants[0];
  const price = variant.prices[0];
  const blockId = randomUUID();
  const props = JSON.stringify({
    title: 'Made-up guide',
    duration: '30 min',
    price: 'Made-up price',
    sell: { itemId: item._id, variantId: variant.id, priceId: price.id },
  });
  const site = `(SELECT s.id FROM sites s JOIN handles h ON h.site_id = s.id
    WHERE h.handle = '${handle}')`;
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT '${blockId}', p.id, 'booking-card', '${props}', 50
     FROM pages p WHERE p.site_id = ${site} AND p.is_home = 1`
  );
  d1(
    `UPDATE sites SET selling_allowed = 1,
       selling_holder = '${userIdOf(session)}',
       legal = '${JSON.stringify({
         terms: 'https://example.com/terms',
         refund: 'https://example.com/refunds',
         privacy: 'https://example.com/privacy',
         contact: { email: 'seller@example.com' },
       })}'
     WHERE id = ${site}`
  );
  // The kill switch on: e2e/selling.spec.ts flips it and leaves it as it
  // found it, so a run side by side can briefly see it off (CI retries).
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  d1(
    `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version,
       text_hash, via, fee_rule_hash, fee_rule)
     VALUES ('${randomUUID()}', ${site}, '${userIdOf(session)}',
       'seller-terms', 'seller-terms', 'e2e-1', '${E2E_1_TEXT}',
       'dashboard', '${HASH_NOW}', '${RULE_NOW}')`
  );
  d1(
    `INSERT INTO sale_confirmations (id, site_id, block_id, item_id,
       variant_id, price_id, amount, currency, type_key, fee_rule_hash,
       terms_version, user_id)
     VALUES ('${randomUUID()}', ${site}, '${blockId}', '${item._id}',
       '${variant.id}', '${price.id}', ${MADE_UP_AMOUNT},
       '${price.currency.toLowerCase()}', '${item.typeKey}', '${HASH_NOW}',
       'e2e-1', '${userIdOf(session)}')`
  );
  return { id, blockId };
}

const publishButton = (page: Page) =>
  page.getByRole('button', { name: 'Publish and put 1 thing on sale' });

test('a new Seller terms and fee version: the Home card, its nets, Agree once, and publishing still works', async ({
  page,
  request,
}) => {
  // Many screens, each checked for accessibility and tooltips: it ran at
  // 24 to 31 s on a phone, at the edge of the 30 s default.
  test.setTimeout(60_000);
  const { id, blockId } = await sellingPage(page, request);

  // Live with the section on sale, under e2e-1.
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-selling-gate]')).toHaveCount(0);
  await publishButton(page).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );

  // Home: e2e-2 is announced and still to come.
  await page.goto(`${APP}/sites/${id}`);
  const card = page.locator('[data-terms-change="e2e-2"]');
  await expect(
    card.getByRole('heading', { name: `Seller terms change on ${DATE}` })
  ).toBeVisible();
  await expect(card.locator('[data-fee-rise]')).toHaveText(
    `From ${DATE}, selling on this page means you agree to the new terms.`
  );
  await card.getByRole('button', { name: 'See what’s changing' }).click();
  const sheet = page.getByRole('dialog', {
    name: `What’s changing on ${DATE}`,
  });
  await expect(sheet.locator('[data-terms-change-line]')).toHaveText([
    'Levuche’s fee on each sale goes up.',
    'The Seller terms change.',
  ]);
  // The stand-in still holds the old rule: today's net, and no Agree yet.
  await expect(sheet.locator(`[data-section-net="${blockId}"]`)).toContainText(
    `You get about ${NET_NOW} now.`
  );
  await expect(sheet.getByRole('button', { name: 'Agree' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The owner sets the new fee in Buildbase: the sheet shows both nets.
  expect(
    (
      await request.post(`${MOCK}/e2e/fee-rule`, {
        data: { workspaceId: id, rule: 'raised' },
      })
    ).ok()
  ).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'See what’s changing' }).click();
  await expect(sheet.locator(`[data-section-net="${blockId}"]`)).toContainText(
    `You get about ${NET_NOW}, from ${DATE} ${NET_RAISED}`
  );
  await expect(
    sheet.getByRole('link', { name: 'Read the new Seller terms' })
  ).toHaveAttribute('href', `${WEBSITE}/seller-terms`);
  await expectNoA11yViolations(page);

  // A person agrees, once for the page.
  await sheet.getByRole('button', { name: 'Agree' }).click();
  await expect(page.locator('[data-terms-outcome]')).toHaveText(
    'Thanks. You agreed to Seller terms version e2e-2 for this page.'
  );
  await expect(page.locator('[data-terms-change]')).toHaveCount(0);

  // A change still publishes, and the section's sale card stays current:
  // no line asks to confirm it again.
  await page.goto(`${APP}/sites/${id}/edit`);
  await page.getByLabel(/^Name \(needed\)$/).fill('Still selling');
  await saved(page);
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-selling-gate]')).toHaveCount(0);
  await expect(page.locator('[data-sale-row]')).toHaveCount(1);
  await publishButton(page).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
});

test('a page that never agreed to the Seller terms sees no card and asks Buildbase nothing', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('No selling');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-terms-change]')).toHaveCount(0);
  const reads = await request.get(`${MOCK}/e2e/reads?workspaceId=${id}`);
  expect(await reads.json()).toEqual([]);
});
