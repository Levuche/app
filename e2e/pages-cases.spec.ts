import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { signedEvent } from './billing-event';
import { expectCleanLayout } from './layout';
import {
  APP,
  draftPage,
  livePage,
  MOCK,
  newCreator,
  setRole,
  signInAs,
  SITES,
  teamPage,
} from './live-page';
import {
  addPage,
  card,
  option,
  pictures,
  seedPages,
  strip,
} from './site-pages';

// Every way a site goes from one page to several (#6), and back: what it
// costs in each order, what a refund takes away, who may buy, the most
// pages a site holds, and the three menus. e2e/pages.spec.ts has the strip
// itself. Against the stand-in Buildbase, whose add-ons are $9 (`site`),
// $29 (`site` and `pages`) and $20 (`pages`); it sells any of them to
// anyone, so only the app keeps the wrong one from being offered. Skipped on
// a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server, a local database and the sites Worker'
);

const buyBox = (page: Page) => page.locator('[data-buy]');
const buyButtons = (page: Page) =>
  page.getByRole('button', { name: /^Buy for/ });
const publishButton = (page: Page) =>
  page.getByRole('button', { name: 'Publish', exact: true });
const said = (page: Page) => page.getByRole('status').first();

const openPublish = (page: Page, id: string) =>
  page.goto(`${APP}/sites/${id}/publish`);
const openEditor = (page: Page, id: string) =>
  page.goto(`${APP}/sites/${id}/edit`);

/** The one price the Publish screen asks for, and no way round it. */
async function offersOnly(page: Page, id: string, price: string) {
  await openPublish(page, id);
  await expect(buyButtons(page)).toHaveText([`Buy for ${price}`]);
  await expect(buyBox(page)).toContainText(`${price}, paid once`);
  await expect(publishButton(page)).toHaveCount(0);
}

