import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { expectNoA11yViolations } from './a11y';

/*
 * Help (#37): the guides from docs/help/ at /help, public, with a search
 * that narrows the list as you type, and a link to them from the account
 * menu and from each main screen. The public part runs on a preview too.
 */

const GUIDES = [
  'Signing in to Levuche',
  'Getting started',
  'Moving from another link-in-bio tool',
  'Trying Levuche as a guest',
  'Your pages',
  'Several pages on one site',
  'Working as a team',
  // This one and Send events to other apps: built with NEXT_PUBLIC_NOTICES=on.
  'Know what happens on your page',
  'Editing your page',
  'Your brand',
  'Publishing your page',
  'Your policies',
  'Selling from your page',
  'Selling a download',
  'Taxes when you sell',
  'Free downloads',
  'Short links and QR codes',
  'Your own domain',
  'Get your page on Google',
  'Stats',
  'Answers',
  'Tools for your page',
  'Send sign-ups to your email tool',
  'Send events to other apps',
  'Sharing a preview link',
  'Versions of your page',
  // Built with NEXT_PUBLIC_AGENTS=on, as e2e.env and the previews are.
  'AI assistants',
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
    await expect(page.getByRole('status')).toHaveText(
      `${GUIDES.length} guides`
    );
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

  const panel = (page: Page) =>
    page
      .getByRole('dialog', { name: /./ })
      .and(page.locator('[data-help-panel]'));

  test("the menu's Help opens over the screen", async ({ page }) => {
    await signIn(page);
    await page.goto('/new');
    // In the side menu, or the phone's tab bar away from a page (app#839).
    const link = page.getByRole('link', { name: 'Help', exact: true });
    await expect(link).toHaveAttribute('href', '/help');
    await link.click();
    await expect(panel(page)).toBeVisible();
    await expect(page).toHaveURL(/\/new$/);
    await expect(
      panel(page).getByRole('heading', { level: 2, name: 'Help' })
    ).toBeFocused();
    // The list and its search work in the panel, and leave the address alone.
    await panel(page)
      .getByRole('searchbox', { name: 'Search the guides' })
      .fill('older version');
    await expect(panel(page).locator('[data-help-guides] > li')).toHaveCount(1);
    await expect(page).toHaveURL(/\/new$/);
    await panel(page)
      .getByRole('link', { name: 'Versions of your page' })
      .click();
    await expect(
      panel(page).getByRole('heading', {
        level: 2,
        name: 'Versions of your page',
      })
    ).toBeFocused();
    await panel(page).getByRole('button', { name: 'All guides' }).click();
    await expect(
      panel(page).getByRole('heading', { level: 2, name: 'Help' })
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('each main screen opens its guide beside it', async ({ page }) => {
    await signIn(page);
    await page.goto('/new');
    await expect(
      page.getByRole('link', { name: 'Help: Your pages' })
    ).toHaveAttribute('href', '/help/sites');

    await page.getByLabel('Page name').fill('Help test');
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    // A new page opens on its design (#18).
    await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
    const overview = page.url().replace(/\/edit\?tab=design&start=1$/, '');
    await page.goto(overview);
    await expect(
      page.getByRole('link', { name: 'Help: Your pages' })
    ).toHaveAttribute('href', '/help/sites');

    await page.goto(`${overview}/edit`);
    await expect(
      page.getByRole('link', { name: 'Help: Editing your page' })
    ).toHaveAttribute('href', '/help/editing');

    await page.goto(`${overview}/edit?tab=design`);
    await expect(
      page.getByRole('link', { name: 'Help: Your brand' })
    ).toHaveAttribute('href', '/help/brand');

    await page.goto(`${overview}/publish`);
    const help = page.getByRole('link', { name: 'Help: Publishing your page' });
    await expect(help).toHaveAttribute('href', '/help/publishing');
    await help.click();
    // In place: the screen stays, with the guide beside it.
    await expect(page).toHaveURL(/\/publish$/);
    const guide = panel(page).getByRole('article', {
      name: 'Publishing your page',
    });
    await expect(
      guide.getByRole('heading', { level: 3, name: 'If something goes wrong' })
    ).toBeVisible();
    // A link to another guide opens it in the panel too.
    await guide.getByRole('link', { name: 'versions', exact: true }).click();
    await expect(page).toHaveURL(/\/publish$/);
    await expect(
      panel(page).getByRole('heading', {
        level: 2,
        name: 'Versions of your page',
      })
    ).toBeVisible();
    await panel(page).getByRole('button', { name: 'Close help' }).click();
    await expect(panel(page)).toBeHidden();
    await expect(help).toBeFocused();

    await page.goto(`${overview}/settings?open=policies`);
    await expect(
      page.getByRole('link', { name: 'Help: Your policies' })
    ).toHaveAttribute('href', '/help/policies');
  });

  test('the guides come when Help opens, not with every screen', async ({
    page,
  }) => {
    await signIn(page);
    const asked: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/help/guides.json'))
        asked.push(request.url());
    });
    const response = await page.goto('/new');
    // Words from inside a guide, which the screen itself never says.
    expect(await response?.text()).not.toContain('If something goes wrong');
    const link = page.getByRole('link', { name: 'Help: Your pages' });
    await expect(link).toBeVisible();
    expect(asked).toEqual([]);
    await link.click();
    await expect(
      panel(page).getByRole('article', { name: 'Your pages' })
    ).toBeVisible();
    await panel(page).getByRole('button', { name: 'All guides' }).click();
    await expect(panel(page).locator('[data-help-guides] > li')).toHaveCount(
      GUIDES.length
    );
    expect(asked).toHaveLength(1);
  });

  test('says when the guides didn’t load, and tries again', async ({
    page,
  }) => {
    await signIn(page);
    await page.route('**/help/guides.json', (route) => route.abort());
    await page.goto('/new');
    await page.getByRole('link', { name: 'Help: Your pages' }).click();
    await expect(panel(page).getByRole('alert')).toContainText(
      'The guides didn’t load.'
    );
    await expectNoA11yViolations(page);
    await page.unroute('**/help/guides.json');
    await panel(page).getByRole('button', { name: 'Try again' }).click();
    await expect(
      panel(page).getByRole('article', { name: 'Your pages' })
    ).toBeVisible();
  });

  test('beside the screen on a computer, over it on a phone', async ({
    page,
  }) => {
    await signIn(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/new');
    const help = page.getByRole('link', { name: 'Help: Your pages' });
    await help.click();
    await expect(panel(page)).toBeVisible();
    // A side panel: the screen beside it can still be used.
    const box = await panel(page).boundingBox();
    expect(box?.x).toBeGreaterThan(600);
    await page.getByLabel('Page name').fill('Still works');
    await expect(page.getByLabel('Page name')).toHaveValue('Still works');
    await expectNoA11yViolations(page);
    await page.getByLabel('Page name').press('Escape');
    await expect(panel(page)).toBeVisible();
    await panel(page).getByRole('button', { name: 'Close help' }).click();
    await expect(panel(page)).toBeHidden();

    await page.setViewportSize({ width: 390, height: 800 });
    await help.click();
    const sheet = await panel(page).boundingBox();
    expect(sheet?.x).toBe(0);
    expect(sheet?.width).toBe(390);
    expect(
      await panel(page).evaluate((element) => element.matches(':modal'))
    ).toBe(true);
    await expectNoSidewaysScroll(page);
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(help).toBeFocused();
  });
});
