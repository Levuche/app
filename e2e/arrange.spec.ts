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
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
}

/** Below the wide layout, the preview is behind the bottom bar's switch. */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-tabs]')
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

// Arranging on the page itself, from each section's own frame (#551): the
// real section moves and resizes in the preview, with no separate screen.
const liveLinks = (page: Page) =>
  page.locator('[data-preview-screen] [data-block-frame][aria-label="Links"]');

test('a section takes a size with one press on the page itself, and it stays (#551)', async ({
  page,
}) => {
  await openEditor(page, 'Live sizes');
  await seePreview(page);
  const frame = liveLinks(page);
  await frame.click({ position: { x: 8, y: 8 } });
  const sizes = frame.getByRole('group', { name: 'Size' });
  await expect(sizes).toBeVisible();
  await expectNoA11yViolations(page);
  const first = sizes.getByRole('button').first();
  const name = (await first.innerText()).trim();
  await first.click();
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-place-said]')).toContainText(
    'Links: column'
  );
  // The section's own words are still there: this is the real page.
  await expect(frame).toContainText(/\S/);
  await saved(page);

  await page.reload();
  await seePreview(page);
  await liveLinks(page).click({ position: { x: 8, y: 8 } });
  await expect(
    liveLinks(page)
      .getByRole('group', { name: 'Size' })
      .getByRole('button', { name, exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
});

// The preview is what the page will look like, so the editor's frame round a
// section adds nothing: no empty strip under it, and no short box beside a
// taller one, as on a home page's color blocks.
test('a section takes the same box in the editor as on the page', async ({
  page,
}) => {
  await openEditor(page, 'Same box');
  await seePreview(page);
  await page
    .getByRole('group', { name: 'Screen' })
    .getByRole('button', { name: 'Computer', exact: true })
    .click();
  const cells = page.locator('[data-preview-screen] [data-grid-block]');
  await expect(cells.first()).toBeVisible();
  await expect
    .poll(() =>
      cells.evaluateAll((all) =>
        all.flatMap((cell) => {
          const frame = cell.querySelector('[data-block-frame]');
          const section = [...(frame?.children ?? [])].find(
            (part) => getComputedStyle(part).position !== 'absolute'
          );
          // A Featured product keeps its own height on the page too.
          if (!section || section.matches('[data-block="featured-pack"]'))
            return [];
          const short =
            cell.getBoundingClientRect().bottom -
            section.getBoundingClientRect().bottom;
          return Math.abs(short) < 1
            ? []
            : `${frame?.getAttribute('aria-label')}: ${short}`;
        })
      )
    )
    .toEqual([]);
});

test('arrow keys with Shift resize a section on the page, and the corner drags it (#551)', async ({
  page,
}, testInfo) => {
  await openEditor(page, 'Live resize');
  await seePreview(page);
  const frame = liveLinks(page);
  const said = page.locator('[data-place-said]');
  await frame.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(said).toContainText('Links:');
  const tall = Number(/(\d+) rows? tall/.exec(await said.innerText())?.[1]);
  await page.keyboard.press('Shift+ArrowDown');
  await expect(said).toContainText(`${tall + 1} rows tall`);
  await saved(page);

  // The corner, with a mouse: wide screens only, where there is room to
  // make it narrower.
  test.skip(testInfo.project.name !== 'desktop', 'a mouse drag');
  const corner = frame.locator('[data-block-frame-resize]');
  await frame.click({ position: { x: 8, y: 8 } });
  const wide = Number(/(\d+) columns? wide/.exec(await said.innerText())?.[1]);
  const box = (await corner.boundingBox())!;
  const before = (await frame.boundingBox())!.width;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x - before / 2, box.y + box.height / 2, {
    steps: 8,
  });
  // It is narrower while the drag is still going, with its words showing.
  await expect
    .poll(async () => (await frame.boundingBox())!.width)
    .toBeLessThan(before - 20);
  await page.mouse.up();
  await expect(said).not.toContainText(`${wide} columns wide`);
  await saved(page);
});
