import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';
import { card, option, pictures, seedPages } from './site-pages';

// Links between a site's own pages (#22): picked in the editor and in the
// footer's settings, followed by a visitor, and listed on Publish once the
// page they go to is taken off. Against the stand-in Buildbase server, a
// local D1 database and the sites Worker: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const picker = (page: Page) => page.getByLabel('Or one of your pages');
const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** A section at the end of a page, `path` '' for Home. Answers its id. */
function seedSection(
  workspaceId: string,
  path: string,
  type: string,
  props: Record<string, unknown>
) {
  const id = randomUUID();
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT '${id}', p.id, '${type}', '${JSON.stringify(props).replaceAll("'", "''")}', 90
     FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${workspaceId}' AND p.path = '${path}';`
  );
  return id;
}

test('a link goes to a page picked from the site’s own, and Publish says when that page is gone (#22)', async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Lena Cole');
  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'pages' },
  });
  const link = seedSection(id, '', 'link-card', {
    title: 'See the shop',
    href: 'https://example.net/shop',
  });
  const words = seedSection(id, '', 'text-block', { text: 'All our classes' });
  const publish = async (version: number) => {
    await page.goto(`${APP}/sites/${id}/publish`);
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(page.getByRole('status').first()).toHaveText(
      `Version ${version} is live.`
    );
  };

  // With Home alone there's no page to pick.
  await page.goto(`${APP}/sites/${id}/edit?block=${link}`);
  const box = page.getByRole('textbox', { name: /^Link/ }).first();
  await expect(box).toHaveValue('https://example.net/shop');
  await expect(picker(page)).toHaveCount(0);

  seedPages(id, ['Shop', 'Classes']);
  await page.reload();
  await expect(box).toHaveValue('https://example.net/shop');
  await expect(picker(page).locator('option')).toHaveText([
    'Pick a page',
    'Home',
    'Shop',
    'Classes',
  ]);
  await picker(page).selectOption('Shop');
  await expect(box).toHaveValue('/shop');
  await expectNoA11yViolations(page, '[data-page-picker]');
  await pictures(page, testInfo, 'page-picker');
  // A page that isn't there is said once the box is left, and picking one
  // that is clears it.
  await box.fill('/shoop');
  await box.blur();
  const gone = page.locator('[data-page-gone]');
  await expect(gone).toHaveText(
    'It links to /shoop, and your site has no page there.'
  );
  await expect(picker(page)).toHaveValue('~');
  await picker(page).selectOption('Shop');
  await expect(gone).toHaveCount(0);
  await saved(page);

  // Words in formatted text link to a page the same way.
  await page.goto(`${APP}/sites/${id}/edit?block=${words}`);
  await page.getByRole('textbox', { name: /^Text/ }).click();
  await page.keyboard.press('ControlOrMeta+a');
  await page
    .getByRole('toolbar', { name: /^Style for / })
    .getByRole('button', { name: 'Link', exact: true })
    .click();
  await picker(page).selectOption('Classes');
  await expect(page.getByLabel('Link to', { exact: true })).toHaveValue(
    '/classes'
  );
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await saved(page);

  // And so does a small link in the footer.
  await page.goto(`${APP}/sites/${id}/settings?open=footer#footer`);
  const footer = page.locator('[data-footer-settings]');
  await footer.getByRole('button', { name: 'Add link' }).click();
  await footer.getByLabel(/^Words/).fill('Our classes');
  await picker(page).selectOption('Classes');
  await expect(footer.getByLabel(/^Address/)).toHaveValue('/classes');
  await footer.getByRole('button', { name: 'Save footer' }).click();
  await expect(footer.locator('[data-footer-status]')).not.toBeEmpty();

  await publish(2);
  // A visitor goes to each, in the same tab.
  await page.goto(`${SITES}/${handle}`);
  await page.getByRole('link', { name: 'See the shop' }).click();
  await expect(page).toHaveURL(`${SITES}/${handle}/shop`);
  await page.goto(`${SITES}/${handle}`);
  await page.getByRole('link', { name: 'All our classes' }).click();
  await expect(page).toHaveURL(`${SITES}/${handle}/classes`);

  // Take the shop off, and the section that links to it is listed.
  await page.goto(`${APP}/sites/${id}/publish`);
  const broken = page.locator('[data-broken-page-links]');
  await expect(broken).toHaveCount(0);
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toContainText('Shop');
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(
    broken.getByRole('heading', { name: 'Links to a page that isn’t there' })
  ).toBeVisible();
  await expect(broken.locator('[data-row=broken-page-link]')).toHaveCount(1);
  await expect(broken).toContainText(
    'It links to /shop, and your site has no page there.'
  );
  await expectNoA11yViolations(page);
  await pictures(page, testInfo, 'broken-page-links');
  await broken.getByRole('link', { name: /^Change link card/ }).click();
  await expect(page).toHaveURL(new RegExp(`/edit\\?block=${link}`));
  await expect(gone).toBeVisible();
  // It's a warning: the site still publishes.
  await publish(3);
  expect((await request.get(`${SITES}/${handle}/shop`)).status()).toBe(404);
});
