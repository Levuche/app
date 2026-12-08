import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { newCreator, teamPage } from './live-page';

/*
 * The help guides' pictures (#37): one run through the main screens on a
 * computer, taking a picture of each at 1280 × 800 (PICTURE_SIZE in
 * src/lib/help.ts) into test-results/help-pictures/. CI keeps them as the
 * "help-pictures" artifact of the End-to-end tests job; to change a guide's
 * picture, take that file into public/guide-pictures/ under the same name.
 *
 * It checks nothing the other tests don't, so a screen that changes only
 * needs a new picture, not a fix here. Against the stand-in Buildbase
 * server only, and only on the desktop project.
 */
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);
test.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
const OUT = join('test-results', 'help-pictures');
const DEV_SITE = 'https://dev.levuche.com';
const LIVE_SITE = 'https://levuche.com';

async function picture(page: Page, name: string) {
  // Let late fonts and pictures settle, so the picture is the screen at rest.
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: join(OUT, `${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  });
}

/** Scrolls a part of the screen to near the top, so the picture shows it. */
async function toTop(page: Page, selector: string) {
  await page
    .locator(selector)
    .first()
    .evaluate((element) => {
      element.scrollIntoView({ block: 'start' });
      window.scrollBy(0, -24);
    });
}

/**
 * Rings a part of the screen in the brand colour, with a numbered badge when
 * a guide's steps refer to it, so the picture shows where to look or press
 * (docs style: website#216). One mark at a time; `unmark` takes it off.
 */
async function mark(page: Page, selector: string, badge?: number) {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) throw new Error(`Nothing to mark at ${selector}`);
  await page.evaluate(
    ({ box, badge }) => {
      document.querySelector('[data-guide-mark]')?.remove();
      const style = getComputedStyle(document.documentElement);
      const colour = style.getPropertyValue('--lv-primary').trim() || '#d9480f';
      const ring = document.createElement('div');
      ring.dataset.guideMark = '';
      const gap = 6;
      Object.assign(ring.style, {
        position: 'fixed',
        left: `${box.x - gap}px`,
        top: `${box.y - gap}px`,
        width: `${box.width + gap * 2}px`,
        height: `${box.height + gap * 2}px`,
        border: `3px solid ${colour}`,
        borderRadius: '12px',
        boxShadow: '0 0 0 4px rgb(255 255 255 / 0.7)',
        pointerEvents: 'none',
        zIndex: '2147483647',
      });
      if (badge) {
        const dot = document.createElement('span');
        dot.textContent = String(badge);
        Object.assign(dot.style, {
          position: 'absolute',
          left: '-14px',
          top: '-14px',
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          background: colour,
          color: '#fff',
          font: '600 15px/28px system-ui, sans-serif',
          textAlign: 'center',
        });
        ring.append(dot);
      }
      document.body.append(ring);
    },
    { box, badge }
  );
}

const unmark = (page: Page) =>
  page.evaluate(() => document.querySelector('[data-guide-mark]')?.remove());

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

test('a picture of each main screen, for the guides', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  // The example previews draw pictures from the dev website, which is
  // behind team sign-in in CI; take the same files from levuche.com, so
  // the guide shows them and not broken-picture icons.
  await page.route('https://dev.levuche.com/examples/**', async (route) => {
    const url = route.request().url().replace(DEV_SITE, LIVE_SITE);
    try {
      await route.fulfill({ response: await route.fetch({ url }) });
    } catch {
      await route.abort();
    }
  });

  // Starting from an example: the picker on Make a page, then the example
  // chosen (sites.md, "Start from an example").
  await page.goto('/new');
  // Each card's link covers the card; the drawn page beside it has inert
  // links of its own, so pick the card's link by its role (editor.spec.ts).
  const examples = page.locator('[data-example-list]').getByRole('link');
  await expect(examples.first()).toBeVisible();
  await toTop(page, '[data-example-picker]');
  await mark(page, '[data-example-list] li', 1);
  await picture(page, 'new-example-picker');
  await unmark(page);
  await examples.first().click();
  await expect(page.getByTestId('example-choice')).toBeVisible();
  await mark(page, '[data-testid="example-choice"]', 2);
  await picture(page, 'new-example-choice');
  await unmark(page);

  // Make two pages, as a new creator would: with one, the app opens it
  // straight away, and the list of pages has nothing to show.
  const makePage = async (name: string) => {
    await page.goto('/new');
    await page.getByLabel('Page name').fill(name);
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
    return page
      .url()
      .split('/sites/')[1]
      .replace(/\/brand\?start=1$/, '');
  };
  const id = await makePage('Corner Bakery');
  await makePage('Weekend Market');

  await page.goto(`/sites/${id}/brand`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Brand' })
  ).toBeVisible();
  await picture(page, 'brand-tab');

  await page.goto('/');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Your pages' })
  ).toBeVisible();
  await picture(page, 'sites-your-pages');

  // The editor, with the starting sections; then only the profile, so the
  // page can be published.
  await page.goto(`/sites/${id}/edit`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edit your page' })
  ).toBeVisible();
  await picture(page, 'editing-editor');
  for (const section of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: section, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${section}` }).click();
    await saved(page);
  }

  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
  await page.goto(`/sites/${id}/publish`);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeVisible();
  await page.getByLabel('Note (optional)').fill('My first page');
  await picture(page, 'publishing-publish');
  await publish.click();
  await page.waitForURL(/[?&]done=/);

  await page.goto(`/sites/${id}/settings?open=versions`);
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await toTop(page, '#versions');
  await picture(page, 'versions-list');

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  await expect(page.getByRole('link', { name: /\/draft\// })).toBeVisible();
  await toTop(page, '#private');
  await picture(page, 'preview-link-on');

  await page.goto(`/sites/${id}/settings?open=links`);
  await expect(
    page.getByRole('form', { name: 'New short link' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="links"]');
  await picture(page, 'short-links-new');

  await page.goto(`/sites/${id}/settings?open=policies`);
  await expect(
    page.getByRole('link', { name: 'Help: Your policies' })
  ).toBeVisible();
  await toTop(page, '[data-setting-row="policies"]');
  await picture(page, 'policies-cards');

  await page.goto('/agents');
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI agents' })
  ).toBeVisible();
  await picture(page, 'ai-agents-screen');
});

test('pictures of the own-domain screens, for its guide', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.setTimeout(120_000);
  // The stand-in Cloudflare and DNS (DOMAINS_STANDIN) answer the checks; a
  // made-up name keeps any real domain out of the guide.
  const host = 'www.yourname.com';
  const id = await teamPage(page, request, newCreator());
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });

  // 1. The offer, with what changes and what stays (own-domain.md, "Add").
  await page.goto(`/sites/${id}/domain`);
  const add = page.getByRole('button', {
    name: /^Add your own domain, \S+ a year$/,
  });
  await expect(add).toBeVisible();
  await mark(page, '[data-domain-preview]', 1);
  await picture(page, 'domain-offer');
  await unmark(page);

  // 2. Paid: the domain typed in.
  await add.click();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/domain\\?done=paid`));
  const field = page.getByLabel('Domain', { exact: true });
  await field.fill(host);
  await mark(page, 'form:has(input[name="domain"])', 2);
  await picture(page, 'domain-type');
  await unmark(page);

  // 3. The two records to set at the domain's provider.
  await page.getByRole('button', { name: 'Add domain' }).click();
  await expect(page.locator('[data-record="cname"]')).toBeVisible();
  await toTop(page, ':is(h2, h3):text-is("www.yourname.com")');
  await mark(page, 'table:has([data-record="txt"])', 3);
  await picture(page, 'domain-records');
  await unmark(page);

  // 4. Checked and live, with the renewal date.
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.locator('[data-domain-state="live"]')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-domain-check][data-done]')).toHaveCount(3);
  await mark(page, '[data-domain-year]', 4);
  await picture(page, 'domain-live');
  await unmark(page);

  // 5. The year ended: the domain stays connected and forwards.
  await request.post(`${MOCK}/e2e/domain-ended`, { data: { workspaceId: id } });
  await page.goto(`/sites/${id}/domain`);
  await expect(page.locator('[data-domain-state="lapsed"]')).toBeVisible();
  await mark(page, 'button:has-text("Turn your domain back on")');
  await picture(page, 'domain-lapsed');
  await unmark(page);

  // Removed, so the next run can use the same made-up name.
  await page.getByText('Remove domain', { exact: true }).click();
  await page.getByRole('button', { name: `Remove ${host}` }).click();
  await expect(page.getByText(/^Domain removed\./)).toBeVisible();
});
