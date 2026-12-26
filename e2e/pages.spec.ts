import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { expectCleanLayout } from './layout';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  newHandle,
  signInAs,
  SITES,
  teamPage,
} from './live-page';
import { addPage, card, option, pictures, strip } from './site-pages';

// Several pages on one site (#22): the strip above the editor, publishing
// them together, and what a viewer sees. Against the stand-in Buildbase
// server, a local D1 database and the sites Worker: skipped on a deployed
// preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

test('a creator adds pages, publishes them together, and takes one off (#22)', async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Lena Cole');
  await page.goto(`${APP}/sites/${id}/edit`);
  // One page still: Home, and the way to add another.
  await expect(strip(page).getByRole('link')).toHaveCount(1);
  await expectNoA11yViolations(page, '[data-page-strip]');

  await addPage(page, 'Shop');
  await expect(page).toHaveURL(/\/edit\?page=/);
  // It opens with its heading, hidden until it's shown.
  await expect(card(page, 'Shop')).toContainText('Hidden');
  await expect(page.locator('[data-editor-block]')).toHaveCount(1);
  await expectNoA11yViolations(page, '[data-page-strip]');
  await expectCleanLayout(page, testInfo, 'editor-pages');
  // On a wide screen the open section's settings sit at the right edge, and
  // the pages and their buttons keep clear of them.
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('[data-editor-settings]').first()).toBeVisible();
  await strip(page)
    .getByRole('button', { name: 'Add a page' })
    .click({ trial: true });
  await strip(page)
    .getByRole('button', { name: 'Options for Shop' })
    .click({ trial: true });
  if (size) await page.setViewportSize(size);

  // An address that's taken or kept is refused before anything is saved.
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a page' });
  // What it costs is said before anything is made.
  await expect(dialog.locator('[data-pages-cost]')).toContainText(
    'Adding pages is free. Going live with several costs $20, paid once'
  );
  await dialog.getByLabel('Page address').fill('shop');
  await expect(dialog).toContainText(
    'Another page or policy has this address.'
  );
  await dialog.getByLabel('Page address').fill('buy');
  await expect(dialog).toContainText('kept for Levuche');
  await expectNoA11yViolations(page, 'dialog[open]');
  await pictures(page, testInfo, 'add-a-page');
  // Its guide opens over the form, at adding a page, and keeps what's typed.
  await dialog.locator('[data-guide-link="more-pages"]').click();
  const help = page.locator('[data-help-panel]');
  await expect(
    help.getByRole('heading', { name: 'Add a page', exact: true })
  ).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(dialog.getByLabel('Page address')).toHaveValue('buy');
  await page.keyboard.press('Escape');

  await option(page, 'Shop', 'Show in the menu');
  await expect(card(page, 'Shop')).toContainText('Draft');
  await addPage(page, 'Something else', 'My classes');
  await option(page, 'My classes', 'Move earlier');
  await expect(strip(page).getByRole('link')).toHaveText([
    /^Home/,
    /^My classes/,
    /^Shop/,
  ]);
  await strip(page)
    .getByRole('button', { name: /^Options for/ })
    .click();
  await pictures(page, testInfo, 'editor-pages');
  await page.keyboard.press('Escape');

  // Publish sends every page out from the publish screen.
  expect((await request.get(`${SITES}/${handle}/shop`)).status()).toBe(404);
  await page.locator('[data-open-publish]').click();
  await page
    .locator('[data-several-pages]')
    .getByRole('link', { name: 'Look over and publish' })
    .click();
  await expect(page.locator('[data-what-changed]')).toContainText('Shop');
  // Bought with one page: more are paid for once, before they go live.
  const buy = page.locator('[data-buy]');
  await expect(buy).toContainText('Buy your pages to publish them');
  await expect(buy).toContainText('$20, paid once');
  await expect(
    page.getByRole('button', { name: 'Publish', exact: true })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);
  await pictures(page, testInfo, 'buy-pages');
  await page.getByRole('button', { name: 'Buy for $20' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $20.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(/\/publish\?done=paid/);
  await expect(buy).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  const shop = await request.get(`${SITES}/${handle}/shop`);
  expect(shop.status()).toBe(200);
  // A hidden page opens at its address too.
  expect((await request.get(`${SITES}/${handle}/my-classes`)).status()).toBe(
    200
  );

  // Off the draft, still live, until the next publish; and back again.
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toContainText(
    'Shop goes when you publish.'
  );
  await expect(page).toHaveURL(/\/edit$/);
  expect((await request.get(`${SITES}/${handle}/shop`)).status()).toBe(200);
  await page.getByRole('button', { name: 'Put back Shop' }).click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await expect(card(page, 'Shop')).toContainText('Live');
});

