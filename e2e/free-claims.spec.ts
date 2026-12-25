import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { livePage, MOCK, newCreator, signInAs, SITES } from './live-page';
import { WEBSITE } from './website';

// Free claims (#365), on a desktop and a phone: the owner adds a Free
// download, picks a free product from the stand-in Buildbase and puts it
// on sale; on the live page a visitor presses Get it free, gives an email
// and sees "Check your email" (the link is never on screen, #343 3.a),
// then opens the receipt link the stand-in would mail and downloads. With
// JavaScript off the claim is a plain form. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/**
 * Publishes the Free download as it was put on sale: version 2 is version
 * 1 with the section, pinned to the press. Made in the database, since
 * publishing a page that sells needs Seller terms and payments that no
 * test agrees to (as e2e/buy.spec.ts's onSale).
 */
function publishClaim(workspaceId: string, itemId: string) {
  const site = `(SELECT id FROM sites WHERE workspace_id = '${workspaceId}')`;
  const [press] = d1(
    `SELECT id, block_id AS blockId, variant_id AS variantId,
       price_id AS priceId, price_mode AS priceMode, amount
       FROM sale_confirmations WHERE site_id = ${site}
       ORDER BY rowid DESC LIMIT 1`
  ) as {
    id: string;
    blockId: string;
    variantId: string;
    priceId: string;
    priceMode: string;
    amount: number;
  }[];
  // A free press is kept as a fixed 0 (sale_confirmations takes fixed or
  // pwyw), and read back as free.
  expect([press.priceMode, press.amount]).toEqual(['fixed', 0]);
  const block = JSON.stringify({
    id: press.blockId,
    type: 'lead-magnet',
    props: {
      title: 'Free glaze chart',
      sell: { itemId, variantId: press.variantId, priceId: press.priceId },
    },
  });
  const legal = JSON.stringify({
    contact: { email: 'seller@example.com', address: '1 Test Street' },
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
     INSERT INTO version_sales (site_id, version, confirmation_id)
       VALUES (${site}, 2, '${press.id}');
     UPDATE sites SET live_version = 2, selling_allowed = 1
       WHERE id = ${site};
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return press.blockId;
}

/** The owner adds a Free download, picks the free product, puts it on sale. */
async function freeOnSale(
  page: Page,
  request: Parameters<typeof livePage>[1],
  name: string
) {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, name);
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  // amount 0 makes the stand-in's price free.
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Free glaze chart', amount: 0 },
  });
  const { id: itemId } = (await made.json()) as { id: string };

  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  const free = sheet.locator('[data-section="lead-magnet"]');
  await expect(free).toContainText('Free download');
  await free.click();
  await expect(sheet).toBeHidden();
  await saved(page);

  const panel = page.locator('button[aria-controls^="section-"]', {
    hasText: 'Free download',
  });
  if ((await panel.getAttribute('aria-expanded')) !== 'true')
    await panel.click();
  await page
    .getByLabel('Product', { exact: true })
    .selectOption({ label: 'Free glaze chart · Free' });
  await saved(page);

  // The card: free, no fee, the free downloads part of the Seller terms.
  const card = page.locator('[data-sale-card]');
  await expect(card).toHaveAttribute('data-sale-card', 'ready');
  await expect(card).toContainText('Free. No fee.');
  await expect(card).not.toContainText(/subscri/i);
  await expect(
    card.getByRole('link', { name: 'Creator rules' })
  ).toHaveAttribute('href', `${WEBSITE}/seller-terms#free`);
  // Axe on the card itself: the editor's own pages are checked by their
  // specs, and its preview frame can be mid-load here.
  await expectNoA11yViolations(page, '[data-sale-card]');
  await card.getByLabel('I confirm the above').check();
  await card.getByRole('button', { name: 'Put on sale' }).click();
  await expect(card).toHaveAttribute('data-sale-card', 'confirmed');

  const blockId = publishClaim(id, itemId);
  return { id, handle, blockId };
}

