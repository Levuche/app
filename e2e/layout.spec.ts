import {
  expect,
  test,
  type Locator,
  type Page,
  type TestInfo,
} from '@playwright/test';
import { expectCleanLayout, type LayoutOptions } from './layout';
import {
  APP,
  SITES,
  livePage,
  newCreator,
  newHandle,
  signInAs,
} from './live-page';

/**
 * Every screen, at every width a person uses, drawn without broken layout:
 * no text outside its card or button, nothing cut off or past the side of
 * the screen, no column squeezed to a word a line, no text on top of text
 * (e2e/layout.ts says what each check means). Signed out, as a creator with
 * a live page (every tab of it, and the live page itself as a visitor gets
 * it) and as staff.
 *
 * Mock-only: it needs the stand-in Buildbase to sign in and pay. Against a
 * preview, run the same check by hand (the `levuche-ui-review` skill).
 */

const WIDTHS = [320, 390, 768, 1024, 1280, 1440];
// Dark changes colours, rarely sizes: one phone and one desktop width.
const DARK_WIDTHS = [390, 1280];
const STAFF = 'e2e-staff';

/** Each path at each width and both themes; fails once with every problem. */
async function checkAll(
  page: Page,
  testInfo: TestInfo,
  paths: string[],
  options: LayoutOptions = {}
) {
  const failures: string[] = [];
  for (const path of paths) {
    for (const [scheme, widths] of [
      ['light', WIDTHS],
      ['dark', DARK_WIDTHS],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        const response = await page.goto(path, { waitUntil: 'load' });
        expect(response?.status(), path).toBeLessThan(400);
        const name = `${path.replace(/^https?:\/\/[^/]+/, '').replaceAll('/', '_') || 'home'}-${width}-${scheme}`;
        try {
          await expectCleanLayout(page, testInfo, name, options);
        } catch (error) {
          failures.push((error as Error).message.split('\n\n')[0]);
        }
      }
    }
  }
  expect(failures, failures.join('\n\n')).toEqual([]);
}

