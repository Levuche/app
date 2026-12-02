import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page } from '@playwright/test';

// Helpers for the specs that read a live page from the sites Worker
// (e2e/sites-worker.spec.ts, e2e/buy.spec.ts): signing in as a new creator
// and publishing a page, as e2e/report.spec.ts does.

export const APP = 'http://localhost:3100';
export const MOCK = 'http://localhost:3101';
/** The sites Worker, which playwright.config.ts starts with wrangler dev. */
export const SITES = 'http://localhost:3102';
const COOKIE = 'bb-session-id-testtest';

export const newCreator = () => `e2e-${randomUUID()}`;
export const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

export async function signInAs(page: Page, session: string) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

/**
 * A live page: made, emptied of the sections still to fill in, bought in
 * the stand-in Buildbase and published. Answers its workspace id and
 * handle; the Worker serves it at SITES/<handle>.
 */
export async function livePage(
  page: Page,
  request: APIRequestContext,
  name: string
) {
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its brand step (#18).
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const block of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: block, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${block}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  return { id, handle };
}
