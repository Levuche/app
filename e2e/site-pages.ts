import { randomUUID } from 'node:crypto';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { d1 } from './database';

// Several pages on one site (#22), as the specs use them: the strip of pages
// above the editor, adding one, and what can be done with the one that's
// open.

export const strip = (page: Page) => page.locator('[data-page-strip]');
export const card = (page: Page, name: string) =>
  strip(page).getByRole('link', { name: new RegExp(`^${name}`) });

/** Pictures of the strip on each width the UI review looks at. */
export async function pictures(page: Page, testInfo: TestInfo, name: string) {
  const was = page.viewportSize();
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await testInfo.attach(`${name}-${width}`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
  if (was) await page.setViewportSize(was);
}

export async function addPage(page: Page, kind: string, name?: string) {
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a page' });
  // Its row, as a person presses it: the radio itself is hidden under it.
  const radio = { name: new RegExp(`^${kind}`) };
  await dialog
    .locator('label')
    .filter({ has: page.getByRole('radio', radio) })
    .click();
  await expect(dialog.getByRole('radio', radio)).toBeChecked();
  if (name) await dialog.getByLabel('Page name').fill(name);
  await dialog.getByRole('button', { name: 'Add page', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, name ?? kind)).toHaveAttribute(
    'aria-current',
    'page'
  );
}

export async function option(page: Page, name: string, item: string) {
  await strip(page)
    .getByRole('button', { name: `Options for ${name}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Adds pages in the database, with a heading on each, shown in the menu. */
export function seedPages(workspaceId: string, titles: string[]) {
  d1(
    titles
      .map((title, at) => {
        const id = randomUUID();
        const props = JSON.stringify({ title }).replaceAll("'", "''");
        return `INSERT INTO pages (id, site_id, path, title, position)
            SELECT '${id}', id, '${title.toLowerCase().replaceAll(' ', '-')}',
              '${title}', ${at + 1} FROM sites
            WHERE workspace_id = '${workspaceId}';
          INSERT INTO blocks (id, page_id, type, props, position)
            VALUES ('${randomUUID()}', '${id}', 'section-heading', '${props}', 0);`;
      })
      .join('\n')
  );
}
