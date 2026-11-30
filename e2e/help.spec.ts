import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

/*
 * Help (#37): the guides from docs/help/ at /help, public, with a search
 * that narrows the list as you type, and a link to them from the account
 * menu and from each main screen. The public part runs on a preview too.
 */

const GUIDES = [
  'Signing in to Levuche',
  'Your pages',
  'Editing your page',
  'Publishing your page',
  'Sharing a preview link',
  'Versions of your page',
];

const guideList = (page: Page) => page.locator('[data-help-guides] > li');

async function expectNoSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe('the guides, signed out', () => {
  test('lists every guide without asking to sign in', async ({ page }) => {
    const response = await page.goto('/help');
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle('Help | Levuche');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Help' })
    ).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('search', { name: 'Guides' })).toBeVisible();
    for (const title of GUIDES)
      await expect(
        page.getByRole('heading', { level: 2, name: title, exact: true })
      ).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('6 guides');
    await expectNoSidewaysScroll(page);
  });

  test('the search narrows the list as you type', async ({ page }) => {
    await page.goto('/help');
    const search = page.getByRole('searchbox', { name: 'Search the guides' });
    await search.fill('preview');
    await expect(guideList(page).first()).toContainText(
      'Sharing a preview link'
    );
    await expect(page.getByRole('status')).toHaveText(/^\d+ guides? found$/);
    await expect(page).toHaveURL(/\/help\?q=preview$/);

    await search.fill('older version');
    await expect(guideList(page)).toHaveCount(1);
    await expect(guideList(page)).toContainText('Versions of your page');

    await search.fill('zzzz');
    await expect(guideList(page)).toHaveCount(0);
    await expect(page.getByRole('status')).toHaveText(
      'No guides match “zzzz”. Try other words.'
    );
    await page.getByRole('link', { name: 'See all guides' }).click();
    await expect(guideList(page)).toHaveCount(GUIDES.length);
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('');
    await expect(page).toHaveURL(/\/help$/);
  });

  test('a guide opens from the list and links to the others', async ({
    page,
  }) => {
    await page.goto('/help');
    await page.getByRole('link', { name: 'Publishing your page' }).click();
    await expect(page).toHaveURL(/\/help\/publishing$/);
    await expect(page).toHaveTitle('Publishing your page | Levuche');
    const guide = page.getByRole('article', { name: 'Publishing your page' });
    await expect(
      guide.getByRole('heading', { level: 2, name: 'If something goes wrong' })
    ).toBeVisible();
    await expect(guide.getByRole('list').first()).toBeVisible();

    await guide.getByRole('link', { name: 'versions', exact: true }).click();
    await expect(page).toHaveURL(/\/help\/versions$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Versions of your page' })
    ).toBeVisible();
    await page.getByRole('link', { name: 'All guides', exact: true }).click();
    await expect(page).toHaveURL(/\/help$/);
  });

  test('an unknown guide is not found', async ({ page }) => {
    const response = await page.goto('/help/no-such-guide');
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole('heading', { name: 'Page not found' })
    ).toBeVisible();
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no accessibility problems in ${scheme} mode`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      for (const path of ['/help', '/help/editing']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-lv', scheme);
        await expectNoA11yViolations(page);
        await expectNoSidewaysScroll(page);
      }
    });
  }

  test('reads well on a tablet, with no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    for (const path of ['/help', '/help/publishing']) {
      await page.goto(path);
      await expectNoSidewaysScroll(page);
    }
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the list shows, and the search box still works', async ({ page }) => {
    await page.goto('/help');
    await expect(guideList(page)).toHaveCount(GUIDES.length);
    await page
      .getByRole('searchbox', { name: 'Search the guides' })
      .fill('teammates');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/\/help\?q=teammates$/);
    await expect(guideList(page).first()).toContainText('Your pages');
    await expect(
      page.getByRole('searchbox', { name: 'Search the guides' })
    ).toHaveValue('teammates');
  });
});

test.describe('from the app', () => {
  // Signed in against the stand-in Buildbase server (e2e/mock-buildbase.mjs).
  test.skip(
    Boolean(process.env.E2E_BASE_URL),
    'needs the stand-in Buildbase server'
  );

  // The same values are in e2e/mock-buildbase.mjs and e2e/e2e.env.
  const COOKIE = 'bb-session-id-testtest';
  const APP = 'http://localhost:3100';

  async function signIn(page: Page) {
    await page.context().clearCookies();
    await page
      .context()
      .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  }

  test('the account menu opens Help', async ({ page }) => {
    await signIn(page);
    await page.goto('/new');
    await page.getByRole('button', { name: 'Sam Rivera' }).click();
    await page.getByRole('link', { name: 'Help', exact: true }).click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Help' })
    ).toBeVisible();
  });

  test('each main screen links to its guide', async ({ page }) => {
    await signIn(page);
    await page.goto('/new');
    await expect(
      page.getByRole('link', { name: 'Help: Your pages' })
    ).toHaveAttribute('href', '/help/sites');

    await page.getByLabel('Page name').fill('Help test');
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/sites\/[^/]+\/edit$/);
    const overview = page.url().replace(/\/edit$/, '');
    await page.goto(overview);
    await expect(
      page.getByRole('heading', { name: 'Help test', level: 1 })
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Help: Your pages' })
    ).toHaveAttribute('href', '/help/sites');

    await page.goto(`${overview}/edit`);
    await expect(
      page.getByRole('link', { name: 'Help: Editing your page' })
    ).toHaveAttribute('href', '/help/editing');

    await page.goto(`${overview}/publish`);
    const help = page.getByRole('link', { name: 'Help: Publishing your page' });
    await expect(help).toHaveAttribute('href', '/help/publishing');
    await help.click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Publishing your page' })
    ).toBeVisible();
  });
});
