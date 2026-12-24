import { expect, test } from '@playwright/test';
import { APP, newCreator, newHandle, signInAs } from './live-page';

// The affiliate who brought a new page (Levuche affiliate program): Make a
// page sends the code this browser kept from a ?ref= link, and the page is
// made as usual. Saving it is checked in src/lib/db.test.ts. Against the
// stand-in Buildbase server; skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** Where Buildbase's SDK keeps the referral for the e2e environment. */
const KEY = 'bb_referral:000000000000000000000e2e-testtest';

test('Make a page sends the affiliate code the browser kept', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const clickedAt = Date.now() - 60_000;
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [
      KEY,
      JSON.stringify({
        token: 'e2e-token',
        code: 'MAYA',
        programId: 'e2e-program',
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        clickedAt,
      }),
    ] as const
  );
  await page.goto(`${APP}/new`);
  await expect(page.locator('input[name="ref"]')).toHaveValue('MAYA');
  await expect(page.locator('input[name="refAt"]')).toHaveValue(
    String(clickedAt)
  );
  await page.getByLabel('Page name').fill('Referred page');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
});

test('without a kept referral, Make a page sends none', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new`);
  await expect(page.getByLabel('Page name')).toBeVisible();
  await expect(page.locator('input[name="ref"]')).toHaveCount(0);
});