test('a viewer opens each page and changes none (#22)', async ({
  page,
  request,
}) => {
  const [owner, viewer] = [newCreator(), newCreator()];
  const id = await teamPage(page, request, owner, { [viewer]: 'viewer' });
  await page.goto(`${APP}/sites/${id}/edit`);
  await addPage(page, 'About');
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'About').click();
  await expect(card(page, 'About')).toHaveAttribute('aria-current', 'page');
  await expect(strip(page).getByRole('button')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-page-strip]');
});

test('visitors move between a site’s pages with its menu, with no script (#6)', async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Lena Cole');
  const html = async (path = '') =>
    (await request.get(`${SITES}/${handle}${path}`)).text();
  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'pages' },
  });
  // One page: no menu, and nothing of one in the page.
  expect(await html()).not.toContain('<header data-page-menu');
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const name of ['Shop', 'Classes', 'Recipes', 'About', 'Press']) {
    await addPage(page, 'Something else', name);
    await option(page, name, 'Show in the menu');
    await expect(card(page, name)).toContainText('Draft');
  }
  const publish = async (version: number) => {
    await page.goto(`${APP}/sites/${id}/publish`);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('status').first()).toHaveText(
      `Version ${version} is live.`
    );
  };
  await publish(2);

  await page.goto(`${SITES}/${handle}/shop`);
  const menu = page.getByRole('navigation', { name: 'Pages' });
  await expect(menu.getByRole('link', { name: 'Shop' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shop');
  // Its title names the site, not its address (search and shared links).
  await expect(page).toHaveTitle('Shop | Lena Cole');
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, testInfo, 'menu-shop');
  await pictures(page, testInfo, 'menu-shop');
  // The rest are under More, which the browser opens by itself.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(menu.getByRole('link', { name: 'About' })).toBeHidden();
  // More says so when the open page is under it.
  const more = menu.getByRole('button', { name: 'More' });
  const colour = () =>
    more.evaluate((node) => getComputedStyle(node).backgroundColor);
  const plain = await colour();
  await page.goto(`${SITES}/${handle}/about`);
  expect(await colour()).not.toBe(plain);
  await more.click();
  const all = page.getByRole('dialog', { name: 'Pages' });
  await expect(all.getByRole('link')).toHaveCount(6);
  await expectNoA11yViolations(page, 'dialog[open]');
  await testInfo.attach('menu-more-390', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // A link and a QR code for a page, and for one section on it.
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Link and QR code');
  const linking = page.getByRole('dialog', { name: 'Link to Shop' });
  const address = linking.locator('[data-page-link]');
  await expect(address).toHaveText(/\/shop$/);
  await expectNoA11yViolations(page, 'dialog[open]');
  await linking.getByLabel('Where it opens').selectOption({ index: 1 });
  await expect(address).toHaveText(/\/shop#s-[a-z0-9]+$/);
  const anchor = (await address.textContent())!.split('#')[1];
  const shop = await html('/shop');
  expect(shop).toContain(`id="${anchor}"`);
  // To search engines it's a page of Lena's site, one step from Home.
  expect(shop).toContain('<meta property="og:type" content="website"/>');
  expect(shop).toContain('<meta property="og:site_name" content="Lena Cole"/>');
  expect(shop).toContain('"@type":"BreadcrumbList"');
  await testInfo.attach('page-link', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await page.keyboard.press('Escape');

  // A page with a new address sends visitors on from the old one.
  await card(page, 'Recipes').click();
  await expect(card(page, 'Recipes')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Recipes', 'Page settings');
  const settings = page.getByRole('dialog', { name: 'Recipes settings' });
  await settings.getByLabel('Page address').fill('free-recipes');
  await expect(settings).toContainText('go on to the new address');
  // What its link says when it's shared is its own too.
  await settings.getByLabel('Title').fill('Ten recipes from Nova');
  await settings.getByLabel('Description').fill('Free, for a rainy Sunday.');
  await expectNoA11yViolations(page, 'dialog[open]');
  await pictures(page, testInfo, 'page-settings');
  await settings.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(settings).toBeHidden();
  await publish(3);
  const shared = await html('/free-recipes');
  expect(shared).toContain('<title>Ten recipes from Nova</title>');
  expect(shared).toContain(
    '<meta property="og:title" content="Ten recipes from Nova"/>'
  );
  expect(shared).toContain('Free, for a rainy Sunday.');
  const old = await request.get(`${SITES}/${handle}/recipes`, {
    maxRedirects: 0,
  });
  expect(old.status()).toBe(301);
  expect(old.headers().location).toMatch(/\/free-recipes$/);

  // A page can be inside another, and its old address goes on.
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'Classes').click();
  await expect(card(page, 'Classes')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Classes', 'Page settings');
  const nesting = page.getByRole('dialog', { name: 'Classes settings' });
  await nesting.getByLabel('Where it goes').selectOption('shop');
  await expect(nesting.getByLabel('Page address')).toHaveValue('classes');
  await expect(nesting).toContainText('…/shop/');
  await expectNoA11yViolations(page, 'dialog[open]');
  await pictures(page, testInfo, 'page-inside');
  await nesting.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(nesting).toBeHidden();
  await expect(card(page, 'Shop / ?Classes')).toBeVisible();

  // Any page can be the first thing visitors see.
  const cards = page.locator('[data-page-card]');
  const first = (await cards.first().textContent())!;
  await card(page, 'Recipes').click();
  await expect(card(page, 'Recipes')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Recipes', 'Make this Home');
  await expect(page.getByText('Recipes is Home now')).toBeVisible();
  await expect(cards.first()).toContainText('Recipes');
  await expect(cards.first()).toHaveAttribute('aria-current', 'page');
  await expect(cards.nth(1)).toContainText(first.slice(0, 4));
  await pictures(page, testInfo, 'new-home');
  await publish(4);
  expect(await html('')).toContain('<title>Ten recipes from Nova</title>');
  expect(await html('/shop/classes')).toContain('Classes');
  const outer = await request.get(`${SITES}/${handle}/classes`, {
    maxRedirects: 0,
  });
  expect(outer.status()).toBe(301);
  expect(outer.headers().location).toMatch(/\/shop\/classes$/);
  const gone = await request.get(`${SITES}/${handle}/free-recipes`, {
    maxRedirects: 0,
  });
  expect(gone.status()).toBe(301);
  expect(gone.headers().location).toMatch(new RegExp(`/${handle}/?$`));
});

test('an example with several pages shows them, and a copy brings them (#6)', async ({
  page,
}, testInfo) => {
  test.slow();
  await signInAs(page, newCreator());
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Rise Bakery');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/edit`);
  await addPage(page, 'Shop');
  await option(page, 'Shop', 'Show in the menu');
  await expect(card(page, 'Shop')).toContainText('Draft');
  // The team makes it a permanent showcase, with a link to share.
  const code = Array.from(
    { length: 12 },
    () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]
  ).join('');
  const hash = createHash('sha256').update(code).digest('hex');
  d1(
    `UPDATE sites SET showcase_for = 'instagram:rise', showcase_by = 'staff',
     showcase_ends_at = '9999-12-31T00:00:00.000Z', showcase_permanent = 1
     WHERE workspace_id = '${id}'`
  );
  d1(
    `INSERT INTO showcase_links (token_hash, site_id, made_by, ends_at, token)
     SELECT '${hash}', id, 'staff', '9999-12-31T00:00:00.000Z', '${code}'
     FROM sites WHERE workspace_id = '${id}'`
  );

  // At its own address, with the menu between its pages.
  await page.goto(`${SITES}/${handle}`);
  const menu = page.getByRole('navigation', { name: 'Pages' });
  // Opened, not pressed: these pages ask browsers to turn http into https
  // (sites/src/visitor.ts), which the local Worker doesn't answer.
  await expect(menu.getByRole('link', { name: 'Shop' })).toHaveAttribute(
    'href',
    new RegExp(`/${handle}/shop$`)
  );
  await page.goto(`${SITES}/${handle}/shop`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Shop');

  // At its share link, inside the frame.
  await page.goto(`${APP}/showcase/${handle}/${code}`);
  const frame = page.frameLocator('[data-showcase-frame]');
  await frame
    .getByRole('navigation', { name: 'Pages' })
    .getByRole('link', { name: 'Shop' })
    .click();
  await expect(frame.getByRole('heading', { level: 1 })).toHaveText('Shop');
  await testInfo.attach('showcase-shop', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  // Someone else's copy of it has the page too.
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new?showcase=${code}`);
  await expect(page.getByTestId('showcase-choice')).toContainText(
    'It has more pages: Shop.'
  );
  await page.getByLabel('Page name').fill('My bakery');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/(?!new)[^/]+\//);
  const copy = page.url().split('/sites/')[1].split(/[/?]/)[0];
  await page.goto(`${APP}/sites/${copy}/edit`);
  await expect(card(page, 'Shop')).toContainText('Draft');
});
