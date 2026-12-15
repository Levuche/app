import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { APP, livePage, newCreator, signInAs } from './live-page';

/*
 * Review pictures of Discard changes (app#1061), for the UI review in
 * levuche-ui-review: each state at 320, 390, 1024 and 1440 px, light and
 * dark. Runs only in CI on a push to a docs/discard-* branch, where the
 * Guide pictures branch job pushes test-results/help-pictures/ to
 * guide-pictures/<branch> (a session that can't run a browser fetches
 * them there). This file lives on that branch only, not in the pull
 * request. Stand-in Buildbase only, so every name in them is made up.
 */
const branch = process.env.GITHUB_REF_NAME ?? '';
test.skip(
  !branch.startsWith('docs/discard') || Boolean(process.env.E2E_BASE_URL),
  'only for the discard pictures branch, on the stand-in server'
);

const OUT = join('test-results', 'help-pictures', 'discard');
const SIZES = [320, 390, 1024, 1440].flatMap((width) =>
  (['light', 'dark'] as const).map((scheme) => ({
    width,
    height: width < 500 ? 800 : 900,
    scheme,
  }))
);
type Size = (typeof SIZES)[number];
const missed: string[] = [];

async function at(page: Page, size: Size, path: string) {
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.emulateMedia({
    colorScheme: size.scheme,
    reducedMotion: 'reduce',
  });
  await page.goto(path, { waitUntil: 'load' });
  await page
    .evaluate(() =>
      Promise.race([
        document.fonts.ready,
        new Promise((done) => setTimeout(done, 3000)),
      ])
    )
    .catch(() => {});
}

async function shot(page: Page, name: string, size: Size, fullPage = false) {
  const file = `${name}-${size.width}-${size.scheme}.png`;
  try {
    await page.waitForTimeout(400);
    await page.screenshot({
      path: join(OUT, file),
      animations: 'disabled',
      caret: 'hide',
      fullPage,
      timeout: 15_000,
    });
  } catch (error) {
    missed.push(`${file}: ${String(error).split('\n')[0]}`);
  }
}

test('pictures of Discard changes at each size', async ({
  page,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one run is enough');
  test.setTimeout(540_000);
  mkdirSync(OUT, { recursive: true });
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Corner Bakery');
  const site = `${APP}/sites/${id}`;
  const publish = `${site}/publish`;

  // A draft that differs in two parts: a section and the footer.
  await page.goto(`${site}/edit`);
  await page.getByLabel(/^Name \(needed\)$/).fill('Corner Bakery and Café');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.goto(`${site}/settings?open=footer#footer`);
  const footer = page.locator('[data-footer-settings]');
  await footer.getByLabel('Credits').fill('Photos by Ana');
  await footer.getByRole('button', { name: 'Save footer' }).click();
  await expect(footer.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );

  const section = page.locator('[data-discard-changes]');
  const dialog = page.getByRole('dialog', { name: 'Discard your changes?' });
  for (const size of SIZES) {
    await at(page, size, publish);
    await expect(section).toBeVisible();
    await shot(page, '1-publish-with-changes', size, true);
    await section.scrollIntoViewIfNeeded();
    await shot(page, '2-discard-part', size);
    await section.locator('> button').click();
    await expect(dialog).toBeVisible();
    await shot(page, '3-confirm', size);
    await page.keyboard.press('Escape');

    // Refused: the reason, with the part still there.
    await at(page, size, `${publish}?done=discard-changed`);
    await shot(page, '4-refused', size);

    // The editor's Update sheet, with the link to Publish.
    await at(page, size, `${site}/edit`);
    await page.locator('[data-open-publish]').click();
    await expect(
      page.getByRole('dialog', { name: 'Update your page' })
    ).toBeVisible();
    await shot(page, '5-editor-update-sheet', size);
  }

  // Discarded: what the screen says, and Put the changes back.
  await at(page, SIZES[0], publish);
  await section.locator('> button').click();
  await dialog.getByRole('button', { name: 'Discard changes' }).click();
  await expect(page.locator('[data-discarded-changes]')).toBeVisible();
  for (const size of SIZES) {
    await at(page, size, `${publish}?done=discarded`);
    await shot(page, '6-discarded', size, true);
    await page.locator('[data-discarded-changes]').scrollIntoViewIfNeeded();
    await shot(page, '7-discarded-part', size);
  }
  expect(missed, missed.join('\n')).toEqual([]);
});
