import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Arranging a page's sections on each screen (#9), against the stand-in
// Buildbase server and a local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

async function openEditor(page: Page, name: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([{ name: COOKIE, value: `e2e-${randomUUID()}`, url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(`t-${randomUUID().slice(0, 8)}`);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  await page.goto(page.url().replace(/\/brand\?start=1$/, '/edit'));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
}

/** Below the wide layout, the preview is behind the bottom bar's switch. */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-bar]')
    .getByRole('button', { name: 'Preview', exact: true });
  if (await show.isVisible()) await show.click();
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

async function arrangeOnComputer(page: Page) {
  await seePreview(page);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Computer' })
    .click();
  await expect(page.locator('[data-arrange="desktop"]')).toBeVisible();
}

const links = (page: Page) =>
  page.locator('[data-arrange-section][data-arrange-place^="Links:"]');

test('a creator resizes a section on the computer screen, and it stays (#9)', async ({
  page,
}) => {
  await openEditor(page, 'Arranged');
  await arrangeOnComputer(page);
  await expectNoA11yViolations(page);
  const startOver = page.getByRole('button', { name: 'Start over' });
  await expect(startOver).toBeDisabled();

  // Shift and an arrow key resize the section the keyboard is on, and
  // screen readers hear where it is now.
  const wide = Number(
    /(\d+) columns wide/.exec(
      (await links(page).getAttribute('data-arrange-place'))!
    )![1]
  );
  await links(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  const narrower = new RegExp(`^Links: .*${wide - 1} columns wide`);
  await expect(page.locator('[data-arrange-said]')).toHaveText(narrower);
  await expect(links(page)).toHaveAttribute('data-arrange-place', narrower);
  await expect(startOver).toBeEnabled();
  await saved(page);

  // Still so after a reload: it was saved with the draft.
  await page.reload();
  await arrangeOnComputer(page);
  await expect(links(page)).toHaveAttribute('data-arrange-place', narrower);

  // The phone keeps its own arrangement.
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Phone' })
    .click();
  await expect(page.locator('[data-arrange="phone"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start over' })).toBeDisabled();
});

test('each tile says what it holds, so one is told from the next (#531)', async ({
  page,
}) => {
  await openEditor(page, 'Told apart');
  await arrangeOnComputer(page);
  // The profile's tile says the page's own name over its kind.
  const tiles = page.locator('[data-arrange-section]');
  const profile = tiles.filter({
    has: page.locator('[data-arrange-holds]', { hasText: 'Told apart' }),
  });
  await expect(profile).toHaveCount(1);
  // Screen readers still hear the kind, the place and the size.
  await expect(profile).toHaveAttribute(
    'data-arrange-place',
    /: column \d+, row \d+, \d+ columns? wide, \d+ rows? tall\.$/
  );
  await expect(profile).toHaveAccessibleName(
    /Told apart\s*,\s*Profile\s*: column \d+/
  );
  await expectNoA11yViolations(page);
});

test('a chosen section takes a size with one press, and the pointer moves and resizes it (#532)', async ({
  page,
}, info) => {
  await openEditor(page, 'Sized');
  await arrangeOnComputer(page);
  const before = await links(page).getAttribute('data-arrange-place');
  // No sizes until a section is chosen.
  const sizes = page.locator('[data-arrange-sizes]');
  await expect(sizes).toHaveCount(0);
  await links(page).focus();
  await expect(sizes).toBeVisible();
  await expect(page.getByRole('group', { name: /^Size of / })).toBeVisible();

  // Wide is 4 columns and 3 rows on a computer.
  const wide = sizes.getByRole('button', { name: 'Wide', exact: true });
  await wide.click();
  await expect(links(page)).toHaveAttribute(
    'data-arrange-place',
    /4 columns wide, 3 rows tall\.$/
  );
  await expect(wide).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-arrange-said]')).toHaveText(
    /^Links: .*4 columns wide/
  );
  await expectNoA11yViolations(page);
  await saved(page);

  // Undo covers it.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(links(page)).toHaveAttribute('data-arrange-place', before!);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(links(page)).toHaveAttribute(
    'data-arrange-place',
    /4 columns wide/
  );

  // The pointer: pulling the corner one column right makes it wider, and
  // dragging the section left moves it. A mouse here; touch has its own
  // events, which the phone project's fingers don't send to a drag.
  test.skip(info.project.name !== 'desktop', 'pointer drag: desktop only');
  const board = page.locator('[data-arrange-board]');
  const column = ((await board.boundingBox())!.width + 8) / 10;
  const corner = links(page)
    .locator('xpath=..')
    .locator('[data-arrange-corner]');
  await corner.scrollIntoViewIfNeeded();
  const at = (await corner.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + column, at.y + at.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(links(page)).toHaveAttribute(
    'data-arrange-place',
    /5 columns wide/
  );

  const column1 = Number(
    /column (\d+),/.exec(
      (await links(page).getAttribute('data-arrange-place'))!
    )![1]
  );
  await links(page).scrollIntoViewIfNeeded();
  const tile = (await links(page).boundingBox())!;
  await page.mouse.move(tile.x + 30, tile.y + 20);
  await page.mouse.down();
  await page.mouse.move(tile.x + 30 - column, tile.y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(links(page)).toHaveAttribute(
    'data-arrange-place',
    new RegExp(`^Links: column ${column1 - 1},`)
  );
});

test('Profile on top puts the profile above the rest on a tablet and a computer (#534)', async ({
  page,
}) => {
  await openEditor(page, 'On top');
  await arrangeOnComputer(page);
  const profile = page.locator(
    '[data-arrange-section][data-arrange-place^="Profile:"]'
  );
  const before = await profile.getAttribute('data-arrange-place');
  await page.getByRole('button', { name: 'Profile on top' }).click();
  // In the middle of the 10 columns, on the first row, with Links under it.
  await expect(profile).toHaveAttribute(
    'data-arrange-place',
    /^Profile: column 4, row 1, 4 columns wide/
  );
  await expect(links(page)).not.toHaveAttribute('data-arrange-place', /row 1,/);
  await expect(page.locator('[data-arrange-said]')).toHaveText(
    'Your profile is on top, on a tablet and a computer.'
  );
  await saved(page);
  await expectNoA11yViolations(page);

  // The tablet got it too, and each screen undoes its own.
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Tablet' })
    .click();
  await expect(profile).toHaveAttribute(
    'data-arrange-place',
    /^Profile: column 2, row 1, 8 columns wide/
  );
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Computer' })
    .click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(profile).toHaveAttribute('data-arrange-place', before!);
});

test('undo and Start over take an arrangement back (#9)', async ({ page }) => {
  await openEditor(page, 'Undone');
  await arrangeOnComputer(page);
  const before = await links(page).getAttribute('data-arrange-place');

  await links(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(links(page)).not.toHaveAttribute('data-arrange-place', before!);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(links(page)).toHaveAttribute('data-arrange-place', before!);
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect(links(page)).not.toHaveAttribute('data-arrange-place', before!);

  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(links(page)).toHaveAttribute('data-arrange-place', before!);
  await expect(page.getByRole('button', { name: 'Start over' })).toBeDisabled();
  await saved(page);

  // Done shows the page again.
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('[data-arrange]')).toHaveCount(0);
  await expect(
    page.locator('[data-preview-screen] [data-block="creator-header"]')
  ).toBeVisible();
});

/** Where a tile's words say it is. */
function where(label: string | null) {
  const [, column, row, wide, tall] =
    /column (\d+), row (\d+), (\d+) columns? wide, (\d+) rows? tall/.exec(
      label ?? ''
    ) ?? [];
  return {
    column: Number(column),
    row: Number(row),
    wide: Number(wide),
    tall: Number(tall),
  };
}

test('a copy lands right under its section on an arranged screen (#9, #12)', async ({
  page,
}) => {
  await openEditor(page, 'Copied');
  await arrangeOnComputer(page);
  await links(page).focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await saved(page);
  const original = where(await links(page).getAttribute('data-arrange-place'));
  await page.getByRole('button', { name: 'Done', exact: true }).click();

  const frame = page
    .locator('[data-preview-screen]')
    .getByRole('group', { name: 'Links', exact: true });
  await frame.focus();
  await frame.getByRole('button', { name: 'Duplicate' }).click();
  await saved(page);

  // On the computer, the copy is as big as the section and right under it.
  await page.reload();
  await arrangeOnComputer(page);
  await expect(links(page)).toHaveCount(2);
  const [first, second] = (
    await links(page).evaluateAll((tiles) =>
      tiles.map((tile) => tile.getAttribute('data-arrange-place'))
    )
  )
    .map(where)
    .sort((a, b) => a.row - b.row);
  expect(first).toEqual(original);
  expect(second).toEqual({
    ...original,
    row: original.row + original.tall,
  });
});
