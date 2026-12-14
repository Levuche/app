import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, newCreator, signInAs } from './live-page';
import { openMore } from './shell';

// The staff growth view (#464) against the stand-in Buildbase server, its
// stand-in Analytics Engine SQL API and the local D1. The staff user is
// the session "e2e-staff" (STAFF_USER_IDS in e2e/e2e.env). Skipped on a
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

const dayAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

test('a creator who isn’t staff gets not found', async ({ page }) => {
  await signInAs(page, newCreator());
  const response = await page.goto(`${APP}/staff/stats`);
  expect(response?.status()).toBe(404);
});

test('staff see every page’s growth, and can sum a day again', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Growing fast');
  const [{ id: site }] = d1<{ id: string }>(
    `SELECT id FROM sites WHERE workspace_id = '${id}'`
  );
  // Far more views yesterday than any other test page, from TikTok.
  d1(
    `INSERT INTO page_stats_daily (site_id, day, kind, dim, value, count) VALUES ('${site}', '${dayAgo(1)}', 'view', 'total', '', 900000), ('${site}', '${dayAgo(1)}', 'view', 'channel', 'tiktok', 900000), ('${site}', '${dayAgo(9)}', 'view', 'total', '', 100000)`
  );

  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff`);
  await openMore(page);
  await page
    .getByRole('navigation', { name: 'Team' })
    .getByRole('link', { name: 'Growth' })
    .click();
  await expect(page).toHaveURL(/\/staff\/stats$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Growth');
  await expect(page.locator('[data-growth-through]')).toContainText(
    'Today is from Analytics Engine'
  );
  const row = page.locator(`[data-growing="${handle}"]`);
  await expect(row).toContainText('900,000');
  await expect(row).toContainText('+800%');
  await expect(row).toContainText('TikTok');
  // The page opens as visitors see it, never anything of the creator's.
  await expect(row.getByRole('link', { name: handle })).toHaveAttribute(
    'href',
    `https://${handle}.levuche.page`
  );
  await expect(
    page.locator('[data-growth-list="channels"] [data-row="tiktok"]')
  ).toBeVisible();
  await expect(
    page.locator(`[data-growth-days] [data-day="${dayAgo(1)}"]`)
  ).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Last 7 days' }).click();
  await expect(page).toHaveURL(/range=7$/);
  await expect(page.locator('[data-growth-days] tbody tr')).toHaveCount(7);

  await page.getByLabel('Day (UTC)').fill(dayAgo(2));
  await page.getByRole('button', { name: 'Sum it again' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    `The totals for ${dayAgo(2)} were summed again.`
  );
  // Only the last 90 days can be summed, and the field says so (app#993).
  const day = page.getByLabel('Day (UTC)');
  await day.fill('1 Jan 2020');
  await day.press('Tab');
  await expect(day).toHaveAttribute('aria-invalid', 'true');
  await expect(day).toHaveAccessibleDescription(/or later/);
});
