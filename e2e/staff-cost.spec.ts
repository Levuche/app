import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, newCreator, signInAs } from './live-page';
import { openMore } from './shell';

// The staff running cost view (#549) against the stand-in Buildbase server
// and its stand-in GraphQL and Analytics Engine APIs (e2e/mock-buildbase.mjs).
// The staff user is the session "e2e-staff". Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const STAFF = 'e2e-staff';

test('a creator who isn’t staff gets not found', async ({ page }) => {
  await signInAs(page, newCreator());
  const response = await page.goto(`${APP}/staff/cost`);
  expect(response?.status()).toBe(404);
});

test('staff see this month’s and last month’s running cost', async ({
  page,
}) => {
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff`);
  await openMore(page);
  await page
    .getByRole('navigation', { name: 'Team' })
    .getByRole('link', { name: 'Running cost' })
    .click();
  await expect(page).toHaveURL(/\/staff\/cost$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Running cost'
  );

  const month = page.locator('[data-cost-month="this"]');
  await expect(month.getByRole('heading', { level: 2 })).toContainText(
    'so far'
  );
  // 12M requests: 2M past the 10M included, at $0.30 a million.
  const requests = month.locator('[data-cost-line="worker-requests"]');
  await expect(requests).toContainText('12,000,000');
  await expect(requests).toContainText('$0.60');
  await expect(month.locator('[data-cost-line="base"]')).toContainText('$5.00');
  // Every part read, so the total is the whole cost: 5 + 0.60 + 0 CPU.
  await expect(month.locator('[data-cost="total"]')).toContainText('Cost');
  await expect(month.locator('[data-cost="total"]')).not.toContainText(
    'at least'
  );
  await expect(month.locator('[data-cost="total"] dd')).toHaveText('$5.60');
  await expect(month.locator('[data-cost-workers]')).toContainText(
    'levuche-sites 12,000,000'
  );
  await expect(page.locator('[data-cost-month="last"]')).toBeVisible();
  await expectNoA11yViolations(page);
});
