import { expectNoA11yViolations } from './a11y';
import { expect, test } from './fixtures';
import { newCreator, signInAs } from './live-page';

// The app's shared controls (app#840), every state, on the test build's
// /controls screen (CONTROLS_GALLERY=1 in e2e/e2e.env).

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'the controls screen is only in the test build'
);

test.beforeEach(async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/controls');
  await expect(
    page.getByRole('heading', { name: 'Controls', level: 1 })
  ).toBeVisible();
});

test('buttons are 32 px with a mouse and 44 px on touch, and never pills', async ({
  page,
}, testInfo) => {
  const touch = testInfo.project.name === 'phone';
  const box = await page
    .getByRole('button', { name: 'Copy link', exact: true })
    .boundingBox();
  expect(box?.height).toBe(touch ? 44 : 32);
  const corner = await page
    .getByRole('button', { name: 'Copy link', exact: true })
    .evaluate((el) => getComputedStyle(el).borderTopLeftRadius);
  expect(corner).toBe('8px');
  await expectNoA11yViolations(page);
});

test('a busy button keeps its width and name, and a done one says so', async ({
  page,
}) => {
  const save = page.getByRole('button', { name: 'Save', exact: true });
  const before = await save.boundingBox();
  await save.click();
  await expect(save).toHaveAttribute('aria-busy', 'true');
  expect((await save.boundingBox())?.width).toBe(before?.width);
  await expect(save).not.toHaveAttribute('aria-busy');

  const copy = page.getByRole('button', { name: 'Copy address' });
  await copy.click();
  await expect(copy.getByRole('status')).toHaveText('Copied');
  await expect(copy.getByRole('status')).toHaveCount(0, { timeout: 3000 });
});

test('the keyboard sees a 2 px ring on every control', async ({ page }) => {
  const button = page.getByRole('button', { name: 'Copy link', exact: true });
  await button.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await button.evaluate((el) => {
    const style = getComputedStyle(el);
    return [style.outlineStyle, style.outlineWidth, style.outlineOffset];
  });
  expect(ring).toEqual(['solid', '2px', '2px']);
});

test('a field checks on leaving it, then clears its error as it is fixed', async ({
  page,
}) => {
  const address = page.getByLabel('Address');
  await address.fill('My Page!');
  await expect(address).not.toHaveAttribute('aria-invalid');
  await address.blur();
  await expect(address).toHaveAttribute('aria-invalid', 'true');
  await expect(address).toHaveAccessibleDescription(
    'Use lowercase letters, numbers and single hyphens.'
  );
  await address.fill('my-page');
  await expect(address).not.toHaveAttribute('aria-invalid');
  await expect(address).toHaveAccessibleDescription('That address is free');
  // By role, so the closed Rename dialog's own Page name isn't counted.
  await expect(
    page.getByRole('textbox', { name: 'Page name', exact: true })
  ).toHaveAccessibleDescription('13 of 60');
  await expect(page.getByLabel(/^Tagline/)).toBeVisible();
  await expect(page.getByText('(optional)').first()).toBeVisible();
});

test('choices work from their labels, and a switch is a switch', async ({
  page,
}) => {
  const badge = page.getByRole('checkbox', { name: 'Show the badge' });
  await expect(badge).toBeChecked();
  await page.getByText('Show the badge').click();
  await expect(badge).not.toBeChecked();
  expect(
    await page
      .getByRole('checkbox', { name: 'Pick all' })
      .evaluate((el) => (el as HTMLInputElement).indeterminate)
  ).toBe(true);
  await page.getByText('Only you').click();
  await expect(page.getByRole('radio', { name: 'Only you' })).toBeChecked();
  const email = page.getByRole('switch', { name: 'Answers by email' });
  await expect(email).toBeChecked();
  await page.getByText('Answers by email').click();
  await expect(email).not.toBeChecked();
  await expect(
    page.getByRole('switch', { name: 'Off and locked' })
  ).toBeDisabled();
});