test.describe('layout', () => {
  test.skip(
    ({ isMobile }) => isMobile,
    'Widths are set here; the desktop run covers phone sizes too.'
  );
  test.skip(
    Boolean(process.env.E2E_BASE_URL),
    'Needs the stand-in Buildbase to sign in and pay.'
  );

  test('signed-out screens hold together at every width', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    await checkAll(page, testInfo, [
      `${APP}/sign-in`,
      `${APP}/help`,
      `${APP}/help/editing`,
    ]);
  });

  test('a creator’s screens and live page hold together at every width', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(600_000);
    await signInAs(page, newCreator());
    const { id, handle } = await livePage(page, request, 'Layout check');
    const site = `${APP}/sites/${id}`;
    await checkAll(page, testInfo, [
      `${APP}/`,
      `${APP}/new`,
      `${APP}/agents`,
      site,
      `${site}/edit`,
      `${site}/edit?tab=design`,
      `${site}/stats`,
      `${site}/answers`,
      `${site}/settings`,
      `${site}/settings?open=payment`,
      `${site}/domain`,
      `${site}/policies`,
      `${site}/publish`,
      `${SITES}/${handle}`,
    ]);
  });

  test('What changed and Discard changes on Publish, the confirm and Changes discarded hold together at every width', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(300_000);
    await signInAs(page, newCreator());
    const { id } = await livePage(page, request, 'Discard check');
    const publish = `${APP}/sites/${id}/publish`;
    // A draft that differs from the live version in several parts, so the
    // sentence saying what goes back is a long one.
    await page.goto(`${APP}/sites/${id}/edit`);
    await page
      .getByLabel(/^Name \(needed\)$/)
      .fill('Discard check, renamed for the layout');
    await expect(page.locator('[data-save]')).toHaveText('Saved');
    await page.goto(`${APP}/sites/${id}/settings?open=footer#footer`);
    const footer = page.locator('[data-footer-settings]');
    await footer.getByLabel('Credits').fill('Photos by Ana');
    await footer.getByRole('button', { name: 'Save footer' }).click();
    await expect(footer.locator('[data-footer-status]')).toHaveText(
      'Saved. Every page shows it once you publish.'
    );

    // The section that offers it.
    await page.goto(publish);
    await expect(page.locator('[data-discard-changes]')).toContainText(
      '1 section and the footer'
    );
    await expect(page.locator('[data-what-changed] li')).toHaveCount(2);
    await checkAll(page, testInfo, [publish]);

    // What changed (#1062) with one line discarded: the note that offers
    // Put the changes back sits above the lines that are left.
    await page
      .locator('[data-what-changed] li')
      .filter({ hasText: 'Footer' })
      .getByRole('button', { name: /^Discard/ })
      .click();
    await expect(
      page.locator('[data-what-changed] [data-discarded-changes]')
    ).toBeVisible();
    await checkAll(page, testInfo, [publish]);
    await page.goto(publish);
    await page.getByRole('button', { name: 'Put the changes back' }).click();
    await expect(page.locator('[data-what-changed] li')).toHaveCount(2);

    // The confirm, opened at each width.
    const failures: string[] = [];
    for (const [scheme, widths] of [
      ['light', WIDTHS],
      ['dark', DARK_WIDTHS],
    ] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      for (const width of widths) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(publish, { waitUntil: 'load' });
        await page.locator('[data-discard-changes] > button').click();
        const dialog = page.getByRole('dialog', {
          name: 'Discard your changes?',
        });
        await expect(dialog).toBeVisible();
        // Both buttons are inside the dialog and inside the screen.
        for (const name of ['Keep my changes', 'Discard changes']) {
          const box = await dialog.getByRole('button', { name }).boundingBox();
          expect(box, `${name} at ${width}`).toBeTruthy();
          expect(box!.x, `${name} at ${width}`).toBeGreaterThanOrEqual(0);
          expect(
            box!.x + box!.width,
            `${name} at ${width}`
          ).toBeLessThanOrEqual(width);
          expect(box!.height, `${name} at ${width}`).toBeGreaterThanOrEqual(32);
        }
        try {
          await expectCleanLayout(
            page,
            testInfo,
            `discard-confirm-${width}-${scheme}`,
            { within: '#discard-changes' }
          );
        } catch (error) {
          failures.push((error as Error).message.split('\n\n')[0]);
        }
      }
    }
    expect(failures, failures.join('\n\n')).toEqual([]);

    // Discarded: the note with Put the changes back.
    await page.getByRole('button', { name: 'Discard changes' }).last().click();
    await expect(page.locator('[data-discarded-changes]')).toBeVisible();
    await checkAll(page, testInfo, [publish]);
  });

  test('the top bar fits a long page name beside Publish at every width', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    // On a phone the top bar holds the page switcher and Publish (app#839);
    // a long page name used to draw over the button beside it.
    await signInAs(page, STAFF);
    const handle = `hdr${Date.now().toString(36)}`;
    await page.goto(`${APP}/new`);
    await page
      .getByLabel('Page name')
      // A new name on a retry: an account's page names are all different.
      .fill(
        `A really long page name for the header check${testInfo.retry ? ` ${testInfo.retry + 1}` : ''}`
      );
    await page.getByLabel('Address').fill(handle);
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
    const site = page.url().replace(/\/edit\?tab=design&start=1$/, '');
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(site);
      const switcher = page.locator(
        '[data-top-bar] [data-site-switcher] [aria-busy]'
      );
      const publish = page.locator('[data-top-bar] [data-shell-publish]');
      await expect(switcher).toContainText('A really long');
      await expect(publish).toBeVisible();
      const [left, right] = [
        await switcher.boundingBox(),
        await publish.boundingBox(),
      ];
      expect(left && right, `both drawn at ${width}`).toBeTruthy();
      expect(
        left!.x + left!.width,
        `the page name stops before Publish at ${width} px`
      ).toBeLessThanOrEqual(right!.x);
    }
    await checkAll(page, testInfo, [`${APP}/`, site]);
  });

  test('the side menu folds to icons, stays folded and the switcher fills it', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    // #904: the page switcher fills the side menu's width, and the menu
    // folds to a rail of icons from 1024 px, remembered on this device.
    // A creator of its own with one page: with none, the switcher stays
    // out of sight (#688), and STAFF's pages depend on which test ran
    // first.
    await signInAs(page, newCreator());
    await page.goto(`${APP}/new`);
    await page.getByLabel('Page name').fill('Side menu check');
    await page.getByLabel('Address').fill(newHandle());
    await page.getByRole('button', { name: 'Make the page' }).click();
    await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${APP}/`);
    const menu = page.locator('[data-side-menu]');
    const switcher = menu.locator('[data-site-switcher] [aria-busy]');
    await expect(switcher).toBeVisible();
    const [box, slot] = [
      await switcher.boundingBox(),
      await menu.locator('[data-site-switcher]').boundingBox(),
    ];
    expect(
      Math.round(box!.width),
      'the switcher fills the side menu'
    ).toBeGreaterThanOrEqual(Math.round(slot!.width) - 1);

    const wide = (await menu.boundingBox())!.width;
    await page.getByRole('button', { name: 'Fold menu' }).click();
    await expect(menu).toHaveAttribute('data-folded', 'true');
    await expect
      .poll(async () => (await menu.boundingBox())!.width)
      .toBeLessThan(wide);
    // Every icon on the rail sits in one column: the logo, the fold
    // button, the switcher, each place and the account.
    const rail = menu.locator(
      '[data-levuche-logo], [data-fold-menu], [data-site-switcher] [aria-busy], [data-place], [data-account-menu]'
    );
    const middle = (await menu.boundingBox())!;
    for (const item of await rail.all()) {
      const box = (await item.boundingBox())!;
      expect(
        Math.abs(box.x + box.width / 2 - (middle.x + middle.width / 2)),
        'each rail item is in the middle of the rail'
      ).toBeLessThanOrEqual(1.5);
      expect(box.width, 'each rail item is a square').toBeCloseTo(
        box.height,
        0
      );
    }
    // No two places share an icon, so each reads apart on the rail.
    const drawn = await menu
      .locator('[data-place] > svg:first-child')
      .evaluateAll((icons) => icons.map((icon) => icon.innerHTML));
    expect(new Set(drawn).size, 'each place has its own icon').toBe(
      drawn.length
    );
    // The names stay for screen readers, and show in a tooltip on hover.
    const home = menu.locator('[data-place]').first();
    await expect(home).toHaveAccessibleName(/.+/);
    const name = await home.getAttribute('data-tip');
    expect(name).toBeTruthy();
    await home.hover();
    await expect(page.locator('[data-tip-bubble][data-shown]')).toHaveText(
      name!
    );
    await page.mouse.move(600, 400);
    await checkAll(page, testInfo, [`${APP}/`], {});

    // Still folded on the next screen, and after a reload.
    await page.reload();
    await expect(menu).toHaveAttribute('data-folded', 'true');
    await page.getByRole('button', { name: 'Unfold menu' }).click();
    await expect(menu).not.toHaveAttribute('data-folded');
    await page.reload();
    await expect(menu).not.toHaveAttribute('data-folded');
    // "[" folds and unfolds it too.
    await page.keyboard.press('[');
    await expect(menu).toHaveAttribute('data-folded', 'true');
    await page.keyboard.press('[');
    await expect(menu).not.toHaveAttribute('data-folded');
  });

  test('staff screens hold together at every width', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    await signInAs(page, STAFF);
    await checkAll(page, testInfo, [
      `${APP}/staff`,
      `${APP}/staff/stats`,
      `${APP}/staff/cost`,
      `${APP}/staff/ai`,
      `${APP}/staff/showcases`,
    ]);
  });

  test('a permanent showcase and a page made like it hold together at every width', async ({
    page,
  }, testInfo) => {
    test.setTimeout(300_000);
    const token = await permanentShowcase(page);
    // Seen as a creator would: signed out at the link, then signed in.
    await signInAs(page, newCreator());
    await checkAll(page, testInfo, [
      `${APP}/showcase/${token}`,
      `${APP}/new?showcase=${token}`,
    ]);
  });

  test('removing a showcase, Undo and the team’s restore hold together at every width', async ({
    page,
  }, testInfo) => {
    test.setTimeout(600_000);
    const { handle, token } = await sharedShowcase(page);
    // The team member removes their own link: the question, then Undo.
    await page.goto(`${APP}/showcase/${token}?remove=1`);
    await page.getByRole('button', { name: 'Yes, remove it' }).click();
    await expect(page.locator('[data-showcase-undo]')).toBeVisible();
    // Only the screens' own content: the app header is checked by the
    // tests above, and how it fits depends on how many pages the staff
    // session has made by then (the Your pages switcher).
    await checkAll(
      page,
      testInfo,
      [
        `${APP}/showcase/removed`,
        `${APP}/staff/showcases?state=removed&q=${handle}`,
      ],
      { within: 'main' }
    );
    // What the link itself says now, with Bring it back.
    await page.goto(`${APP}/showcase/${token}`);
    await expect(
      page.getByRole('button', { name: 'Bring it back' })
    ).toBeVisible();
    await checkAll(page, testInfo, [`${APP}/showcase/${token}`]);
    // The question itself, on another link.
    const next = await sharedShowcase(page);
    await checkAll(page, testInfo, [`${APP}/showcase/${next.token}?remove=1`]);
  });
});

/** A showcase made and shared on the staff screen: its handle and token. */
async function sharedShowcase(page: Page) {
  await signInAs(page, STAFF);
  const handle = `gone${Date.now().toString(36)}`;
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(`Removed ${handle}`);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
  await page.goto(`${APP}/staff/showcases`);
  const make = page.locator('[data-make-showcase]');
  if ((await make.getAttribute('open')) === null)
    await make.locator('> summary').click();
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill(`@for.${handle}`);
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made/);
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  const row = page.locator(`[data-showcase="${handle}"]`);
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const field = row.locator('[data-share-link]');
  await expect(field).toHaveValue(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );
  return { handle, token: (await field.inputValue()).split('/').pop() ?? '' };
}

/** A permanent showcase made on the staff screen; its share link's token. */
async function permanentShowcase(page: Page) {
  await signInAs(page, STAFF);
  const handle = `keep${Date.now().toString(36)}`;
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(`Example ${handle}`);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
  await page.goto(`${APP}/staff/showcases`);
  const make = page.locator('[data-make-showcase]');
  if ((await make.getAttribute('open')) === null)
    await make.locator('> summary').click();
  await page.getByLabel('The page’s address (its handle)').fill(handle);
  await page.getByLabel('The creator’s account').fill('@example.co');
  await confirmWith(
    page,
    page.getByRole('button', { name: 'Make it a showcase' }),
    handle
  );
  await expect(page).toHaveURL(/done=made/);
  const row = page.locator(`[data-showcase="${handle}"]`);
  // Searched, so the row is on the first page however many there are.
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await confirmWith(
    page,
    row.getByRole('button', { name: 'Make permanent' }),
    handle
  );
  await expect(page).toHaveURL(/done=permanent/);
  await page.goto(`${APP}/staff/showcases?q=${handle}`);
  await expect(row).toHaveAttribute('data-state', 'permanent');
  await confirmWith(
    page,
    row.getByRole('button', { name: /^Make a (new )?link$/ }),
    handle
  );
  const url = await row.locator('[data-share-link]').inputValue();
  return url.split('/').pop() ?? '';
}

/**
 * Presses a staff showcase action (owner, 9 Dec 2026): its sheet offers no
 * button until the page's address is typed exactly; then it goes.
 */
async function confirmWith(page: Page, open: Locator, phrase: string) {
  await openRowMore(open);
  await open.click();
  const sheet = page.locator('dialog[open]');
  await expect(sheet.locator('[data-confirm-button]')).toHaveCount(0);
  await sheet.locator('[data-confirm-input]').fill(phrase);
  await sheet.locator('[data-confirm-button]').click();
}

/**
 * Opens every row's More actions (#941), so an action that waits behind
 * one is in the page's accessibility tree: a closed disclosure's contents
 * aren't, so a role locator can't find them until it opens.
 */
async function openRowMore(action: Locator) {
  await action.page().evaluate(() => {
    for (const more of document.querySelectorAll<HTMLDetailsElement>(
      'details[data-row-more]'
    ))
      more.open = true;
  });
}
