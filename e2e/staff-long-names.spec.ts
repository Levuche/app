import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { APP, newCreator, signInAs } from './live-page';
import { closeMore, openMore } from './shell';

// The staff screen on a phone with a page address as long as one can be
// (30 letters, HANDLE.max): a button that names the page wraps inside its
// card, so the screen never scrolls sideways and the tab bar stays
// pressable. A "Turn selling back on for …" button that didn't wrap once
// ran wider than the phone and covered More (#1231). Skipped on a deployed
// preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

// In STAFF_USER_IDS in e2e/e2e.env.
const STAFF = 'e2e-staff';

test('a button naming a long page address wraps on a phone', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'phone', 'The phone layout only.');
  const handle = `t-${randomUUID().replaceAll('-', '').slice(0, 28)}`;
  expect(handle).toHaveLength(30);

  await signInAs(page, newCreator());
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('A long address');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);

  // Staff turn selling off for it, so it's listed with a button that
  // names it.
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff`);
  await page.getByLabel('Page address to turn selling off for').fill(handle);
  await page
    .getByRole('button', { name: 'Turn selling off for this page' })
    .click();
  const turnOn = page.getByRole('button', {
    name: `Turn selling back on for ${handle}`,
  });
  await expect(turnOn).toBeVisible();

  // Nothing runs wider than the screen, the button included.
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  const box = await turnOn.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x + box!.width).toBeLessThanOrEqual(innerWidth);

  // The tab bar's More still opens.
  await openMore(page);
  await closeMore(page);

  // And back on, so the list is as it was for the specs that share it.
  await turnOn.click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Selling is back on for that page.'
  );
  await expect(page.locator(`[data-selling-off="${handle}"]`)).toHaveCount(0);
});
