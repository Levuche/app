import { join } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';

/**
 * Kept with the help guides' pictures (ci.yml), so the screens can be looked
 * at without running a browser. `view` keeps to what fits on the screen, for
 * what floats over the page.
 */
export async function picture(
  page: Page,
  info: TestInfo,
  name: string,
  view = false
) {
  await page.screenshot({
    path: join(
      'test-results',
      'help-pictures',
      'tools',
      `${name}-${info.project.name}.png`
    ),
    fullPage: !view,
    animations: 'disabled',
  });
}
