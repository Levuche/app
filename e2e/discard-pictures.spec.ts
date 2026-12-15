import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { APP, MOCK, livePage, newCreator, signInAs } from './live-page';

/*
 * Review pictures of What changed and Discard changes (app#1062, app#1061), for the UI review in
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

test('pictures of What changed at each size', async ({
  page,
  browser,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'one run is enough');
  test.setTimeout(540_000);
  mkdirSync(OUT, { recursive: true });
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Corner Bakery');
  const site = `${APP}/sites/${id}`;
  const publish = `${site}/publish`;

  // A draft that differs in three parts: a section changed (a long name,
  // to see it wrap), a section added and the footer.
  await page.goto(`${site}/edit`);
  await page
    .getByLabel(/^Name \(needed\)$/)
    .fill('Corner Bakery and Café, open every morning from seven');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await page
    .getByRole('textbox', { name: /^Text/ })
    .fill('Only a test, to see how a longer line of words sits in the list');
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await page.goto(`${site}/settings?open=footer#footer`);
  const footer = page.locator('[data-footer-settings]');
  await footer.getByLabel('Credits').fill('Photos by Ana');
  await footer.getByRole('button', { name: 'Save footer' }).click();
  await expect(footer.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );

  const list = page.locator('[data-what-changed]');
  const all = page.locator('[data-discard-changes]');
  for (const size of SIZES) {
    await at(page, size, publish);
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await shot(page, '1-publish-with-list', size, true);
    await list.scrollIntoViewIfNeeded();
    await shot(page, '2-what-changed', size);
    await all.scrollIntoViewIfNeeded();
    await shot(page, '3-discard-all-part', size);

    // Refused: the reason, with the list still there.
    await at(page, size, `${publish}?done=discard-changed`);
    await shot(page, '4-refused', size);

    // The editor's Update sheet, with the link to the list.
    await at(page, size, `${site}/edit`);
    await page.locator('[data-open-publish]').click();
    await expect(
      page.getByRole('dialog', { name: 'Update your page' })
    ).toBeVisible();
    await shot(page, '5-editor-update-sheet', size);
  }

  // A viewer: the list, with no Discard.
  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, viewer);
  for (const size of SIZES) {
    await at(other, size, publish);
    await expect(
      other.locator('[data-what-changed]').getByRole('listitem')
    ).toHaveCount(3);
    await shot(other, '6-viewer', size, true);
  }
  await other.context().close();

  // One line discarded: the note with Put the changes back, in the list.
  await at(page, SIZES[0], publish);
  await list
    .getByRole('listitem')
    .filter({ hasText: 'Only a test' })
    .getByRole('button', { name: /^Discard/ })
    .click();
  await expect(list.locator('[data-discarded-changes]')).toBeVisible();
  for (const size of SIZES) {
    await at(page, size, `${publish}?done=discarded-part`);
    await shot(page, '7-one-discarded', size, true);
  }

  // The last ones discarded: Changes discarded says what the last one was.
  await at(page, SIZES[0], publish);
  await list
    .getByRole('listitem')
    .filter({ hasText: 'Footer' })
    .getByRole('button', { name: /^Discard/ })
    .click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await list
    .getByRole('listitem')
    .getByRole('button', { name: /^Discard/ })
    .click();
  await expect(list).toHaveCount(0);
  for (const size of SIZES) {
    await at(page, size, `${publish}?done=discarded`);
    await shot(page, '8-all-discarded', size, true);
  }
  expect(missed, missed.join('\n')).toEqual([]);
});
