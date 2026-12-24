import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  livePage,
  newCreator,
  signInAs,
  SITES,
  teamPage,
} from './live-page';

// The floating "Get your own page" badge (#8) on live pages, and the yearly
// no-badge add-on that lets a page hide it and "Made with Levuche", against the stand-in Buildbase
// server (a made-up test amount, e2e/mock-buildbase.mjs) and the sites
// Worker. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** Whatever the stand-in's made-up amount reads as, in any currency. */
const PRICE = String.raw`\S*\d[\d.,]*`;

const badgeOf = (page: Page) => page.locator('[data-page-badge]');
const footerRow = (page: Page) => page.locator('[data-setting-row="footer"]');

test('every live page shows the badge, tracked, in the bottom-left corner', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'Badge page');

  const html = await (await request.get(`${SITES}/${handle}`)).text();
  // Counted with the footer's links, under its own slot.
  expect(html).toContain(`ping="/${handle}/_c/1/footer.badge"`);

  await page.context().clearCookies();
  await page.goto(`${SITES}/${handle}`);
  const badge = page.getByRole('link', { name: 'Get your own page' });
  await expect(badge).toBeVisible();
  // A new tab, so the creator's page stays open behind it.
  await expect(badge).toHaveAttribute('target', '_blank');
  await expect(badge).toHaveAccessibleName(
    'Get your own page (opens in a new tab)'
  );
  const href = new URL((await badge.getAttribute('href')) ?? '');
  expect(`${href.origin}${href.pathname}`).toBe(`${APP}/new`);
  expect(href.searchParams.get('utm_source')).toBe('levuche_page');
  expect(href.searchParams.get('utm_campaign')).toBe('badge');
  expect(href.searchParams.get('utm_content')).toBe(handle);
  // Which page they came from, for starting from its look.
  expect(href.searchParams.get('like')).toBe(handle);

  // Bottom-left, and it stays there while the visitor scrolls.
  const viewport = page.viewportSize()!;
  const box = (await badge.boundingBox())!;
  expect(box.x).toBeLessThan(viewport.width / 2);
  expect(box.y + box.height).toBeGreaterThan(viewport.height - 48);
  expect(await badge.evaluate((el) => getComputedStyle(el).position)).toBe(
    'fixed'
  );
  // Big enough to tap.
  expect(box.height).toBeGreaterThanOrEqual(44);

  // Once the visitor scrolls, its words fold away and the bag stays, so it
  // covers less of the page (#638); it is still big enough to tap, keeps
  // its name, and opens again on focus.
  await page.setViewportSize({ width: viewport.width, height: 320 });
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px';
    window.scrollTo(0, 600);
  });
  await expect
    .poll(async () => (await badge.boundingBox())!.width)
    .toBeLessThan(60);
  const folded = (await badge.boundingBox())!;
  expect(folded.width).toBeGreaterThanOrEqual(44);
  expect(folded.height).toBeGreaterThanOrEqual(44);
  await expect(badge).toHaveAccessibleName(
    'Get your own page (opens in a new tab)'
  );
  await badge.focus();
  await expect
    .poll(async () => (await badge.boundingBox())!.width)
    .toBeGreaterThan(120);
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    document.body.style.minHeight = '';
    window.scrollTo(0, 0);
  });
  await page.setViewportSize(viewport);
  await expectNoA11yViolations(page);

  // A page that isn't there draws no badge.
  const none = await request.get(`${SITES}/${handle}/no-such-page`);
  expect(await none.text()).not.toContain('data-page-badge');
});

test('without scripts the badge shows and opens sign-up', async ({
  page,
  request,
  browser,
}) => {
  await signInAs(page, newCreator());
  const { handle } = await livePage(page, request, 'No script badge');
  const visitor = await browser.newContext({ javaScriptEnabled: false });
  const plain = await visitor.newPage();
  await plain.goto(`${SITES}/${handle}`);
  await expect(badgeOf(plain)).toBeVisible();
  await expect(badgeOf(plain)).toContainText('Get your own page');
  const [opened] = await Promise.all([
    visitor.waitForEvent('page'),
    badgeOf(plain).click(),
  ]);
  await expect(opened).toHaveURL(/\/new\?like=/);
  await expect(plain).toHaveURL(new RegExp(`/${handle}$`));
  await visitor.close();
});

test('hiding the badge is bought once a year, then switched off at once', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Paid no badge');

  // Settings > Footer: the badge is on, and hiding it is for sale.
  await page.goto(`${APP}/sites/${id}/settings?open=footer#footer`);
  const row = footerRow(page);
  await expect(row.locator('[data-badge-setting]')).toBeVisible();
  const buy = row.getByRole('button', { name: /^Hide the badge for / });
  await expect(buy).toHaveText(
    new RegExp(`^Hide the badge for ${PRICE} a year$`)
  );
  await expect(
    row.getByLabel('Show the badge and “Made with Levuche”')
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Paying grants the add-on and comes back to the Footer row.
  await buy.click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(/open=footer&done=badge-paid#footer$/);
  await expect(page.getByRole('status').first()).toHaveText(
    'Thanks. This page can hide the badge and “Made with Levuche” now.'
  );

  // It says when the year ends, and the next year can be bought early.
  await expect(footerRow(page).locator('[data-badge-until]')).toContainText(
    'Paid until '
  );
  await footerRow(page)
    .getByRole('button', { name: 'Renew for another year' })
    .click();
  await expect(page.getByRole('heading', { name: /^Pay / })).toBeVisible();
  await page.getByRole('button', { name: 'Pay' }).click();
  await expect(page).toHaveURL(/open=footer&done=badge-paid#footer$/);
  // Two years held: Buildbase sells no third, so no Renew.
  await expect(
    footerRow(page).getByRole('button', { name: 'Renew for another year' })
  ).toHaveCount(0);

  // Switched off: the live page loses it with no publish.
  const show = footerRow(page).getByLabel(
    'Show the badge and “Made with Levuche”'
  );
  await expect(show).toBeChecked();
  await show.uncheck();
  await footerRow(page)
    .locator('[data-badge-setting]')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect(page.locator('[data-badge-status]')).toHaveText(
    'Saved. Your page no longer shows the badge or “Made with Levuche”.'
  );
  await expect(footerRow(page).locator('summary')).toContainText('no badge');
  const hidden = await (await request.get(`${SITES}/${handle}`)).text();
  expect(hidden).not.toContain('data-page-badge');
  // The footer's credit goes with it (#659); Levuche's policies and Report
  // this page stay.
  expect(hidden).not.toContain('Made with Levuche');
  expect(hidden).toContain('Report this page');
  expect(hidden).toContain('utm_campaign=terms');

  // And back on.
  await show.check();
  await footerRow(page)
    .locator('[data-badge-setting]')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect(page.locator('[data-badge-status]')).toHaveText(
    'Saved. Your page shows the badge and “Made with Levuche” again.'
  );
  const shown = await (await request.get(`${SITES}/${handle}`)).text();
  expect(shown).toContain('data-page-badge');
  expect(shown).toContain('Made with Levuche');
});

test('an editor can’t buy the add-on or hide the badge without it', async ({
  page,
  request,
}) => {
  const editor = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [editor]: 'editor',
  });
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/settings?open=footer#footer`);
  const row = footerRow(page);
  await expect(row.locator('[data-badge-ask]')).toContainText(
    'Ask an admin of this page to buy it.'
  );
  await expect(
    row.getByRole('button', { name: /^Hide the badge/ })
  ).toHaveCount(0);
});
