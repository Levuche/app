import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectCleanLayout } from './layout';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// Pictures of the built-in AI for its pull request's UI review, kept in CI's
// help-pictures artifact. Only on its own branch.
test.skip(
  process.env.GITHUB_REF_NAME !== 'docs/built-in-ai-pictures' ||
    Boolean(process.env.E2E_BASE_URL),
  'only for the pull request’s own pictures'
);

const OUT = join('test-results', 'help-pictures', 'built-in-ai');
const SIZES = [
  [320, 'light'],
  [390, 'light'],
  [390, 'dark'],
  [768, 'light'],
  [1024, 'light'],
  [1440, 'light'],
  [1440, 'dark'],
] as const;

test('pictures of the box and the staff screen', async ({
  page,
  request,
  isMobile,
}, testInfo) => {
  test.skip(isMobile, 'Widths are set here.');
  test.setTimeout(300_000);
  mkdirSync(OUT, { recursive: true });
  const id = await teamPage(page, request, newCreator(), {
    'e2e-staff': 'editor',
  });
  await signInAs(page, 'e2e-staff');
  const box = page.locator('[data-ask-ai]');
  const failures: string[] = [];
  for (const [width, colorScheme] of SIZES) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const shot = async (name: string) => {
      await page.screenshot({
        path: join(OUT, `${name}-${width}-${colorScheme}.png`),
      });
      try {
        await expectCleanLayout(
          page,
          testInfo,
          `${name}-${width}-${colorScheme}`
        );
      } catch (error) {
        failures.push((error as Error).message.split('\n\n')[0]);
      }
    };
    await page.goto(`${APP}/sites/${id}/edit`);
    await expect(box).toBeVisible();
    await shot('box');
    await box.getByRole('textbox').fill('be slow and say Lunch is ₹90');
    await box.getByRole('button', { name: 'Do it' }).click();
    await expect(box.locator('[data-ask-ai-steps]')).toContainText(
      'Added Text'
    );
    await shot('working');
    await expect(box.locator('[data-ask-ai-end]')).toBeVisible();
    await shot('done');
    await page.goto(`${APP}/staff/ai`);
    await shot('staff');
    await page.screenshot({
      path: join(OUT, `staff-full-${width}-${colorScheme}.png`),
      fullPage: true,
    });
  }
  expect(failures, failures.join('\n\n')).toEqual([]);
});
