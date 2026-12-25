import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect, type Page } from '@playwright/test';

// Helpers for the specs that read a live page from the sites Worker
// (e2e/sites-worker.spec.ts, e2e/buy.spec.ts): signing in as a new creator
// and publishing a page, as e2e/report.spec.ts does.

export const APP = 'http://localhost:3100';
export const MOCK = 'http://localhost:3101';
/** The sites Worker, which playwright.config.ts starts with wrangler dev. */
export const SITES = 'http://localhost:3102';
export const COOKIE = 'bb-session-id-testtest';

export const newCreator = () => `e2e-${randomUUID()}`;
export const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

export async function signInAs(page: Page, session: string) {
  await page.goto('about:blank');
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

/**
 * A page ready to publish and not bought: made, and emptied of the sections
 * still to fill in. Answers its workspace id and handle.
 */
export async function draftPage(page: Page, name: string) {
  const handle = newHandle();
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18).
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const block of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: block, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${block}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  return { id, handle };
}

/**
 * A live page: a draftPage bought in the stand-in Buildbase and published.
 * Answers its workspace id and handle; the Worker serves it at
 * SITES/<handle>.
 */
export async function livePage(
  page: Page,
  request: APIRequestContext,
  name: string
) {
  const { id, handle } = await draftPage(page, name);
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

/** A teammate's role, as the stand-in Buildbase server takes it. */
export type TeamRole = 'admin' | 'editor' | 'viewer';

/**
 * A new page made by `owner`, with each of `team` (session: role) added as
 * an accepted invitation would (#441). Leaves `page` signed in as the
 * owner, on the page's first step. Answers its workspace id.
 */
export async function teamPage(
  page: Page,
  request: APIRequestContext,
  owner: string,
  team: Record<string, TeamRole> = {}
) {
  await signInAs(page, owner);
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Team page');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  for (const [session, role] of Object.entries(team))
    await setRole(request, id, session, role);
  return id;
}

/** Gives a teammate `role` on the page, or with null takes them off it. */
export async function setRole(
  request: APIRequestContext,
  workspaceId: string,
  session: string,
  role: TeamRole | null
) {
  const answer = role
    ? await request.post(`${MOCK}/e2e/members`, {
        data: { workspaceId, session, role },
      })
    : await request.delete(`${MOCK}/e2e/members`, {
        data: { workspaceId, session },
      });
  expect(answer.ok(), `${session}: ${role}`).toBe(true);
}
