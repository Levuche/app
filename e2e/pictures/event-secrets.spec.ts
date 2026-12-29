import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { d1 } from '../database';
import { APP, newCreator, teamPage } from '../live-page';

// Pictures of Settings > Send events to other apps, for review only. This
// branch is never merged.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one browser is enough');
});
test.use({
  viewport: { width: 1100, height: 860 },
  deviceScaleFactor: 1.5,
  colorScheme: 'light',
});

const N8N = 'https://maya.app.n8n.cloud/webhook/e2e-app-200';
const once = (page: Page) =>
  page.getByRole('dialog', { name: 'Copy this secret now' });
const app = (page: Page) => page.locator('[data-app]');

async function shot(page: Page, name: string, top?: string) {
  if (top)
    await page
      .locator(top)
      .first()
      .evaluate((element) => {
        element.scrollIntoView({ block: 'start' });
        window.scrollBy(0, -72);
      });
  await page.waitForTimeout(600);
  await page.screenshot({
    path: join('test-results', 'help-pictures', `${name}.png`),
    caret: 'hide',
  });
}

async function open(page: Page, request: Parameters<typeof teamPage>[1]) {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/other-apps`);
  return id;
}

async function add(page: Page, url: string) {
  const form = page.locator('[data-add-app]');
  await form.getByLabel('Address from the other app').fill(url);
  await form.getByRole('button', { name: 'Add address' }).click();
  await expect(once(page)).toBeVisible();
}

test('adding', async ({ page, request, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, request);
  await shot(page, '01-add');
  const form = page.locator('[data-add-app]');
  await form
    .getByLabel('Address from the other app')
    .fill('https://127.0.0.1/hook');
  await form.getByRole('button', { name: 'Add address' }).click();
  await expect(form.getByText('That address can’t be used.')).toBeVisible();
  await shot(page, '02-bad-address', '[data-add-app]');
  await add(page, N8N);
  await shot(page, '03-secret-once');
  await once(page).getByRole('button', { name: 'Copy secret' }).click();
  await expect(once(page).getByText('Copied')).toBeVisible();
  await shot(page, '04-copied');
  await once(page).getByRole('button', { name: 'Done' }).click();
  await shot(page, '05-added', '[data-apps]');
});

test('testing', async ({ page, request }) => {
  await open(page, request);
  await add(page, N8N);
  await page.keyboard.press('Escape');
  await shot(page, '06-not-copied', '[data-apps]');
  await app(page).getByRole('button', { name: 'Send a test to' }).click();
  await expect(app(page)).toContainText('It works');
  await page.waitForTimeout(4500);
  await shot(page, '07-test-works', '[data-apps]');
});

test('refused', async ({ page, request }) => {
  await open(page, request);
  await add(page, 'https://hook.eu1.make.com/e2e-app-401');
  await shot(page, '08-secret-make');
  await page.keyboard.press('Escape');
  await app(page).getByRole('button', { name: 'Send a test to' }).click();
  await expect(app(page)).toContainText('refused it');
  await page.waitForTimeout(4500);
  await shot(page, '09-test-refused', '[data-apps]');
});

test('a new secret', async ({ page, request }) => {
  await open(page, request);
  await add(page, N8N);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(4500);
  await app(page)
    .getByRole('button', { name: 'Make a new secret for' })
    .click();
  await shot(page, '10-new-secret-question');
  await page
    .getByRole('dialog', { name: 'Make a new secret?' })
    .getByRole('button', { name: 'Make a new secret' })
    .click();
  await expect(once(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await shot(page, '10b-new-secret-made', '[data-apps]');
  await page.waitForTimeout(4500);
  await app(page).getByRole('button', { name: 'Change what' }).click();
  await shot(page, '10c-change-events', '[data-app]');
  await app(page).getByText('Someone answers a form').last().click();
  await app(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(app(page)).toContainText('Choose at least one event');
  await shot(page, '10d-no-event', '[data-app]');
  await app(page).getByLabel('Something is sold').check({ force: true });
  await app(page).getByRole('button', { name: 'Save', exact: true }).click();
  await shot(page, '10e-saved', '[data-app]');
});

test('removing', async ({ page, request }) => {
  await open(page, request);
  await add(page, N8N);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(4500);
  await app(page).getByRole('button', { name: 'Remove maya' }).click();
  await shot(page, '11-remove-question');
  await page.getByRole('button', { name: 'Stop and remove' }).click();
  await expect(app(page)).toHaveCount(0);
  await shot(page, '12-removed');
});

test('stopped, and what went', async ({ page, request }) => {
  const id = await open(page, request);
  await add(page, 'https://hooks.zapier.com/hooks/catch/1/e2e-app-404');
  await shot(page, '13-secret-zapier');
  await page.keyboard.press('Escape');
  await app(page).getByRole('button', { name: 'Send a test to' }).click();
  await expect(app(page)).toContainText('nothing at this address');
  d1(
    `UPDATE event_addresses SET paused_at = '2026-12-29T06:00:00.000Z' WHERE site_id IN (SELECT id FROM sites WHERE workspace_id = '${id}')`
  );
  await page.reload();
  await shot(page, '14-stopped', '[data-apps]');
  await page.waitForTimeout(1000);
  await page.locator('[data-sends]').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot(page, '15-sent-list');
  await app(page).getByRole('button', { name: 'Start again' }).click();
  await shot(page, '15b-started-again', '[data-apps]');
});

test.describe('on a phone, dark', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    hasTouch: true,
  });
  test('phone', async ({ page, request }) => {
    await open(page, request);
    await add(page, N8N);
    await shot(page, '16-phone-secret');
    await page.keyboard.press('Escape');
    await app(page).getByRole('button', { name: 'Send a test to' }).click();
    await expect(app(page)).toContainText('It works');
    await page.waitForTimeout(4500);
    await shot(page, '17-phone-card', '[data-apps]');
  });
});