test('a visitor claims a free download and gets it by email', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { id, handle, blockId } = await freeOnSale(page, request, 'Free gift');
  const pageUrl = `${SITES}/${handle}`;

  // A visitor sees Get it free, with no price, and it opens the claim page.
  await page.context().clearCookies();
  await page.goto(pageUrl);
  const getIt = page.locator(`a[href$="/buy/${blockId}"]`).first();
  await expect(getIt).toHaveText(/Get it free/);
  await getIt.click();
  await expect(page).toHaveURL(`${pageUrl}/buy/${blockId}`);
  const main = page.locator('main');
  await expect(main).toContainText('Free glaze chart');
  await expect(main).toContainText('Sold by Test seller');
  await expect(main).not.toContainText('$');
  // No marketing box: the claim gives the download and nothing more.
  await expect(main.getByRole('checkbox')).toHaveCount(0);
  // The hidden field a person never fills is out of sight: in a box hidden
  // from screen readers, no bigger than a pixel, and skipped by Tab.
  const trap = main.locator(
    '[data-honeypot][aria-hidden="true"] input[name="website"]'
  );
  await expect(trap).toHaveCount(1);
  await expect(trap).toHaveAttribute('tabindex', '-1');
  const box = await main.locator('[data-honeypot]').boundingBox();
  expect(box === null || (box.width <= 1 && box.height <= 1)).toBe(true);
  await expectNoA11yViolations(page);

  await page.getByLabel('Your email').fill('claimer@example.com');
  await page.getByLabel('Your name').fill('Test Claimer');
  await page.getByRole('button', { name: 'Get it free' }).click();

  // Check your email, with no order link or token on screen.
  await expect(page).toHaveURL(`${pageUrl}/buy/${blockId}?claimed=1`);
  await expect(
    page.getByRole('heading', { name: 'Check your email' })
  ).toBeVisible();
  await expect(main).not.toContainText('token');
  await expect(page.locator('a[href*="token="]')).toHaveCount(0);
  // Sold by the same name as the claim form (#1280), not the page's.
  await expect(main).toContainText('Sold by Test seller');
  await expectNoA11yViolations(page);

  // The receipt Buildbase mails links the order page; it has the download.
  const receipts = (await (
    await request.get(`${MOCK}/e2e/receipts?workspaceId=${id}`)
  ).json()) as { orderId: string; link: string }[];
  expect(receipts).toHaveLength(1);
  await page.goto(receipts[0].link);
  await expect(main).toContainText('Free glaze chart');
  const download = page.getByRole('link', { name: /^Download / }).first();
  await expect(download).toBeVisible();
  const file = await request.get(
    new URL((await download.getAttribute('href'))!, page.url()).href,
    { maxRedirects: 0 }
  );
  expect(file.status()).toBe(303);
  await expectNoA11yViolations(page);

  // The same email claiming again is told it already has it.
  await page.goto(`${pageUrl}/buy/${blockId}`);
  await page.getByLabel('Your email').fill('claimer@example.com');
  await page.getByLabel('Your name').fill('Test Claimer');
  await page.getByRole('button', { name: 'Get it free' }).click();
  await expect(main).toContainText('You’ve already claimed this');
});

test('with JavaScript off, a free download is still claimed as a plain form', async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { handle, blockId } = await freeOnSale(page, request, 'Free no script');
  const pageUrl = `${SITES}/${handle}`;
  const plain = await browser.newContext({ javaScriptEnabled: false });
  try {
    const visitor = await plain.newPage();
    await visitor.goto(pageUrl);
    const getIt = visitor.locator(`a[href$="/buy/${blockId}"]`).first();
    await expect(getIt).toBeVisible();
    await getIt.click();
    await visitor.getByLabel('Your email').fill('plain@example.com');
    await visitor.getByLabel('Your name').fill('Plain Claimer');
    await visitor.getByRole('button', { name: 'Get it free' }).click();
    await expect(
      visitor.getByRole('heading', { name: 'Check your email' })
    ).toBeVisible();
  } finally {
    await plain.close();
  }
});

test('a buyer signs in with an emailed link and finds what they got', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const { handle, blockId } = await freeOnSale(page, request, 'Free account');
  const pageUrl = `${SITES}/${handle}`;
  const email = `buyer-${handle}@example.com`;
  await page.context().clearCookies();
  await page.goto(`${pageUrl}/buy/${blockId}`);
  await page.getByLabel('Your email').fill(email);
  await page.getByLabel('Your name').fill('Test Buyer');
  await page.getByRole('button', { name: 'Get it free' }).click();
  await expect(
    page.getByRole('heading', { name: 'Check your email' })
  ).toBeVisible();

  // From the page's footer, to the email box.
  await page.goto(pageUrl);
  // A page's own links are written with its public address, which has no port
  // here: followed by their path.
  const follow = async (name: string) => {
    const link = page.getByRole('link', { name, exact: true });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute('href'))!;
    await page.goto(`${SITES}${new URL(href, page.url()).pathname}`);
  };
  await follow('Your purchases');
  await expect(page).toHaveURL(`${pageUrl}/access`);
  await expectNoA11yViolations(page);
  await page.getByLabel('Your email').fill(email);
  await page.getByRole('button', { name: 'Email me a link' }).click();
  const main = page.locator('main');
  await expect(main).toContainText('If you bought here');
  await expectNoA11yViolations(page);

  // The link the stand-in was asked to email: opened, then Continue.
  let path = '';
  await expect
    .poll(async () => {
      const sent = (await (await request.get(`${MOCK}/e2e/emails`)).json()) as {
        to: { email: string };
        text?: string;
        category?: string;
      }[];
      // Sent as sign-in mail, so its link isn't click-tracked.
      const mail = sent.find(
        (one) =>
          one.to.email === email &&
          one.category === 'auth' &&
          one.text?.includes('/access/')
      );
      path = /\/[\w-]+\/access\/[0-9a-f]+/.exec(mail?.text ?? '')?.[0] ?? '';
      return path;
    })
    .toContain(`/${handle}/access/`);
  await page.goto(`${SITES}${path}`);
  await expect(main).toContainText(email);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect(page).toHaveURL(`${pageUrl}/account`);
  await expect(main.locator('[data-purchase="download"]')).toHaveCount(1);
  await expect(main).toContainText('Free glaze chart');
  await expectNoA11yViolations(page);
  await main.getByRole('link', { name: /^Get your files/ }).click();
  await expect(
    page.getByRole('link', { name: /^Download / }).first()
  ).toBeVisible();

  // Signed out, the account asks again, and the link is used up.
  await follow('See everything you bought here');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(`${pageUrl}/access`);
  await page.goto(`${pageUrl}/account`);
  await expect(page).toHaveURL(`${pageUrl}/access`);
  await page.goto(`${SITES}${path}`);
  await expect(main).toContainText('doesn’t work any more');
});