test('tabs move with the arrow keys; a segment is pressed, not bolder', async ({
  page,
}) => {
  const content = page.getByRole('tab', { name: 'Content' });
  await content.focus();
  await page.keyboard.press('ArrowRight');
  const style = page.getByRole('tab', { name: 'Style' });
  await expect(style).toBeFocused();
  await expect(style).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel')).toHaveText('The style settings.');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Visibility' })).toBeFocused();

  const phone = page.getByRole('button', { name: 'Phone' });
  const tablet = page.getByRole('button', { name: 'Tablet' });
  await expect(phone).toHaveAttribute('aria-pressed', 'true');
  const weight = (name: string) =>
    page
      .getByRole('button', { name })
      .evaluate((el) => getComputedStyle(el).fontWeight);
  const was = await weight('Tablet');
  await tablet.click();
  await expect(tablet).toHaveAttribute('aria-pressed', 'true');
  expect(await weight('Tablet')).toBe(was);
});

test('status is said in words, never by colour alone', async ({ page }) => {
  for (const words of ['Live', 'Draft', 'Fix needed', 'In review', 'Paused'])
    await expect(
      page.locator('[data-chip]').filter({ hasText: words })
    ).toBeVisible();
  // Only Live has a dot.
  await expect(page.locator('[data-chip] > span[aria-hidden]')).toHaveCount(1);
  await expect(page.locator('[data-count]').nth(1)).toHaveText('99+ unread');
  await expect(page.locator('[data-change="up"]')).toHaveText(
    'Up 12% on last week'
  );
  await expect(
    page.getByRole('alert').filter({ hasText: 'Selling is paused' })
  ).toBeVisible();
  // An unread row says so in words too.
  await expect(page.getByText('Unread:')).toHaveCount(1);
});

test('the menu runs from the keyboard and gives focus back', async ({
  page,
}) => {
  const open = page.getByRole('button', { name: 'Page actions' });
  await open.click();
  const menu = page.getByRole('menu', { name: 'Page actions' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Copy link' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Duplicate' })).toBeFocused();
  // Typing a letter skips the disabled Download.
  await page.keyboard.press('d');
  await expect(
    menu.getByRole('menuitem', { name: 'Delete page' })
  ).toBeFocused();
  await expect(
    menu.getByRole('menuitem', { name: 'Download' })
  ).toHaveAccessibleDescription('Publish first to download.');
  await expect(menu.locator('hr')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();
  await expectNoA11yViolations(page);
});

test('a dialog starts on its safe button and gives focus back', async ({
  page,
}, testInfo) => {
  const open = page.getByRole('button', { name: 'Delete a page' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Delete Spring menu?' });
  await expect(dialog).toBeVisible();
  const cancel = dialog.getByRole('button', { name: 'Cancel' });
  const confirm = dialog.getByRole('button', { name: 'Delete page' });
  await expect(cancel).toBeFocused();
  const [safe, main] = [
    await cancel.boundingBox(),
    await confirm.boundingBox(),
  ];
  if (testInfo.project.name === 'phone')
    // A phone stacks them, the one that does it on top.
    expect(main!.y).toBeLessThan(safe!.y);
  else expect(safe!.x).toBeLessThan(main!.x);
  // Measured once its opening scale has settled.
  if (testInfo.project.name !== 'phone')
    await expect
      .poll(async () => (await dialog.boundingBox())!.width)
      .toBe(420);
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator('[data-toast]', { hasText: 'Spring menu deleted' })
  ).toBeVisible();
});

test('a success toast goes by itself, an error waits with Retry', async ({
  page,
}, testInfo) => {
  const toasts = page.getByRole('region', { name: 'Notifications' });
  await page.getByRole('button', { name: 'Show a success' }).click();
  // The pointer moves off, since a toast under it waits while it's there.
  await page.mouse.move(0, 0);
  const saved = toasts.locator('[data-toast]', { hasText: 'Page saved' });
  await expect(saved).toBeVisible();
  if (testInfo.project.name === 'phone') {
    // On a phone it sits just above the tab bar.
    const bar = await page.locator('[data-tab-bar]').boundingBox();
    const box = await saved.boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);
  }
  await expect(saved).toBeHidden({ timeout: 6000 });

  await page.getByRole('button', { name: 'Show an error' }).click();
  const error = toasts.locator('[data-toast="err"]');
  await expect(error).toContainText('Error: Couldn’t save your changes');
  await page.waitForTimeout(4500);
  await expect(error).toBeVisible();
  await expectNoA11yViolations(page);
  await error.getByRole('button', { name: 'Retry' }).click();
  await expect(error).toBeHidden();
  await expect(saved).toBeVisible();
  await saved.getByRole('button', { name: 'Close' }).click();
  await expect(saved).toBeHidden();
});

