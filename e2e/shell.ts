import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The app shell (app#839) in tests: from 768 px a page's places are in the
 * side menu, on a phone four of them are in the tab bar and the rest under
 * More, with the team's screens, the app's and the account.
 */

/** A page's menu: the side menu from 768 px, the tab bar on a phone. */
export const pageMenu = (page: Page) =>
  page.getByRole('navigation', { name: 'Your page' });

/** Opens More on a phone, if it's there and closed; nothing from 768 px. */
export async function openMore(page: Page) {
  const more = page.locator('[data-tab-bar]').getByRole('button', {
    name: 'More',
  });
  if (!(await more.isVisible())) return;
  if (await page.locator('[data-more-sheet]').isVisible()) return;
  await more.click();
  await expect(page.locator('[data-more-sheet]')).toBeVisible();
}

/** A place in the page's menu, shown: under More on a phone if need be. */
export async function pagePlace(page: Page, name: string): Promise<Locator> {
  const menu = pageMenu(page);
  await expect(menu).toBeVisible();
  const link = menu.getByRole('link', { name, exact: true });
  if (!(await link.isVisible())) await openMore(page);
  return link;
}

/** The account button, at the foot of the side menu or under More. */
export async function accountButton(page: Page, name = 'Sam Rivera') {
  await openMore(page);
  return page.getByRole('button', { name, exact: true });
}

/** Shuts More on a phone if it's open, so it covers nothing after a look. */
export async function closeMore(page: Page) {
  const sheet = page.locator('[data-more-sheet]');
  if (!(await sheet.isVisible())) return;
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
}

/** The place the screen belongs to is marked current, then More is shut. */
export async function expectHere(page: Page, name: string) {
  await expect(await pagePlace(page, name)).toHaveAttribute(
    'aria-current',
    'page'
  );
  await closeMore(page);
}

/**
 * The page pill that opens Buildbase's switcher: in the side menu from
 * 768 px, in the top bar on a phone. Its name is the page's name and its
 * state ("Bakery Not live yet"), so match it with toContainText.
 */
export const siteSwitcher = (page: Page) =>
  page.locator('[data-site-switcher]').getByRole('button');
