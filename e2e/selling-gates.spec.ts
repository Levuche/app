import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, MOCK, newCreator, newHandle, signInAs } from './live-page';

// The selling publish checks (#192) against the stand-in Buildbase server
// and a local D1. Most important: a page of free sections publishes exactly
// as before, with no selling line and no Buildbase selling read
// (levuche-selling rule 14). Then a page that sells: the publish screen and
// the editor's Publish sheet list its Needs a fix lines, each with one fix,
// publishSite refuses it even from a form opened before it sold, and when
// Buildbase can't answer nothing publishes. The all-clear summary waits for
// Start selling (#187), which records the account holder and the Seller
// terms: the unit tests cover it. Every amount here is made up. Skipped on
// a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** Made up: no real price is ever written down. */
const MADE_UP_AMOUNT = 4321;

const REFUSED =
  'Nothing was published. Fix what’s listed under Needs a fix, then publish.';
const CANT_CHECK = 'Can’t check selling right now, try again';

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** A page with only its profile left, bought: ready to publish. */
async function readyPage(page: Page, request: APIRequestContext) {
  await signInAs(page, newCreator());
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Selling checks');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await saved(page);
  }
  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
  return { id, handle };
}

/** Seller and item reads the app made for the page, in the stand-in. */
async function sellingReads(request: APIRequestContext, id: string) {
  const answer = await request.get(`${MOCK}/e2e/reads?workspaceId=${id}`);
  expect(answer.ok()).toBe(true);
  return (await answer.json()) as { kind: string }[];
}

/**
 * Puts a Featured product that sells a made-up download on the page's home, as
 * the sale card (#189) will save it: straight into the draft, since no
 * screen sets a `sell` yet.
 */
async function addSellingSection(
  request: APIRequestContext,
  id: string,
  handle: string
) {
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Made-up guide', amount: MADE_UP_AMOUNT },
  });
  expect(made.ok()).toBe(true);
  const { item } = (await made.json()) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  const props = JSON.stringify({
    title: 'Made-up guide',
    sell: {
      itemId: item._id,
      variantId: item.variants[0].id,
      priceId: item.variants[0].prices[0].id,
    },
  });
  // The kill switch on: a new database has it off, which adds a line of its
  // own ("selling is off") to what's listed. Without this the count below
  // held only when another spec had turned it on first, in the same part of
  // the run.
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT '${randomUUID()}', p.id, 'featured-pack', '${props}', 50
     FROM pages p JOIN handles h ON h.site_id = p.site_id
     WHERE h.handle = '${handle}' AND p.is_home = 1`
  );
  return item._id;
}

test('a page of free sections publishes exactly as before', async ({
  page,
  request,
}) => {
  const { id } = await readyPage(page, request);

  // The editor's Publish sheet: the usual form, no selling at all.
  // No selling banner above the page.
  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(page.locator('[data-selling-banner]')).toHaveCount(0);
  await page.locator('[data-open-publish]').click();
  const sheet = page.getByRole('dialog', { name: 'Publish your page' });
  await expect(
    sheet.getByRole('button', { name: 'Publish', exact: true })
  ).toBeVisible();
  for (const marker of [
    '[data-selling-gate]',
    '[data-selling-summary]',
    '[data-selling-cant-check]',
    '[data-payouts-paused]',
    'input[name="sellingSeen"]',
  ])
    await expect(sheet.locator(marker)).toHaveCount(0);
  await page.keyboard.press('Escape');

  // The publish screen: the same, and it publishes.
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(
    page.getByRole('heading', { name: 'Your draft', level: 2 })
  ).toBeVisible();
  for (const marker of [
    '[data-selling-gate]',
    '[data-selling-summary]',
    '[data-selling-cant-check]',
    '[data-payouts-paused]',
    'input[name="sellingSeen"]',
  ])
    await expect(page.locator(marker)).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );

  // Nothing asked Buildbase about selling.
  expect(await sellingReads(request, id)).toEqual([]);
});

test('an old draft with a section Levuche doesn’t offer: removed, then it publishes', async ({
  page,
  request,
}) => {
  const { id, handle } = await readyPage(page, request);
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT '${randomUUID()}', p.id, 'review-summary', '{}', 50
     FROM pages p JOIN handles h ON h.site_id = p.site_id
     WHERE h.handle = '${handle}' AND p.is_home = 1`
  );

  await page.goto(`${APP}/sites/${id}/publish`);
  const gate = page.locator('[data-selling-gate="not-offered"]');
  await expect(gate).toContainText(
    'Reviews: this section isn’t offered. Remove it to publish your page.'
  );
  await expect(
    page.getByRole('button', { name: 'Publish', exact: true })
  ).toHaveCount(0);

  // Its fix opens the section in the editor, where it can be removed.
  await gate.getByRole('link', { name: 'Open the section' }).click();
  await expect(page.locator('[data-section-not-offered]')).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Remove Reviews' }).click();
  await saved(page);
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-selling-gate]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
});