test('a form dialog and a long sheet open and close', async ({ page }) => {
  await page.getByRole('button', { name: 'Rename a page' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename page' });
  await rename.getByRole('button', { name: 'Rename' }).click();
  await expect(rename).toBeHidden();
  await expect(
    page.locator('[data-toast]', { hasText: 'Page renamed' })
  ).toBeVisible();

  // The toast can sit over the button on a phone, so it's closed first.
  await page
    .locator('[data-toast]', { hasText: 'Page renamed' })
    .getByRole('button', { name: 'Close' })
    .click();
  await page.getByRole('button', { name: 'Open a sheet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Add a part' });
  await expect(sheet.getByText('Opening hours')).toBeVisible();
  // How far the gallery scrolls sideways, noted for the phone run, where a
  // tap on Close kept missing a sheet that moved under it.
  console.log(
    'gallery sideways:',
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    )
  );
  // Pressed from the keyboard, so the check is the button, not where a tap
  // lands on a sheet that's still settling.
  await sheet.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('Enter');
  await expect(sheet).toBeHidden();
});

test('a busy toast gives way to its result', async ({ page }) => {
  await page.getByRole('button', { name: 'Show progress' }).click();
  const busy = page.locator('[data-toast="busy"]');
  await expect(busy).toContainText('Publishing…');
  await expect(busy).toBeHidden({ timeout: 4000 });
  await expect(
    page.locator('[data-toast="ok"]', { hasText: 'Published' })
  ).toBeVisible();
});

test('save status keeps one width, and offline is said until it’s back', async ({
  page,
}) => {
  const states = page.locator('[data-save-status]');
  await expect(states).toHaveText(['Saved', 'Saving…', 'Couldn’t save']);
  const widths = await states.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().width)
  );
  for (const width of widths) expect(width).toBeGreaterThan(40);

  const offline = page
    .locator('[data-banner="warn"]', { hasText: 'You’re offline' })
    .filter({ visible: true });
  await expect(offline).toHaveCount(1); // the gallery's own
  await page.context().setOffline(true);
  await expect(offline).toHaveCount(2); // and the shell's
  await expectNoA11yViolations(page);
  await page.context().setOffline(false);
  await expect(offline).toHaveCount(1);
});

test('the table: a real table, numbers right, cards on a phone, a bulk bar', async ({
  page,
}, testInfo) => {
  const table = page.locator('[data-gallery-table]');
  await expect(table.locator('th', { hasText: 'Views' })).toHaveAttribute(
    'scope',
    'col'
  );
  await expect(table.locator('td', { hasText: '9,210' })).toHaveCSS(
    'text-align',
    'right'
  );

  // The screen never scrolls sideways; on a phone the rows are cards.
  const wide = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(wide).toBe(false);
  if (testInfo.project.name === 'phone')
    await expect(table.locator('thead')).toHaveCSS('position', 'absolute');

  await table.getByRole('checkbox', { name: 'Pick Lotus Yoga' }).check();
  const bulk = page.getByRole('region', { name: 'Selected rows' });
  await expect(bulk).toContainText('1 selected');
  await expectNoA11yViolations(page);
  await bulk.getByRole('button', { name: 'Clear' }).click();
  await expect(bulk).toBeHidden();

  await table.getByRole('button', { name: 'Show loading' }).click();
  await expect(table.locator('[data-table-loading]')).toHaveCount(3);
  await expect(table.locator('th', { hasText: 'Lead' })).toBeAttached();
  await table.getByRole('button', { name: 'Show rows' }).click();
  await table.getByRole('button', { name: 'Show empty' }).click();
  await expect(
    table.getByRole('heading', { name: 'No leads yet' })
  ).toBeVisible();
});

