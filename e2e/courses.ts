import { type APIRequestContext, expect, type Page } from '@playwright/test';
import { d1 } from './database';
import { APP, teamPage, type TeamRole } from './live-page';

// Helpers for the specs of courses (docs/COURSES.md): a page that sells, and
// a course made on its New course screen.

/**
 * A new page whose owner may sell. Agreeing to the Seller terms is no test's
 * to do, so the page's seller, a made-up one, is set in the database.
 */
export async function teachingPage(
  page: Page,
  request: APIRequestContext,
  owner: string,
  team: Record<string, TeamRole> = {}
) {
  const id = await teamPage(page, request, owner, team);
  d1(
    `UPDATE sites SET selling_allowed = 1,
       seller_ref = 'made-up-' || substr(id, 1, 40)
       WHERE workspace_id = '${id}';
     UPDATE ops_flags SET value = 1 WHERE name = 'selling';`
  );
  return id;
}

export const coursesOf = (id: string) => `${APP}/sites/${id}/selling/courses`;

/** Makes a course as a creator does; leaves the page on its outline. */
export async function makeCourse(page: Page, id: string, title: string) {
  await page.goto(`${coursesOf(id)}/new`);
  await page.getByLabel('What is it called?').fill(title);
  await page
    .getByLabel('Subject')
    .selectOption({ label: 'Cooking and baking' });
  await page.getByRole('radio', { name: 'For fun, or a hobby' }).check();
  await page.getByRole('radio', { name: 'Recorded videos or sound' }).check();
  await page
    .getByRole('radio', { name: 'No, they learn on their own' })
    .check();
  await page.getByRole('button', { name: 'Make the course' }).click();
  await expect(page).toHaveURL(/\/selling\/courses\/[a-z0-9]{20}$/);
  return page.url().split('/').at(-1)!;
}

/** The outline's rows in order: each level, a colon and its name. */
export const outlineOf = (page: Page) =>
  page.locator('[data-outline-list] > li').evaluateAll((rows) =>
    rows.map((row) => {
      const title = row.querySelector('[data-title]') ?? row;
      return `${row.getAttribute('data-level')}:${title.textContent?.trim()}`;
    })
  );

/** Everything on the outline is kept. */
export const outlineSaved = (page: Page) =>
  expect(page.locator('[data-outline]')).toHaveAttribute(
    'data-outline-state',
    'saved'
  );
