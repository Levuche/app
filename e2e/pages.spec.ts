import { expect, type Page, test, type TestInfo } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout } from './layout';
import {
  APP,
  livePage,
  newCreator,
  signInAs,
  SITES,
  teamPage,
} from './live-page';

// Several pages on one site (#22): the strip above the editor, publishing
// them together, and what a viewer sees. Against the stand-in Buildbase
// server, a local D1 database and the sites Worker: skipped on a deployed
// preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const strip = (page: Page) => page.locator('[data-page-strip]');
const card = (page: Page, name: string) =>
  strip(page).getByRole('link', { name: new RegExp(`^${name}`) });

/** Pictures of the strip on each width the UI review looks at. */
async function pictures(page: Page, testInfo: TestInfo, name: string) {
  const was = page.viewportSize();
  for (const width of [320, 390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await testInfo.attach(`${name}-${width}`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
  if (was) await page.setViewportSize(was);
}

async function addPage(page: Page, kind: string, name?: string) {
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a page' });
  // The words, as a person presses them: the radio itself is under them.
  await dialog.getByText(kind, { exact: true }).click();
  await expect(
    dialog.getByRole('radio', { name: new RegExp(`^${kind}`) })
  ).toBeChecked();
  if (name) await dialog.getByLabel('Page name').fill(name);
  await dialog.getByRole('button', { name: 'Add page', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, name ?? kind)).toHaveAttribute(
    'aria-current',
    'page'
  );
}

async function option(page: Page, name: string, item: string) {
  await strip(page)
    .getByRole('button', { name: `Options for ${name}` })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

test('a creator adds pages, publishes them together, and takes one off (#22)', async ({
  page,
  request,
}, testInfo) => {
  test.slow();
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Lena Cole');
  await page.goto(`${APP}/sites/${id}/edit`);
  // One page still: Home, and the way to add another.
  await expect(strip(page).getByRole('link')).toHaveCount(1);
  await expectNoA11yViolations(page, '[data-page-strip]');

  await addPage(page, 'Shop');
  await expect(page).toHaveURL(/\/edit\?page=/);
  // It opens with its heading, hidden until it's shown.
  await expect(card(page, 'Shop')).toContainText('Hidden');
  await expect(page.locator('[data-editor-block]')).toHaveCount(1);
  await expectNoA11yViolations(page, '[data-page-strip]');
  await expectCleanLayout(page, testInfo, 'editor-pages');

  // An address that's taken or kept is refused before anything is saved.
  await strip(page).getByRole('button', { name: 'Add a page' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a page' });
  await dialog.getByLabel('Page address').fill('shop');
  await expect(dialog).toContainText(
    'Another page or policy has this address.'
  );
  await dialog.getByLabel('Page address').fill('buy');
  await expect(dialog).toContainText('kept for Levuche');
  await expectNoA11yViolations(page, 'dialog[open]');
  await pictures(page, testInfo, 'add-a-page');
  await page.keyboard.press('Escape');

  await option(page, 'Shop', 'Show in the menu');
  await expect(card(page, 'Shop')).toContainText('Draft');
  await addPage(page, 'Something else', 'My classes');
  await option(page, 'My classes', 'Move earlier');
  await expect(strip(page).getByRole('link')).toHaveText([
    /^Home/,
    /^My classes/,
    /^Shop/,
  ]);
  await strip(page)
    .getByRole('button', { name: /^Options for/ })
    .click();
  await pictures(page, testInfo, 'editor-pages');
  await page.keyboard.press('Escape');

  // Publish sends every page out from the publish screen.
  expect((await request.get(`${SITES}/${handle}/shop`)).status()).toBe(404);
  await page.locator('[data-open-publish]').click();
  await page
    .locator('[data-several-pages]')
    .getByRole('link', { name: 'Look over and publish' })
    .click();
  await expect(page.locator('[data-what-changed]')).toContainText('Shop');
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  const shop = await request.get(`${SITES}/${handle}/shop`);
  expect(shop.status()).toBe(200);
  // A hidden page opens at its address too.
  expect((await request.get(`${SITES}/${handle}/my-classes`)).status()).toBe(
    200
  );

  // Off the draft, still live, until the next publish; and back again.
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'Shop').click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await option(page, 'Shop', 'Remove page');
  await expect(page.locator('[data-removed-pages]')).toContainText(
    'Shop goes when you publish.'
  );
  await expect(page).toHaveURL(/\/edit$/);
  expect((await request.get(`${SITES}/${handle}/shop`)).status()).toBe(200);
  await page.getByRole('button', { name: 'Put back Shop' }).click();
  await expect(card(page, 'Shop')).toHaveAttribute('aria-current', 'page');
  await expect(card(page, 'Shop')).toContainText('Live');
});

test('a viewer opens each page and changes none (#22)', async ({
  page,
  request,
}) => {
  const [owner, viewer] = [newCreator(), newCreator()];
  const id = await teamPage(page, request, owner, { [viewer]: 'viewer' });
  await page.goto(`${APP}/sites/${id}/edit`);
  await addPage(page, 'About');
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/edit`);
  await card(page, 'About').click();
  await expect(card(page, 'About')).toHaveAttribute('aria-current', 'page');
  await expect(strip(page).getByRole('button')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-page-strip]');
});
