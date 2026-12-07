import { execFileSync } from 'node:child_process';
import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, MOCK, newCreator, newHandle, SITES, signInAs } from './live-page';

// Showcase pages (#565) against the stand-in Buildbase server and the local
// D1: the Levuche team makes one, shares it, and a visitor with the link
// sees it with its banner and nothing that tracks them, while its address,
// Publish and the private preview link show nothing. The staff user is the
// session "e2e-staff" (STAFF_USER_IDS in e2e/e2e.env). Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const STAFF = 'e2e-staff';

function d1<T>(sql: string): T[] {
  const out = execFileSync(
    'npx',
    ['wrangler', 'd1', 'execute', 'DB', '--local', '--json', '--command', sql],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  ).toString();
  return (JSON.parse(out) as { results: T[] }[])[0]?.results ?? [];
}

async function makeSite(page: Page, name: string, handle: string) {
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

test('a creator who isn’t on the team gets not found', async ({ page }) => {
  await signInAs(page, newCreator());
  const response = await page.goto(`${APP}/staff/showcases`);
  expect(response?.status()).toBe(404);
});

test('a showcase opens only at its share link, with its banner and no tracking', async ({
  page,
  browser,
  request,
}) => {
  await signInAs(page, STAFF);
  const handle = newHandle();
  // The staff session makes many pages: each name is its own.
  const id = await makeSite(page, `Maya makes ${handle}`, handle);
  // A form, which a showcase never shows.
  const [{ id: home }] = d1<{ id: string }>(
    `SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND p.path = ''`
  );
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position) VALUES ('show-form-${handle}', '${home}', 'form-section', '{}', 99)`
  );

  await page.goto(`${APP}/staff`);
  await page.getByRole('link', { name: 'Showcase pages' }).click();
  await expect(page).toHaveURL(/\/staff\/showcases$/);
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page
    .getByLabel('The creator’s Instagram account')
    .fill('https://www.instagram.com/maya.makes/');
  await page.getByRole('button', { name: 'Make it a showcase' }).click();
  await expect(page.getByRole('status').first()).toContainText(
    'That page is a showcase now.'
  );
  const row = page.locator(`[data-showcase="${handle}"]`);
  await expect(row).toContainText('@maya.makes on Instagram');
  await expect(row).toContainText('Left out of the share link: Form');
  await expectNoA11yViolations(page);

  await row.getByRole('button', { name: /make a new link/ }).click();
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(/\/showcase\/[0-9a-z]{64}$/);
  const url = await field.inputValue();
  // The link is shown once and never put in the screen's address.
  expect(page.url()).not.toContain('/showcase/');

  // A visitor with the link, signed out.
  const visitor = await (await browser.newContext()).newPage();
  const asked: string[] = [];
  visitor.on('request', (one) => asked.push(one.url()));
  const response = await visitor.goto(url);
  expect(response?.status()).toBe(200);
  const headers = (await response?.allHeaders()) ?? {};
  expect(headers['x-robots-tag']).toContain('noindex');
  expect(headers['x-robots-tag']).toContain('noarchive');
  expect(headers['cache-control']).toContain('no-store');
  expect(headers['referrer-policy']).toBe('no-referrer');
  await expect(visitor.locator('meta[name="robots"]')).toHaveAttribute(
    'content',
    /noindex/
  );
  const banner = visitor.locator('[data-showcase-banner]');
  await expect(banner).toContainText('Preview only');
  await expect(banner).toContainText(
    'Made by Levuche as a preview for @maya.makes on Instagram.'
  );
  await expect(banner).toContainText('Not run by them');
  await expect(visitor.locator('[data-block="creator-header"]')).toContainText(
    'Maya makes'
  );
  await expect(visitor.locator('[data-block="form-section"]')).toHaveCount(0);
  await expect(visitor).toHaveTitle(/^Page preview/);
  await expectNoA11yViolations(visitor);
  await visitor.waitForLoadState('networkidle');
  // Nothing from Buildbase (tags, cookie banner, referral, sign-in) loaded.
  expect(asked.filter((one) => one.startsWith(MOCK))).toEqual([]);
  expect(asked.filter((one) => one.includes('/api/auth/'))).toEqual([]);
  await expect(visitor.locator('.saas-os-ui')).toHaveCount(0);

  // Its address on levuche.page shows nothing of it.
  const live = await request.get(`${SITES}/${handle}`);
  expect(await live.text()).not.toContain('Maya makes');

  // It can't be published or get a private preview link.
  await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } });
  await page.goto(`${APP}/sites/${id}/publish`);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  if (await publish.isVisible()) {
    await publish.click();
    await page.waitForURL(/[?&]done=/);
    await expect(page.getByRole('status').first()).toContainText(
      'This page is a showcase'
    );
  }
  expect(
    d1<{ v: number | null }>(
      `SELECT live_version AS v FROM sites WHERE workspace_id = '${id}'`
    )[0].v
  ).toBeNull();

  // Made ordinary again, every share link stops at once.
  await page.goto(`${APP}/staff/showcases`);
  await page
    .locator(`[data-showcase="${handle}"]`)
    .getByRole('button', { name: 'Make it an ordinary page again' })
    .click();
  await expect(page.getByRole('status').first()).toContainText(
    'ordinary page again'
  );
  expect((await visitor.goto(url))?.status()).toBe(404);
});

test('an unknown or ended share link is not found', async ({ page }) => {
  const response = await page.goto(`${APP}/showcase/${'a'.repeat(64)}`);
  expect(response?.status()).toBe(404);
});
