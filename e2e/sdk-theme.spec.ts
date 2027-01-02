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

// Buildbase's own mark, "Powered by BuildBase" (SDK 1.24.0), sits at the foot
// of the Account dialog's menu: on its menu page on a phone. Buildbase shows
// it unless the organization may hide it and has (Hide BuildBase badge in
// its console), so nothing here turns it off, and the stand-in server, which
// doesn't answer that question, gets the mark like any organization that
// hasn't. The SDK draws it in a closed shadow root, where a locator can't
// look, so this goes by three other things: the plain link the SDK keeps in
// the page under the drawn one, which says where a click came from; the room
// the mark takes; and the link's name as the browser reads it out.
for (const scheme of ['light', 'dark'] as const) {
  test(`Buildbase's Account dialog carries its mark in ${scheme}`, async ({
    page,
  }, testInfo) => {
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

    // Which app, which of its screens and which organization: its id and,
    // off production, the environment's key after it (e2e/e2e.env).
    const link = dialog.locator('a[href*="utm_campaign=powered-by"]');
    await expect(link).toHaveCount(1);
    const said = new URL((await link.getAttribute('href'))!);
    expect(said.origin).toBe('https://www.buildbase.app');
    expect(Object.fromEntries(said.searchParams)).toMatchObject({
      utm_source: 'localhost',
      utm_medium: 'sdk-badge',
      utm_campaign: 'powered-by',
      utm_content: 'settings-profile',
      utm_term: '000000000000000000000e2e-testtest',
    });

    // On a phone the dialog opens on the screen; the mark is on its menu.
    const mark = link.locator('xpath=..');
    if (!(await mark.isVisible())) {
      await dialog
        .getByRole('button', { name: 'Back', exact: true })
        .first()
        .click();
    }
    await expect(mark).toBeVisible();
    const atTheFoot = async () => {
      const box = (await mark.boundingBox())!;
      const frame = (await dialog.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(40);
      // Flush with the dialog's foot, give or take its border and padding.
      expect(
        Math.abs(box.y + box.height - (frame.y + frame.height))
      ).toBeLessThanOrEqual(12);
    };
    await atTheFoot();

    // What the browser reads out is the drawn mark, shadow root or not.
    const chrome = await page.context().newCDPSession(page);
    await expect
      .poll(async () => {
        const { nodes } = await chrome.send('Accessibility.getFullAXTree');
        return nodes
          .filter((node) => !node.ignored && node.role?.value === 'link')
          .map((node) => String(node.name?.value ?? ''))
          .filter((name) => name.includes('Powered by BuildBase'));
      })
      .toHaveLength(1);

    // A stylesheet of ours can't take it away: Buildbase decides, not the app.
    await page.addStyleTag({
      content:
        "[role='dialog'] a[href*='buildbase'], [role='dialog'] div:has(> a[href*='utm_campaign=powered-by']) { display: none !important; opacity: 0 !important; }",
    });
    await page.waitForTimeout(1500);
    await expect(mark).toBeVisible();
    await atTheFoot();

    await testInfo.attach(`buildbase-mark-${scheme}`, {
      body: await dialog.screenshot(),
      contentType: 'image/png',
    });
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

// Buildbase has a Webhooks screen of its own since SDK 1.26.0, on for the
// stand-in server as it is for Levuche. A page sends its events from Settings
// > Other apps, so an owner, who may open every screen, isn't offered it.
test('the Account dialog has no second place to send events from', async ({
  page,
}) => {
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Events page');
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

  // On a phone the dialog opens on the screen; its menu is a step back.
  const back = dialog.getByRole('button', { name: 'Back', exact: true });
  if (await back.first().isVisible()) await back.first().click();
  // The page's own screens are in the menu, so its settings have come.
  for (const name of ['Members', 'Notifications'])
    await expect(
      dialog.getByRole('button', { name, exact: true })
    ).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Webhooks', exact: true })
  ).toHaveCount(0);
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
