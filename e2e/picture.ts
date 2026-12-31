import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';

/**
 * Kept with the help guides' pictures (ci.yml), so the screens can be looked
 * at without running a browser. Without `view` or `at` it's the whole page,
 * on a screen as tall as the page, so a menu that stays put is drawn once and
 * in its place. `view` keeps to what fits on the screen, and `at` also brings
 * a part of it into the middle. Messages at the bottom are closed first, but
 * for the newest one with `toast`.
 */
export async function picture(
  page: Page,
  info: TestInfo,
  name: string,
  { view, at, toast }: { view?: boolean; at?: Locator; toast?: boolean } = {}
) {
  const close = page.locator('[data-toast]').getByRole('button');
  while ((await close.count()) > (toast ? 1 : 0)) {
    const left = await close.count();
    await close.first().click();
    await page.waitForFunction(
      (n) => document.querySelectorAll('[data-toast] button').length < n,
      left
    );
  }
  const size = page.viewportSize();
  if (at)
    await at.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  else if (!view && size) {
    const height = await page.evaluate(
      () => document.documentElement.scrollHeight
    );
    await page.setViewportSize({
      width: size.width,
      height: Math.max(size.height, height),
    });
  }
  await page.screenshot({
    path: join(
      'test-results',
      'help-pictures',
      'tools',
      `${name}-${info.project.name}.png`
    ),
    animations: 'disabled',
  });
  // In dark too, on this pictures branch.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(250);
  await page.screenshot({
    path: join(
      'test-results',
      'help-pictures',
      'tools',
      `${name}-dark-${info.project.name}.png`
    ),
    animations: 'disabled',
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(150);
  if (size) await page.setViewportSize(size);
}