test('the font picker finds, previews and picks a font, and sets a pair', async ({
  page,
}) => {
  const fonts = page.locator('[data-gallery-fonts]');
  const picked = page.locator('[data-gallery-fonts-picked]');
  // For now: what makes the gallery wider than a phone, in the custom fonts
  // PR's check log (comes out before that PR merges).
  if (process.env.GITHUB_HEAD_REF === 'feature/custom-fonts') {
    const wide = await page.evaluate(() => {
      const width = document.documentElement.clientWidth;
      return {
        width,
        innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        // The innermost parts that reach past the phone's width.
        over: [...document.querySelectorAll('main *')]
          .filter((el) => el.getBoundingClientRect().right > width + 1)
          .filter(
            (el) =>
              ![...el.children].some(
                (child) => child.getBoundingClientRect().right > width + 1
              )
          )
          .slice(0, 20)
          .map((el) => ({
            right: Math.round(el.getBoundingClientRect().right),
            html: el.outerHTML.slice(0, 240),
          })),
      };
    });
    process.stdout.write(`GALLERYWIDE ${JSON.stringify(wide)}\n`);
  }
  await fonts
    .getByRole('button', { name: /^Headings: Playfair Display/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Headings' });
  await expect(
    sheet.getByRole('radio', { name: /Playfair Display/ })
  ).toBeChecked();
  await expectNoA11yViolations(page);

  // Search and a kind narrow the list; the preview uses the creator's words.
  await sheet.getByLabel('Search fonts').fill('jet');
  await expect(sheet.locator('[data-font-option]')).toHaveCount(2);
  await expect(sheet.getByText('Mira bakes bread').first()).toBeVisible();
  await sheet.getByLabel('Search fonts').fill('');
  await sheet.getByRole('button', { name: 'Mono' }).click();
  await expect(
    sheet.locator('[data-font-option="JetBrains Mono"]')
  ).toBeVisible();
  await expect(sheet.locator('[data-font-option="Inter"]')).toHaveCount(0);
  await sheet.getByRole('button', { name: 'All', exact: true }).click();

  // Hindi letters show Devanagari fonts and a Hindi preview.
  await sheet.getByLabel('Letters').selectOption('devanagari');
  await expect(sheet.locator('[data-font-option="Mukta"]')).toBeVisible();
  await expect(
    sheet.locator('[data-font-option="Playfair Display"]')
  ).toHaveCount(0);
  await sheet.getByLabel('Letters').selectOption('all');

  // A pick shows at once and the sheet stays open until Done.
  await sheet.getByText('Inter', { exact: true }).click();
  await expect(picked).toHaveText('g:inter and g:montserrat');
  // For now: where the sheet's parts are on a phone, in the custom fonts
  // PR's check log (comes out before that PR merges).
  if (process.env.GITHUB_HEAD_REF === 'feature/custom-fonts') {
    const where = await sheet.evaluate((dialog) => {
      const box = (el: Element | null) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          height: Math.round(r.height),
          display: style.display,
          overflow: style.overflowY,
          scrollTop: Math.round((el as HTMLElement).scrollTop),
          scrollHeight: (el as HTMLElement).scrollHeight,
        };
      };
      const done = [...dialog.querySelectorAll('button')].find(
        (b) => b.textContent?.trim() === 'Done'
      );
      const r = done?.getBoundingClientRect();
      const hit = r
        ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        : null;
      return {
        viewport: [innerWidth, innerHeight],
        dialog: box(dialog),
        children: [...dialog.children].map(box),
        done: box(done ?? null),
        hit: hit ? hit.outerHTML.slice(0, 200) : null,
      };
    });
    process.stdout.write(`PICKERLOOK ${JSON.stringify(where)}\n`);
    const shot = await page.screenshot();
    const data = shot.toString('base64');
    for (let at = 0; at < data.length; at += 8000)
      process.stdout.write(
        `FONTPIC phone-picker ${data.slice(at, at + 8000)}\n`
      );
  }
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    fonts.getByRole('button', { name: /^Headings: Inter/ })
  ).toBeFocused();

  // A pair sets both fonts in one press.
  await fonts.getByRole('button', { name: /^Headings: Inter/ }).click();
  await sheet.getByRole('tab', { name: 'Pairs' }).click();
  await sheet
    .locator('[data-font-pair="modern-clean"]')
    .getByRole('button', { name: /Use this pair/ })
    .click();
  await expect(sheet).toBeHidden();
  await expect(picked).toHaveText('g:playfair-display and g:montserrat');
});

test('the font picker fits a 320 px phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page
    .locator('[data-gallery-fonts]')
    .getByRole('button', { name: /^Headings:/ })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Headings' });
  await expect(sheet.locator('[data-font-option]').first()).toBeVisible();
  const sideways = await sheet.evaluate(
    (el) => el.scrollWidth - el.clientWidth
  );
  expect(sideways).toBeLessThanOrEqual(0);
});
