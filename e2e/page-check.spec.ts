import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout } from './layout';
import { APP, livePage, newCreator, setRole, signInAs } from './live-page';

/*
 * The page check on Home (#1650, src/lib/page-check.ts, which has the unit
 * tests of each line): folded, ticking itself as the page is filled in, each
 * open line leading to the place to fix it, and nothing for a viewer.
 */
/**
 * The card, once it's in its place: it streams in after the rest of Home, and
 * for a moment the browser holds it a second time, out of sight.
 */
const checkOn = (page: Page) =>
  page.locator('[data-page-check]').filter({ visible: true });

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase to sign in and pay.'
);

test('Home lists what a page still misses, and a line ticks once it is there', async ({
  page,
  request,
}) => {
  test.setTimeout(180_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Mia Rao');
  const home = `${APP}/sites/${id}`;
  await page.goto(home);
  const check = checkOn(page);
  const line = (name: string) => check.locator(`[data-check="${name}"]`);

  // Folded, it says how far it is and what's next.
  await expect(check).toContainText(
    'Next: Your name, and a line that says what you do'
  );
  await expect(line('intro')).toBeHidden();
  const count = check.locator('[data-page-check-count]');
  const before = Number((await count.innerText()).split(' ')[0]);
  await check.locator('summary').click();
  await expect(line('intro')).toHaveAttribute('data-done', 'false');
  await expect(line('search')).toHaveAttribute('data-done', 'true');
  await expectNoA11yViolations(page);

  // The line leads to the profile's settings.
  await line('intro').getByRole('link').click();
  await expect(page).toHaveURL(/\/edit\?block=/);
  await page.getByLabel(/^Tagline/).fill('Wedding photographer in Pune');
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  // It ticks from the latest changes, published or not, and the tagline is
  // the page's description too.
  await page.goto(home);
  await check.locator('summary').click();
  await expect(line('intro')).toHaveAttribute('data-done', 'true');
  await expect(line('description')).toHaveAttribute('data-done', 'true');
  await expect(count).toContainText(`${before + 2} of `);

  // Hidden from search: the line opens, and its button goes to the setting.
  await page.goto(`${home}/settings?open=search#search`);
  await page
    .locator('[data-more="search"]')
    .getByRole('button', { name: 'Hide from search' })
    .click();
  await expect(page.locator('[data-more="search"]')).toContainText(
    'asks search engines not to list it'
  );
  await page.goto(home);
  await expect(check).toContainText(
    'Next: Google and others may list your page'
  );
  await check.locator('summary').click();
  await expect(line('search').getByRole('link')).toHaveAttribute(
    'href',
    `/sites/${id}/settings?open=search#search`
  );
});

test('the open list holds together at every width, in light and dark', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'Widths are set here.');
  test.setTimeout(240_000);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Page check');
  for (const colorScheme of ['light', 'dark'] as const)
    for (const width of [320, 390, 1024, 1440]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${APP}/sites/${id}`);
      const check = checkOn(page);
      await check.locator('summary').click();
      await expect(check.locator('[data-check="questions"]')).toBeVisible();
      await expectCleanLayout(
        page,
        testInfo,
        `page-check-${colorScheme}-${width}`
      );
      await testInfo.attach(`page-check-${colorScheme}-${width}`, {
        body: await check.screenshot(),
        contentType: 'image/png',
      });
    }
});

test('an editor sees the page check without the owner’s lines, a viewer none of it', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const editor = newCreator();
  const viewer = newCreator();
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Team check');
  await setRole(request, id, editor, 'editor');
  await setRole(request, id, viewer, 'viewer');

  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}`);
  const check = checkOn(page);
  await check.locator('summary').click();
  await expect(
    check.locator('[data-check="intro"]').getByRole('link')
  ).toBeVisible();
  await expect(check.locator('[data-page-check-domain]')).toHaveCount(0);

  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}`);
  await expect(
    page.getByRole('heading', { name: 'Your link', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-page-check]')).toHaveCount(0);
});
