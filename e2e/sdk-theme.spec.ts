import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { accountButton, siteSwitcher } from './shell';

// Buildbase's own dialogs (Account, Switch workspace) wear Levuche's
// colours: the .saas-os-ui block in src/app/globals.css. They open against
// the stand-in Buildbase server, which only runs with a local build.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

/** --lv-primary and --lv-surface, as the browser reports a colour. */
const TOKENS = {
  light: { primary: 'rgb(36, 37, 122)', surface: 'rgb(246, 247, 253)' },
  dark: { primary: 'rgb(255, 182, 39)', surface: 'rgb(20, 21, 58)' },
} as const;

/** Within 1 of each channel: the SDK takes HSL, rounded to one decimal. */
const near = (seen: string, token: string) => {
  const parts = (colour: string) => colour.match(/\d+/g)!.map(Number);
  const [a, b] = [parts(seen), parts(token)];
  return a.length === b.length && a.every((n, i) => Math.abs(n - b[i]) <= 1);
};

for (const scheme of ['light', 'dark'] as const) {
  test(`Buildbase's Account dialog is in Levuche's ${scheme} colours`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page
      .context()
      .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
    await page.goto('/new');
    await (await accountButton(page)).click();
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: 'Account' })
    ).toBeVisible();

    const save = dialog.getByRole('button', { name: 'Save' });
    const seen = {
      primary: await save.evaluate(
        (el) => getComputedStyle(el).backgroundColor
      ),
      surface: await dialog.evaluate(
        (el) => getComputedStyle(el).backgroundColor
      ),
    };
    expect(near(seen.primary, TOKENS[scheme].primary), seen.primary).toBe(true);
    expect(near(seen.surface, TOKENS[scheme].surface), seen.surface).toBe(true);
    await expectNoA11yViolations(page);
  });
}

// The members bar was read out as the raw message "{hasSeatPricing, select,
// true {Seats} other {Members}}" (#1266).
test('no name in the Members screen is a raw message', async ({ page }) => {
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Members page');
  await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`/sites/${id}/settings?open=team`);
  await page.locator('[data-site-setting="users"]').click();
  const dialog = page.getByRole('dialog').filter({ visible: true });
  await expect(
    dialog.getByRole('heading', { name: 'Workspace Members' })
  ).toBeVisible();
  const names = await dialog
    .locator('[aria-label]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')));
  expect(names.filter((name) => name?.includes('{'))).toEqual([]);
  expect(await dialog.innerText()).not.toContain('{');
});

// The SDK (Tailwind 3) and the app (Tailwind 4) both answer
// -translate-y-1/2, which moved this icon up twice (globals.css, fix 1).
test('the search icon in Switch workspace sits in the middle of its field', async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  for (const name of ['Icon one', 'Icon two']) {
    await page.goto('/new');
    await page.getByLabel('Page name').fill(name);
    await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
  }
  await siteSwitcher(page).click();
  const field = page.getByRole('dialog').getByPlaceholder('Search workspaces');
  await expect(field).toBeVisible();
  const box = (await field.boundingBox())!;
  const icon = (await field.locator('xpath=../*[name()="svg"]').boundingBox())!;
  const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
  expect(Math.abs(middle(icon) - middle(box))).toBeLessThanOrEqual(1);
});