/** Presses Buy, pays on the checkout page and comes back. */
async function payFor(page: Page, id: string, price: string) {
  await page.getByRole('button', { name: `Buy for ${price}` }).click();
  await expect(
    page.getByRole('heading', { name: `Pay ${price}.00` })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?done=paid`));
  await expect(said(page)).toHaveText(
    'Thanks, your page is bought. Publish it whenever you’re ready.'
  );
  await expect(buyBox(page)).toHaveCount(0);
}

async function publish(page: Page, id: string, version: number) {
  await openPublish(page, id);
  await publishButton(page).click();
  await expect(said(page)).toHaveText(`Version ${version} is live.`);
}

/** What a visitor gets at each address of the site. */
async function visitorsGet(
  request: APIRequestContext,
  handle: string,
  statuses: Record<string, number>
) {
  for (const [path, status] of Object.entries(statuses))
    expect(
      (await request.get(`${SITES}/${handle}${path}`)).status(),
      `${path || 'Home'}`
    ).toBe(status);
}

const holds = async (
  request: APIRequestContext,
  workspaceId: string,
  feature: 'site' | 'pages',
  held: boolean
) =>
  expect(
    (
      await request.post(`${MOCK}/e2e/${held ? 'paid' : 'unpaid'}`, {
        data: { workspaceId, feature },
      })
    ).ok()
  ).toBe(true);

/** Buildbase takes an add-on back, and tells the app so. */
async function refund(
  request: APIRequestContext,
  workspaceId: string,
  offerSlug: string,
  features: ('site' | 'pages')[]
) {
  for (const feature of features)
    await holds(request, workspaceId, feature, false);
  const event = signedEvent('addon.revoked', {
    workspaceId,
    subject: { type: 'workspace', id: workspaceId },
    grantIds: [`grant-${offerSlug}`],
    reason: 'refunded',
    offerSlug,
  });
  const answer = await request.post(`${APP}/api/webhooks/buildbase`, {
    data: event.body,
    headers: event.headers,
  });
  expect(answer.status()).toBe(200);
  return ((await answer.json()) as { outcome: string }).outcome;
}

test('$9 first, then more pages: $20 is all that’s asked, once', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await draftPage(page, 'One then many');

  // One page, bought for $9 and live.
  await offersOnly(page, id, '$9');
  await payFor(page, id, '$9');
  await publish(page, id, 1);

  // A second page says what it will cost before it's added.
  await openEditor(page, id);
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  await expect(page.locator('[data-pages-cost]')).toHaveText(
    'Adding pages is free. Going live with several costs $20, paid once, when you publish.'
  );
  await page.keyboard.press('Escape');
  await addPage(page, 'Shop');
  await visitorsGet(request, handle, { '': 200, '/shop': 404 });

  // The $20 difference, never the $29 it would pay again for its page with.
  await offersOnly(page, id, '$20');
  await expect(buyBox(page)).toContainText(
    'Your site has 2 pages, and you’ve bought one.'
  );
  await expectNoA11yViolations(page);

  // Leaving the checkout buys nothing, and what's live stays as it was.
  await page.getByRole('button', { name: 'Buy for $20' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $20.00' })).toBeVisible();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(said(page)).toHaveText(
    'You didn’t finish paying, so nothing was charged.'
  );
  await expect(publishButton(page)).toHaveCount(0);
  await visitorsGet(request, handle, { '': 200, '/shop': 404 });

  // Bought in one tab, a second one still showing the price can't pay again.
  const stale = await page.context().newPage();
  await offersOnly(stale, id, '$20');
  await openPublish(page, id);
  await payFor(page, id, '$20');
  await stale.getByRole('button', { name: 'Buy for $20' }).click();
  await expect(stale).toHaveURL(/\/publish\?done=already-paid$/);
  await expect(said(stale)).toContainText('so nothing was charged');
  await stale.close();

  await publish(page, id, 2);
  await visitorsGet(request, handle, { '': 200, '/shop': 200 });

  // The next page is free to add and to publish.
  await openEditor(page, id);
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  await expect(page.getByRole('dialog', { name: 'Add a page' })).toBeVisible();
  await expect(page.locator('[data-pages-cost]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await addPage(page, 'About');
  await openPublish(page, id);
  await expect(buyBox(page)).toHaveCount(0);
  await publish(page, id, 3);
  await visitorsGet(request, handle, { '/shop': 200, '/about': 200 });
});

test('a new site is asked $29 for several pages and $9 for one, as its draft stands', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await draftPage(page, 'Many at once');
  await openEditor(page, id);
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  await expect(page.locator('[data-pages-cost]')).toContainText(
    'costs $29, paid once'
  );
  await page.keyboard.press('Escape');
  await addPage(page, 'Shop');
  // Hidden from the menu or not, it's a page visitors could open.
  await expect(card(page, 'Shop')).toContainText('Hidden');
  await offersOnly(page, id, '$29');

  // With the second page off again, one page's price; back on, $29.
  await openEditor(page, id);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toBeVisible();
  await offersOnly(page, id, '$9');
  await openEditor(page, id);
  await page.getByRole('button', { name: 'Put back Shop' }).click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await offersOnly(page, id, '$29');

  // While Buildbase can't say what's bought, nothing is sold.
  const known = async (value: boolean) =>
    expect(
      (
        await request.post(`${MOCK}/e2e/entitlement`, {
          data: { workspaceId: id, known: value },
        })
      ).ok()
    ).toBe(true);
  await known(false);
  await openPublish(page, id);
  await expect(buyBox(page)).toContainText('We couldn’t check');
  await expect(buyButtons(page)).toHaveCount(0);
  await expect(publishButton(page)).toHaveCount(0);
  await known(true);

  await openPublish(page, id);
  await payFor(page, id, '$29');
  await publish(page, id, 1);
  await visitorsGet(request, handle, { '': 200, '/shop': 200 });
});

test('a $9 site publishes for nothing more once its second page is off', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Changed my mind');
  await openEditor(page, id);
  await page.getByLabel(/^Name \(needed\)$/).fill('Changed my mind twice');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await addPage(page, 'Guide');
  await offersOnly(page, id, '$20');
  await expect(buyBox(page)).toContainText(
    'To go live with Home alone, remove the others first.'
  );
  await openEditor(page, id);
  await card(page, 'Guide').click();
  await expect(card(page, 'Guide')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Guide', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toBeVisible();
  await openPublish(page, id);
  await expect(buyBox(page)).toHaveCount(0);
  await publish(page, id, 2);
  await visitorsGet(request, handle, { '': 200, '/guide': 404 });
  // One page: no menu for visitors, and no menu to pick in the Design tab.
  const html = await (await request.get(`${SITES}/${handle}`)).text();
  expect(html).toContain('Changed my mind twice');
  expect(html).not.toContain('<header data-page-menu');
  await page.goto(`${APP}/sites/${id}/edit?tab=design`);
  await expect(page.locator('[data-design-rows]')).toBeVisible();
  await expect(page.locator('[data-design-menu]')).toHaveCount(0);
});

test('$29 refunded: one page’s price never brings several back', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await draftPage(page, 'Refunded shop');
  await openEditor(page, id);
  await addPage(page, 'Shop');
  await holds(request, id, 'pages', true);
  await publish(page, id, 1);
  await visitorsGet(request, handle, { '': 200, '/shop': 200 });

  // The whole site goes offline with its payment.
  expect(await refund(request, id, 'levuche-pages', ['pages', 'site'])).toBe(
    'offline'
  );
  await visitorsGet(request, handle, { '': 404, '/shop': 404 });
  await offersOnly(page, id, '$29');

  // Only one page bought since: the version with two stays down.
  await holds(request, id, 'site', true);
  await page.goto(`${APP}/sites/${id}`);
  const back = page.getByRole('button', { name: 'Put back online' }).first();
  await back.click();
  await expect(page).toHaveURL(/\/publish\?done=online-needs-pages$/);
  await expect(said(page)).toContainText('Your site is still offline');
  await expect(buyButtons(page)).toHaveText(['Buy for $20']);
  await visitorsGet(request, handle, { '': 404, '/shop': 404 });

  // Home alone is what $9 pays for: published, then back online.
  await openEditor(page, id);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toBeVisible();
  await openPublish(page, id);
  await publishButton(page).click();
  await expect(said(page)).toContainText('Version 2 is ready.');
  await page.goto(`${APP}/sites/${id}`);
  await back.click();
  await expect(page.locator('[data-status="live"]')).toBeVisible();
  await visitorsGet(request, handle, { '': 200, '/shop': 404 });
});

test('$20 refunded: what’s live stays, and the next publish or an older version asks again', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Smaller again');
  await openEditor(page, id);
  await addPage(page, 'Shop');
  await openPublish(page, id);
  await payFor(page, id, '$20');
  await publish(page, id, 2);

  expect(await refund(request, id, 'levuche-more-pages', ['pages'])).toBe(
    'logged'
  );
  await visitorsGet(request, handle, { '': 200, '/shop': 200 });
  await offersOnly(page, id, '$20');

  // The version with one page may go live again; the one with two may not.
  const goBackTo = async (version: number) => {
    await page.goto(`${APP}/sites/${id}/settings?open=versions`);
    await page
      .getByRole('button', {
        name: `Go back to this one, version ${version}`,
      })
      .click();
  };
  await goBackTo(1);
  await expect(said(page)).toHaveText('Version 1 is live again.');
  await visitorsGet(request, handle, { '': 200, '/shop': 404 });
  await goBackTo(2);
  await expect(page).toHaveURL(/\/publish\?done=needs-pages$/);
  await expect(said(page)).toContainText('This site has several pages.');
  await visitorsGet(request, handle, { '': 200, '/shop': 404 });
});

test('$9 refunded with more pages kept: $9 brings the whole site back', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Half refunded');
  await openEditor(page, id);
  await addPage(page, 'Shop');
  await openPublish(page, id);
  await payFor(page, id, '$20');
  await publish(page, id, 2);

  expect(await refund(request, id, 'levuche-page', ['site'])).toBe('offline');
  await visitorsGet(request, handle, { '': 404, '/shop': 404 });
  // The pages are still theirs: not $29 for both again.
  await offersOnly(page, id, '$9');
  await payFor(page, id, '$9');
  await page.goto(`${APP}/sites/${id}`);
  await page
    .locator('[data-billing-hold]')
    .getByRole('button', { name: 'Put back online' })
    .click();
  await expect(page.locator('[data-status="live"]')).toBeVisible();
  await visitorsGet(request, handle, { '': 200, '/shop': 200 });
});

test('an editor adds and publishes pages, but only an admin buys them', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const [owner, editor, admin] = [newCreator(), newCreator(), newCreator()];
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  await openEditor(page, id);
  for (const block of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: block, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${block}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  await signInAs(page, editor);
  await openEditor(page, id);
  await addPage(page, 'Shop');
  await openPublish(page, id);
  await expect(buyBox(page)).toContainText(
    'Ask an admin of this page to buy it.'
  );
  await expect(buyButtons(page)).toHaveCount(0);
  await expect(publishButton(page)).toHaveCount(0);

  await setRole(request, id, admin, 'admin');
  await signInAs(page, admin);
  await openPublish(page, id);
  await payFor(page, id, '$29');

  await signInAs(page, editor);
  await publish(page, id, 1);
});

test('a guest with several pages adds an email, then pays $29', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAs(page, `e2e-guest-${randomUUID()}`);
  const { id } = await draftPage(page, 'Guest pages');
  await openEditor(page, id);
  await addPage(page, 'Shop');
  await offersOnly(page, id, '$29');
  await page.getByRole('button', { name: 'Buy for $29' }).click();
  await page
    .getByLabel('Email')
    .fill(`${randomUUID().slice(0, 8)}@example.com`);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $29.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?done=paid`));
  await expect(buyBox(page)).toHaveCount(0);
  await expect(publishButton(page)).toBeVisible();
});