test('no section packs are sold: no row in Settings, though Buildbase lists them (#660)', async ({
  page,
  request,
}) => {
  const { id } = await readyPage(page, request);
  await page.goto(`${APP}/sites/${id}/settings?open=packs#packs`);
  await expect(page.locator('[data-setting-row="payment"]')).toBeVisible();
  await expect(page.locator('[data-setting-row="packs"]')).toHaveCount(0);
  await expect(page.getByText('Section packs')).toHaveCount(0);
});

test('a page that sells lists what needs a fix, each with one fix, and the server refuses it', async ({
  page,
  request,
}) => {
  const { id, handle } = await readyPage(page, request);

  // The publish screen opened while the page was free...
  await page.goto(`${APP}/sites/${id}/publish`);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeVisible();

  // ...then a section that sells is added: the form sent from that
  // screen is checked again on the server, and refused.
  const itemId = await addSellingSection(request, id, handle);
  await publish.click();
  await page.waitForURL(/[?&]done=selling-/);
  await expect(page.getByRole('status').first()).toHaveText(REFUSED);
  await expect(page.getByText('Version 1 is live.')).toHaveCount(0);
  expect(
    (await sellingReads(request, id)).map((read) => read.kind).sort()
  ).toEqual(expect.arrayContaining(['item', 'seller']));

  // What's listed: no seller yet, the Seller terms, the policies and the
  // contact buyers write to, then the section's sale card under the
  // section's name (#1037). Page-wide lines first, in the gate table's order.
  await expect(
    page.getByRole('heading', { name: 'Needs a fix', level: 2 })
  ).toBeVisible();
  const gates = page.locator('[data-selling-gate]');
  await expect(gates).toHaveCount(5);
  expect(
    await gates.evaluateAll((lines) =>
      lines.map((line) => line.getAttribute('data-selling-gate'))
    )
  ).toEqual([
    'seller-not-ready',
    'terms-stale',
    'policies-missing',
    'seller-contact-missing',
    'section-unconfirmed',
  ]);
  await expect(page.locator('[data-selling-group]')).toHaveCount(2);
  for (const line of await gates.all())
    await expect(line.locator('a, button')).toHaveCount(1);
  await expect(publish).toHaveCount(0);
  await expectNoA11yViolations(page);

  await expect(
    page.locator('[data-selling-gate="section-unconfirmed"]')
  ).toContainText('confirm the sale details.');
  // Start selling (#187) is where the seller and the Seller terms are set up.
  await expect(
    page
      .locator('[data-selling-gate="seller-not-ready"]')
      .getByRole('link', { name: 'Start selling' })
  ).toHaveAttribute('href', `/sites/${id}/selling/setup`);
  await page
    .locator('[data-selling-gate="policies-missing"]')
    .getByRole('link', { name: 'Write them' })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/sites/${id}/settings\\?open=policies#policies$`)
  );

  // The editor's Publish sheet lists the same lines; a section's fix
  // opens the section in place. Above the page, one selling banner counts
  // them and opens that list (#1037).
  await page.goto(`${APP}/sites/${id}/edit`);
  const banner = page.locator('[data-selling-banner]');
  await expect(banner).toHaveCount(1);
  await expect(banner).toContainText('5 things to fix before this sells');
  await banner.locator('[data-selling-banner-open]').click();
  const sheet = page.getByRole('dialog', { name: 'Publish your page' });
  await expect(sheet.locator('[data-selling-gate]')).toHaveCount(5);
  await expect(
    sheet.getByRole('button', { name: 'Publish', exact: true })
  ).toHaveCount(0);
  await sheet
    .locator('[data-selling-gate="section-unconfirmed"]')
    .getByRole('button', { name: 'Open the section' })
    .click();
  await expect(sheet).toBeHidden();

  // A download whose file is still a draft gives buyers nothing (#357):
  // its line sends the creator to Settings > Selling's Products tab.
  expect(
    (
      await request.post(`${MOCK}/e2e/item`, {
        data: { id: itemId, content: 'draft-file' },
      })
    ).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}/publish`);
  const empty = page.locator('[data-selling-gate="product-empty"]');
  await expect(empty).toContainText('has nothing for buyers to get yet.');
  await expect(
    empty.getByRole('link', { name: 'Open your products' })
  ).toHaveAttribute('href', `/sites/${id}/selling/products`);
  await expect(
    page.locator('[data-selling-gate="section-unconfirmed"]')
  ).toHaveCount(0);
  expect((await sellingReads(request, id)).map((read) => read.kind)).toEqual(
    expect.arrayContaining(['contents', 'releases'])
  );
});

test('when Buildbase can’t answer, nothing publishes', async ({
  page,
  request,
}) => {
  const { id, handle } = await readyPage(page, request);
  await addSellingSection(request, id, handle);
  const off = (on: boolean) =>
    request.post(`${MOCK}/e2e/selling-off`, {
      data: { off: on, workspaceId: id },
    });
  expect((await off(true)).ok()).toBe(true);
  try {
    await page.goto(`${APP}/sites/${id}/publish`);
    const alert = page.locator('[data-selling-cant-check]');
    await expect(alert).toContainText(CANT_CHECK);
    await expect(
      page.getByRole('button', { name: 'Publish', exact: true })
    ).toHaveCount(0);
    await expectNoA11yViolations(page);

    await page.goto(`${APP}/sites/${id}/edit`);
    await page.locator('[data-open-publish]').click();
    const sheet = page.getByRole('dialog', { name: 'Publish your page' });
    await expect(sheet.locator('[data-selling-cant-check]')).toContainText(
      CANT_CHECK
    );
  } finally {
    await off(false);
  }
  // Answering again, the checks list what needs a fix instead.
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-selling-cant-check]')).toHaveCount(0);
  await expect(page.locator('[data-selling-gate]').first()).toBeVisible();
});

/**
 * A free page published as version 1, then two versions written straight
 * into D1: version 2 the same free page, version 3 the same plus a section
 * that sells, as a page that once sold would hold. Version 1 stays live.
 */
async function sellingVersion(
  page: Page,
  request: APIRequestContext
): Promise<{ id: string }> {
  const { id, handle } = await readyPage(page, request);
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  const made = await request.post(`${MOCK}/e2e/item`, {
    data: { workspaceId: id, title: 'Made-up guide', amount: MADE_UP_AMOUNT },
  });
  expect(made.ok()).toBe(true);
  const { item } = (await made.json()) as {
    item: { _id: string; variants: { id: string; prices: { id: string }[] }[] };
  };
  const block = JSON.stringify({
    id: randomUUID(),
    type: 'featured-pack',
    props: {
      title: 'Made-up guide',
      sell: {
        itemId: item._id,
        variantId: item.variants[0].id,
        priceId: item.variants[0].prices[0].id,
      },
    },
  });
  for (const [number, snapshot] of [
    [2, 'v.snapshot'],
    [3, `json_insert(v.snapshot, '$.pages[0].blocks[#]', json('${block}'))`],
  ] as const)
    d1(
      `INSERT INTO versions (site_id, number, snapshot, note, published_by, ui_version)
       SELECT v.site_id, ${number}, ${snapshot}, NULL, v.published_by, v.ui_version
       FROM versions v JOIN handles h ON h.site_id = v.site_id
       WHERE h.handle = '${handle}' AND v.number = 1`
    );
  return { id };
}

test('rollback runs the publish checks: a version that sells needs them to pass', async ({
  page,
  request,
}) => {
  const { id } = await sellingVersion(page, request);
  await page.goto(`${APP}/sites/${id}/settings?open=versions`);
  await page
    .getByRole('button', { name: 'Go back to this one, version 3' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'That version didn’t go live: it has sections that need a fix first. Publish your draft instead.'
  );
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await expect(page.locator('[data-version="3"]')).not.toContainText('Live');
  await expectNoA11yViolations(page);

  // A free version still goes live as before.
  await page
    .getByRole('button', { name: 'Go back to this one, version 2' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live again.'
  );
});

test('rollback to a version that sells waits when Buildbase can’t answer', async ({
  page,
  request,
}) => {
  const { id } = await sellingVersion(page, request);
  const off = (on: boolean) =>
    request.post(`${MOCK}/e2e/selling-off`, {
      data: { off: on, workspaceId: id },
    });
  expect((await off(true)).ok()).toBe(true);
  try {
    await page.goto(`${APP}/sites/${id}/settings?open=versions`);
    await page
      .getByRole('button', { name: 'Go back to this one, version 3' })
      .click();
    await expect(page.getByRole('status').first()).toHaveText(
      'We couldn’t check that version just now, so it didn’t go live. Try again in a moment.'
    );
    await expect(page.locator('[data-version="1"]')).toContainText('Live');
  } finally {
    await off(false);
  }
});