test('a site holds ten pages, however the last one gets there', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Ten pages');
  await holds(request, id, 'pages', true);
  const seeded = Array.from({ length: 8 }, (_, at) => `Page ${at + 2}`);
  seedPages(id, seeded);

  // Nine: room for one more, and its address can't be another page's.
  await openEditor(page, id);
  await expect(strip(page).getByRole('link')).toHaveCount(9);
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a page' });
  await dialog.getByLabel('Page address').fill('page-2');
  await expect(dialog).toContainText(
    'Another page or policy has this address.'
  );
  await dialog.getByLabel('Page address').fill('Not an address!');
  await expect(dialog).toContainText('Use only small letters');
  await page.keyboard.press('Escape');
  await addPage(page, 'About');

  // Ten: nothing adds an eleventh, and the open one is in sight however
  // many come before it, also when its address is opened.
  await expect(card(page, 'About')).toBeInViewport({ ratio: 0.9 });
  await page.reload();
  await expect(card(page, 'About')).toBeInViewport({ ratio: 0.9 });
  await expect(strip(page)).toContainText('10 of 10 pages');
  await expect(
    strip(page).getByRole('button', { name: 'Add a page' })
  ).toHaveCount(0);
  await strip(page).getByRole('button', { name: 'Options for About' }).click();
  await expect(
    page.getByRole('menuitem', { name: 'Copy page' })
  ).toHaveAttribute('aria-disabled', 'true');
  await expectNoA11yViolations(page, '[data-page-strip]');
  await page.keyboard.press('Escape');

  // One off makes room, a copy takes it, and the first can't come back.
  await option(page, 'About', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toContainText('About');
  await card(page, 'Page 2').click();
  await expect(card(page, 'Page 2')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Page 2', 'Copy page');
  await expect(card(page, 'Page 2 copy')).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(card(page, 'Page 2 copy')).toBeInViewport({ ratio: 0.9 });
  await expect(strip(page)).toContainText('10 of 10 pages');
  await expect(
    page.getByRole('button', { name: 'Put back About' })
  ).toBeDisabled();

  await publish(page, id, 2);
  await visitorsGet(request, handle, {
    '/page-2': 200,
    '/page-9': 200,
    '/page-2-copy': 200,
    '/about': 404,
  });
});

test('a short link opens one of the pages, and a policy has the menu too', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Links and rules');
  await holds(request, id, 'pages', true);
  seedPages(id, ['Shop', 'About']);

  // A policy is a page of its own, so it can't take a page's address.
  await page.goto(`${APP}/sites/${id}/settings?open=policies#policies`);
  const add = page.getByRole('form', { name: 'Add another page', exact: true });
  await add.getByLabel('Title').fill('House rules');
  await add.getByRole('button', { name: 'Write one here' }).click();
  const policy = page.getByRole('form', { name: 'Your policy' });
  await expect(policy.getByLabel('Address')).toHaveValue('house-rules');
  await policy
    .getByLabel('Text', { exact: true })
    .fill('## Our rules\nBe kind to each other.');
  await policy.getByLabel('Address').fill('shop');
  await policy.getByRole('button', { name: 'Save draft' }).click();
  await expect(policy.locator('[data-policy-error="slug"]')).toBeVisible();
  await policy.getByLabel('Address').fill('house-rules');
  await policy.getByRole('button', { name: 'Publish this version' }).click();
  await page
    .getByRole('dialog', { name: 'Publish version 1?' })
    .getByRole('button', { name: 'Wait for my next page publish' })
    .click();
  await expect(page).toHaveURL(/\?done=published$/);

  await page.goto(`${APP}/sites/${id}/settings?open=links`);
  const form = page.getByRole('form', { name: 'New short link' });
  await form.getByLabel('Name').fill('our-shop');
  await form.getByLabel('Goes to').fill(`https://${handle}.levuche.page/shop`);
  await form.getByRole('button', { name: 'Make short link' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Made \/go\/our-shop\./);
  await publish(page, id, 2);

  const went = await request.get(`${SITES}/${handle}/go/our-shop`, {
    maxRedirects: 0,
  });
  expect(went.status()).toBe(302);
  expect(new URL(went.headers().location).pathname).toBe('/shop');

  await page.goto(`${SITES}/${handle}/house-rules`);
  await expect(page.getByText('Be kind to each other.')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Pages' });
  await expect(nav.getByRole('link', { name: 'Shop' })).toHaveAttribute(
    'href',
    new RegExp(`/${handle}/shop$`)
  );
  // It's none of the menu's pages, so none is marked as the open one.
  await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('discarding changes brings a removed page back, and drops a new one', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Changed my mind');
  await holds(request, id, 'pages', true);
  seedPages(id, ['Shop', 'About']);
  await publish(page, id, 2);

  await openEditor(page, id);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toContainText('Shop');
  await addPage(page, 'Something else', 'Later');

  await openPublish(page, id);
  await page.locator('[data-discard-changes] > button').click();
  await page
    .getByRole('dialog', { name: 'Discard your changes?' })
    .getByRole('button', { name: 'Discard changes' })
    .click();
  await expect(said(page)).toHaveText(
    'Your changes are discarded. Your draft is the live version again.'
  );
  await openEditor(page, id);
  await expect(strip(page).getByRole('link')).toHaveText([
    /^Home/,
    /^Shop/,
    /^About/,
  ]);
  // The new one can still be put back; nothing waits for the next publish.
  await expect(page.locator('[data-removed-pages] li')).toHaveText([
    /^Later is removed\./,
  ]);
  await visitorsGet(request, handle, { '/shop': 200, '/later': 404 });
});

const NAMES = ['Shop', 'Classes', 'Free recipes', 'About me', 'Press'];

for (const { look, label } of [
  { look: 'shelf', label: /^Names on top/ },
  { look: 'index', label: /^One button/ },
  { look: 'side', label: /^Names at the side/ },
] as const)
  test(`the ${look} menu joins every page, with no script`, async ({
    page,
    request,
    browser,
  }, testInfo) => {
    test.setTimeout(150_000);
    await signInAs(page, newCreator());
    const { id, handle } = await livePage(page, request, 'Lena Cole');
    await holds(request, id, 'pages', true);
    seedPages(id, NAMES);

    // Picked in the Design tab, on any of the site's pages. Shelf is where
    // every site starts.
    await page.goto(`${APP}/sites/${id}/edit?tab=design`);
    const menus = page.locator('[data-design-menu]');
    await expect(
      menus.getByRole('radio', { name: /^Names on top/ })
    ).toBeChecked();
    if (look !== 'shelf') {
      await menus.getByRole('radio', { name: label }).check();
      await expect(page.locator('[data-save]')).toHaveText('Saved');
      await page.reload();
      await expect(menus.getByRole('radio', { name: label })).toBeChecked();
    }
    await expectNoA11yViolations(page, '[data-design-menu]');

    // The preview has it before visitors do.
    await page.goto(`${APP}/view/${id}/draft`);
    await expect(page.locator('[data-page-menu]')).toHaveAttribute(
      'data-page-menu',
      look
    );
    await visitorsGet(request, handle, { '': 200, '/shop': 404 });
    await publish(page, id, 2);

    // Creator pages run no script, so the menu can't need one.
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const visitor = await context.newPage();
      const header = visitor.locator('header[data-page-menu]');
      const nav = header.getByRole('navigation', { name: 'Pages' });
      const sheet = visitor.getByRole('dialog', { name: 'Pages' });
      for (const width of [320, 390, 820, 1024, 1440]) {
        await visitor.setViewportSize({ width, height: 900 });
        await visitor.goto(`${SITES}/${handle}/about-me`);
        await expect(header).toHaveAttribute('data-page-menu', look);
        await expect(
          visitor.getByRole('heading', { level: 1, name: 'About me' })
        ).toHaveCount(1);
        // Its own Heading says the name, so nothing says it a second time.
        await expect(
          visitor.getByRole('heading', { name: 'About me' })
        ).toHaveCount(1);
        // The first Tab offers the way past the menu.
        const skip = visitor.locator('[data-skip-link]');
        await visitor.keyboard.press('Tab');
        await expect(skip).toBeFocused();
        await expect(skip).toBeInViewport();
        await expect(skip).toHaveAttribute('href', '#top');
        await visitor.keyboard.press('Enter');
        await expect(visitor.locator('main#top')).toBeFocused();
        const names =
          look === 'side' ? nav.getByRole('link') : sheet.getByRole('link');
        if (look !== 'side') {
          const opener = nav.getByRole('button', {
            name: look === 'index' ? 'Pages' : 'More',
          });
          // Shelf's bar has room for all five names where it's wide.
          if (look === 'index' || width < 1024) {
            await opener.click();
            await expect(sheet).toBeVisible();
          } else await expect(opener).toBeHidden();
        }
        // Every page, Home first, each at its own address, and the open one
        // says so.
        if (look !== 'shelf' || width < 1024) {
          await expect(names).toHaveCount(NAMES.length + 1);
          for (const name of NAMES)
            await expect(names.filter({ hasText: name }).first()).toBeVisible();
          await expect(
            names.and(visitor.locator('[aria-current="page"]'))
          ).toHaveText(/About me/);
          await expect(names.nth(3)).toHaveAttribute(
            'href',
            new RegExp(`/${handle}/free-recipes$`)
          );
        } else
          await expect(
            nav.locator('a[aria-current="page"]:visible')
          ).toHaveText(/About me/);
        await testInfo.attach(`menu-${look}-${width}`, {
          body: await visitor.screenshot(),
          contentType: 'image/png',
        });
        if (look !== 'side' && (look === 'index' || width < 1024)) {
          await visitor.keyboard.press('Escape');
          await expect(sheet).toBeHidden();
        }
        // Nothing of the page is under the names at the side.
        if (look === 'side' && width >= 1024) {
          const [side, main] = await Promise.all([
            header.boundingBox(),
            visitor.locator('main').boundingBox(),
          ]);
          expect(main!.x).toBeGreaterThanOrEqual(side!.x + side!.width);
        }
      }
    } finally {
      await context.close();
    }

    await page.goto(`${SITES}/${handle}/shop`);
    await expectNoA11yViolations(page);
    await expectCleanLayout(page, testInfo, `menu-${look}`);
    await pictures(page, testInfo, `menu-${look}-shop`);
  });
