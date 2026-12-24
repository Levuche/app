import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// The page editor's left column (Sections or Design) and the draft it
// shows after leaving and coming back, against the stand-in Buildbase
// server and a local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

/** A new site for a new creator; gives back its workspace id. */
async function makeSite(page: Page, name: string) {
  await page.context().clearCookies();
  await page
    .context()
    .addCookies([{ name: COOKIE, value: newCreator(), url: APP }]);
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  return page
    .url()
    .split('/sites/')[1]
    .replace(/\/edit\?tab=design&start=1$/, '');
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

const designTab = (page: Page) =>
  page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Design', exact: true });

const blockList = (page: Page) =>
  page
    .locator('[data-editor-block]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-editor-block'))
    );

/** On a phone, the preview shows only after the bar's Preview. */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Preview', exact: true });
  if (await show.isVisible()) await show.click();
}

test('a section’s Edit on the page brings the Sections list back from Design', async ({
  page,
}) => {
  const id = await makeSite(page, 'Back to sections');
  await page.goto(`/sites/${id}/edit`);
  await designTab(page).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  // The tab is kept in the address, so a reload stays on it.
  await expect(page).toHaveURL(/\/edit\?tab=design$/);
  await page.reload();
  await expect(designTab(page)).toHaveAttribute('aria-pressed', 'true');

  await seePreview(page);
  const links = page
    .locator('[data-preview-screen]')
    .getByRole('group', { name: 'Links', exact: true });
  await links.focus();
  await links.getByRole('button', { name: 'Edit', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toBeVisible();
  await expect(designTab(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('button', { name: 'Links', exact: true })
  ).toBeFocused();
  await expect(page).toHaveURL(/\/edit$/);
});

test('a removed section stays removed after leaving the editor and going back', async ({
  page,
}) => {
  const id = await makeSite(page, 'Gone for good');
  await page.goto(`/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Social icons', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Social icons' }).click();
  await expect(page.locator('[data-pasted-notice]')).toContainText(
    'Removed Social icons.'
  );
  await saved(page);
  expect(await blockList(page)).not.toContain('social-icons');

  // Away to Home, then the browser's Back.
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit$`));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
  // Design, pressed at once, opens and stays open while the page is read
  // again.
  await designTab(page).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  await page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Sections', exact: true })
    .click();
  await expect(page.locator('[data-editor-block="link-list"]')).toBeVisible();
  await expect(page.locator('[data-editor-block="social-icons"]')).toHaveCount(
    0
  );

  // And by the Page tab.
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Page' })
    .click();
  await expect(page.locator('[data-editor-block="link-list"]')).toBeVisible();
  await expect(page.locator('[data-editor-block="social-icons"]')).toHaveCount(
    0
  );
});

test('a link typed without https:// is completed when you leave the field', async ({
  page,
}) => {
  const id = await makeSite(page, 'Short address');
  await page.goto(`/sites/${id}/edit`);
  const links = page.getByRole('button', { name: 'Links', exact: true });
  if ((await links.getAttribute('aria-expanded')) !== 'true')
    await links.click();
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await page
    .locator('[data-setting="links.0.label"]')
    .getByLabel(/^Title/)
    .fill('Order a cake');
  const field = page.locator('[data-setting="links.0.href"]');
  const address = field.getByLabel(/^Address/);
  await address.fill('example.com/cakes');
  await address.press('Tab');
  await expect(address).toHaveValue('https://example.com/cakes');
  await saved(page);

  // Text that isn't an address is left as typed, and says so under it.
  await address.fill('cakes please');
  await address.press('Tab');
  await expect(address).toHaveValue('cakes please');
  await expect(field.getByText('That isn’t a full link.')).toBeVisible();

  // An email address or phone number becomes the link it means (#286).
  await address.fill('riya@example.com');
  await address.press('Tab');
  await expect(address).toHaveValue('mailto:riya@example.com');
  await address.fill('+91 98765 43210');
  await address.press('Tab');
  await expect(address).toHaveValue('tel:+919876543210');
  // https:// in front of an email opens the mail site, so it says what to use.
  await address.fill('https://riya@example.com');
  await address.press('Tab');
  await expect(
    field.getByText(
      'That opens example.com, not the email address riya@example.com. Use mailto:riya@example.com.'
    )
  ).toBeVisible();
});

test('an open section’s settings are in Content, Style and More tabs (#175)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Tabs');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  const tab = (name: string) => profile.getByRole('tab', { name });
  // Profile is open on load, on Content: its name, not its colours.
  await expect(tab('Content')).toHaveAttribute('aria-selected', 'true');
  await expect(profile.getByLabel(/^Name \(needed\)$/)).toBeVisible();
  await expect(profile.getByLabel('Name colour', { exact: true })).toHaveCount(
    0
  );

  // Arrow keys move along the tabs.
  await tab('Content').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Style')).toBeFocused();
  await expect(tab('Style')).toHaveAttribute('aria-selected', 'true');
  await expect(
    profile.getByLabel('Name colour', { exact: true })
  ).toBeVisible();
  await expect(profile.getByLabel('Colours', { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);
  await page.keyboard.press('End');
  await expect(tab('More')).toHaveAttribute('aria-selected', 'true');
  await expect(
    profile.getByRole('group', { name: 'Hide on', exact: true })
  ).toBeVisible();

  // A part picked on the page opens the tab that holds its setting.
  await tab('Style').click();
  await seePreview(page);
  await page
    .locator('[data-preview-screen] [data-block="creator-header"]')
    .locator('[data-edit="avatar"]')
    .click();
  await expect(tab('Content')).toHaveAttribute('aria-selected', 'true');
  // Its upload, the first part of its row with no address typed (#179).
  await expect(profile.getByLabel('Upload profile picture')).toBeFocused();
});

test('a choice shows every option as buttons, and Auto leaves it out (#176)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Choices');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'Style' }).click();
  const size = profile.getByRole('radiogroup', { name: 'Size', exact: true });
  await expect(size.getByRole('radio', { name: 'Auto' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await size.getByRole('radio', { name: 'Large' }).click();
  await expect(size.getByRole('radio', { name: 'Large' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await saved(page);
  await seePreview(page);
  const block = page.locator(
    '[data-preview-screen] [data-block="creator-header"]'
  );
  await expect(block).toHaveAttribute('data-block-size', 'lg');

  // Arrow keys move along and pick; Auto takes the size off again.
  await page.goto(`/sites/${id}/edit`);
  await profile.getByRole('tab', { name: 'Style' }).click();
  await size.getByRole('radio', { name: 'Large' }).focus();
  await page.keyboard.press('Home');
  await expect(size.getByRole('radio', { name: 'Auto' })).toBeFocused();
  await expect(size.getByRole('radio', { name: 'Auto' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await saved(page);

  // Colours are swatches of the page's own colours, named by their option.
  await expect(
    profile
      .getByRole('radiogroup', { name: 'Colours', exact: true })
      .getByRole('radio', { name: 'Accent' })
  ).toBeVisible();
  await expectNoA11yViolations(page);

  await seePreview(page);
  await expect(block).not.toHaveAttribute('data-block-size', 'lg');
});

test('Picture shape keeps its shape in the editor’s preview (ui#141)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Shape');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'Style' }).click();
  const shape = profile.getByRole('radiogroup', {
    name: 'Picture shape',
    exact: true,
  });
  await shape.getByRole('radio', { name: 'Square' }).click();
  await saved(page);
  await seePreview(page);
  const avatar = page.locator(
    '[data-preview-screen] [data-block="creator-header"] [data-edit="avatar"]'
  );
  const corner = () =>
    avatar.evaluate((el) =>
      parseFloat(getComputedStyle(el).borderTopLeftRadius)
    );
  // Edit mode's soft corners used to round every picture (ui 0.12.0).
  await expect.poll(corner).toBe(0);

  await page.goto(`/sites/${id}/edit`);
  await profile.getByRole('tab', { name: 'Style' }).click();
  await shape.getByRole('radio', { name: 'Circle' }).click();
  await saved(page);
  await seePreview(page);
  await expect.poll(corner).toBeGreaterThan(20);
});

test('switches, chips, and settings that show once another is set (#177)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Switches');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  const tick = profile.getByRole('switch', { name: 'Tick beside the name' });
  const words = profile.getByLabel('What screen readers say for the tick');
  await expect(tick).toHaveAttribute('aria-checked', 'false');
  await expect(words).toHaveCount(0);
  await tick.click();
  await expect(tick).toHaveAttribute('aria-checked', 'true');
  await expect(words).toBeVisible();
  await saved(page);
  // The row's label switches it too.
  await profile.getByText('Tick beside the name', { exact: true }).click();
  await expect(tick).toHaveAttribute('aria-checked', 'false');
  await expect(words).toHaveCount(0);
  await saved(page);

  await profile.getByRole('tab', { name: 'More' }).click();
  const hideOn = profile.getByRole('group', { name: 'Hide on', exact: true });
  const phones = hideOn.getByRole('button', { name: 'Phones' });
  await expect(phones).toHaveAttribute('aria-pressed', 'false');
  await phones.click();
  await expect(phones).toHaveAttribute('aria-pressed', 'true');
  await saved(page);
  await expectNoA11yViolations(page);
});

test('a ranged number is a slider, and a colour opens the page’s colours (#178)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Sliders');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'Style' }).click();

  // The slider and its box move together; arrows move the slider.
  const size = profile.getByRole('slider', { name: 'Picture size' });
  const exact = profile
    .locator('[data-setting="avatarSize"]')
    .getByRole('spinbutton', { name: 'Exact value' });
  await expect(size).toHaveValue('76');
  await size.focus();
  await page.keyboard.press('ArrowRight');
  await expect(size).toHaveValue('80');
  await expect(exact).toHaveValue('80');
  await exact.fill('120');
  await expect(size).toHaveValue('120');
  await saved(page);

  // The swatch opens the page's colours; Escape gives focus back.
  const tint = profile.locator('[data-setting="nameTint"]');
  const swatch = tint.getByRole('button', { name: 'Choose a colour' });
  const code = profile.getByLabel('Own name colour', { exact: true });
  await swatch.click();
  const colours = page.getByRole('dialog', { name: 'Own name colour' });
  await expect(colours).toBeVisible();
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(colours).toBeHidden();
  await expect(swatch).toBeFocused();
  await page.keyboard.press('Enter');
  await colours.getByRole('button', { name: 'Accent' }).click();
  await expect(colours).toBeHidden();
  await expect(code).toHaveValue(/^#[0-9a-f]{6}$/);
  await saved(page);

  // A typed code is kept as typed; one that can't be read says so.
  await code.fill('#zz0000');
  await code.blur();
  await expect(tint.getByText(/isn’t a colour code/)).toBeVisible();
  await code.fill('#123456');
  await saved(page);
  await page.reload();
  await profile.getByRole('tab', { name: 'Style' }).click();
  await expect(code).toHaveValue('#123456');
  await expect(
    profile.getByRole('slider', { name: 'Picture size' })
  ).toHaveValue('120');

  await seePreview(page);
  await expect(
    page
      .locator('[data-preview-screen] [data-block="creator-header"]')
      .locator('[data-edit="avatar"]')
  ).toHaveAttribute('style', /width:\s*120px/);
});

test('a list is one line per item, moved by drag or Up and Down (#180)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Lists');
  await page.goto(`/sites/${id}/edit`);
  const links = page.getByRole('button', { name: 'Links', exact: true });
  if ((await links.getAttribute('aria-expanded')) !== 'true')
    await links.click();
  const section = page.locator('[data-editor-block="link-list"]');
  const add = section.getByRole('button', { name: 'Add link', exact: true });
  // Each new link opens with its title box focused; the one before folds.
  for (const [i, title] of ['Cakes', 'Bread', 'Tea'].entries()) {
    await add.click();
    const box = section
      .locator(`[data-setting="links.${i}.label"]`)
      .getByLabel(/^Title/);
    await expect(box).toBeFocused();
    await box.fill(title);
    await section
      .locator(`[data-setting="links.${i}.href"]`)
      .getByLabel(/^Address/)
      .fill(`https://example.com/${title.toLowerCase()}`);
  }
  await saved(page);
  const items = section.locator('[data-list-item]');
  await expect(items).toHaveCount(3);
  // Each item's own row: a link's "Open over the page" is a group inside it.
  await expect(
    items.nth(0).locator(':scope > details > summary')
  ).toContainText('Cakes');
  await expect(
    items.nth(0).locator(':scope > details > summary')
  ).toContainText('example.com/cakes');
  await expect(section.locator('details[open]')).toHaveCount(1);
  await expectNoA11yViolations(page);

  // Up moves the open one, and says where it went.
  await section.getByRole('button', { name: 'Move link 3 up' }).click();
  await expect(section.locator('[data-list-said]')).toHaveText(
    'Link 3 moved to place 2 of 3.'
  );
  await expect(
    items.nth(1).locator(':scope > details > summary')
  ).toContainText('Tea');
  await expect(items.nth(1).locator(':scope > details')).toHaveAttribute(
    'open',
    ''
  );
  await saved(page);

  // The handle drags one to the top.
  await items
    .nth(1)
    .locator('[data-drag-handle]')
    .dragTo(items.nth(0).locator(':scope > details > summary'), {
      targetPosition: { x: 40, y: 4 },
    });
  await expect(
    items.nth(0).locator(':scope > details > summary')
  ).toContainText('Tea');
  await saved(page);
  await seePreview(page);
  const preview = page.locator(
    '[data-preview-screen] [data-block="link-list"]'
  );
  await expect(preview.getByRole('link').first()).toContainText('Tea');

  // A link picked on the page opens its item, with its address focused.
  await preview
    .locator('[data-edit="links.2.href"]')
    .click({ position: { x: 4, y: 4 } });
  await expect(
    section.locator('[data-setting="links.2.href"]').getByLabel(/^Address/)
  ).toBeFocused();
  await expect(items.nth(2).locator(':scope > details')).toHaveAttribute(
    'open',
    ''
  );
});

test('a long item title ends in … inside its panel, with its open arrow in view (#293)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Long quotes');
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('testimonials');
  await sheet.locator('[data-section="testimonials"]').click();
  await expect(sheet).toBeHidden();
  const section = page.locator('[data-editor-block="testimonials"]');
  await section.getByRole('button', { name: 'Add quote', exact: true }).click();
  await section
    .locator('[data-setting="items.0.quote"]')
    .locator('textarea, input')
    .first()
    .fill('Every class left me calmer and stronger than the last. '.repeat(4));
  await section
    .locator('[data-setting="items.0.name"]')
    .locator('input')
    .first()
    .fill('Asha');
  await saved(page);

  const item = section.locator('[data-list-item="0"]');
  const row = item.locator('summary');
  const title = row.locator('span.truncate').first();
  // The title is cut short with "…" rather than widening the list.
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true
  );
  const panel = await section.boundingBox();
  const line = await row.boundingBox();
  const arrow = await row.locator('svg').last().boundingBox();
  if (!panel || !line || !arrow) throw new Error('the list isn’t drawn');
  const right = panel.x + panel.width;
  expect(line.x + line.width).toBeLessThanOrEqual(right + 1);
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(right + 1);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
});

test('a group is one row that says what it holds, and opens (#181)', async ({
  page,
}) => {
  const id = await makeSite(page, 'Groups');
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('save contact');
  await sheet.locator('[data-section="save-contact"]').click();
  await expect(sheet).toBeHidden();
  const section = page.locator('[data-editor-block="save-contact"]');
  const card = section.locator('[data-setting="contact"] details');
  await expect(card.locator('summary')).toContainText('Contact card');
  await expect(card.locator('summary')).toContainText('Not set');
  await expect(card).not.toHaveAttribute('open', '');

  await card.locator('summary').click();
  await expect(card).toHaveAttribute('open', '');
  await card.getByLabel(/^Name/).fill('Asha Rao');
  await card.getByLabel(/^Phone/).fill('+91 98765 43210');
  await expect(card.locator('summary')).toContainText('Asha Rao · 1 more set');
  // An address ui's checker refuses says so once the box is left (#261).
  const email = card.getByLabel(/^Email/);
  await email.fill('not an email');
  await email.blur();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(card).toContainText('That isn’t an email address.');
  await email.fill('');
  await expect(email).not.toHaveAttribute('aria-invalid', 'true');
  await saved(page);
  await expectNoA11yViolations(page);

  // Folded again, a part picked on the page opens it and focuses its box.
  await card.locator('summary').click();
  await expect(card).not.toHaveAttribute('open', '');
  await seePreview(page);
  const button = page
    .locator('[data-preview-screen] [data-block="save-contact"]')
    .locator('[data-edit="contact"]');
  // In the middle of the screen, clear of the phone's bar at the bottom.
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = await button.boundingBox();
  // Low in its right end: the middle is the button's words, which are
  // typed on, and on a phone the section's bar covers its top. Not the very
  // corner: since ui 0.13.0 edit mode keeps the button's round ends
  // (ui#141), and a click there lands on the section around it.
  const width = box?.width ?? 16;
  const height = box?.height ?? 16;
  await button.click({
    position: { x: width - height * 0.4, y: height * 0.75 },
  });
  await expect(card).toHaveAttribute('open', '');
  await expect(card.getByLabel(/^Name/)).toBeFocused();
});

type Box = { x: number; y: number; width: number; height: number };

test('on a phone, an open section fits the screen, keeps its tabs in view and passes axe (#182)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const id = await makeSite(page, 'Phone');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  const sideways = () =>
    page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth
    );
  for (const name of ['Content', 'Style', 'More']) {
    await profile.getByRole('tab', { name }).click();
    await expect(profile.getByRole('tab', { name })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    // Nothing on the tab pushes the page wider than the phone.
    expect(await sideways(), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
    await expectNoA11yViolations(page, '[data-editor-block="creator-header"]');
  }

  // A row's label sits above its box at this width.
  await profile.getByRole('tab', { name: 'Content' }).click();
  const name = profile.getByLabel(/^Name \(needed\)$/);
  const label = profile.locator('label', { hasText: /^Name/ }).first();
  const [box, words] = await Promise.all([
    name.boundingBox(),
    label.boundingBox(),
  ]);
  expect(words!.y + words!.height).toBeLessThanOrEqual(box!.y + 1);

  // Scrolled down the tab, the tabs stay at the top of the screen.
  await profile.getByRole('tab', { name: 'Style' }).click();
  await page.evaluate(() => window.scrollBy(0, 600));
  const tabs = await profile.getByRole('tablist').boundingBox();
  expect(tabs!.y).toBeGreaterThanOrEqual(0);
  expect(tabs!.y).toBeLessThan(40);

  // The colours pop over inside the screen, low on the screen. (At 520 px, not lower, so the editor's phone bar doesn't
  // cover the swatch and make the click scroll the page first.)
  const swatch = profile
    .locator('[data-setting="nameTint"]')
    .getByRole('button', { name: 'Choose a colour' });
  await swatch.evaluate((one) =>
    window.scrollBy(0, one.getBoundingClientRect().top - 520)
  );
  await swatch.click();
  const colours = page.getByRole('dialog', { name: 'Own name colour' });
  await expect(colours).toBeVisible();
  // Both measured as they're drawn now, after anything the click moved.
  const [pop, under] = (await Promise.all([
    colours.boundingBox(),
    swatch.boundingBox(),
  ])) as [Box, Box];
  expect(pop.x).toBeGreaterThanOrEqual(0);
  expect(pop.x + pop.width).toBeLessThanOrEqual(360);
  expect(pop.y).toBeGreaterThanOrEqual(0);
  expect(pop.y + pop.height).toBeLessThanOrEqual(740);
  // Never over the swatch: above it, or under it when it fits there (the
  // smaller app controls can make it fit).
  expect(
    pop.y + pop.height <= under.y + 1 || pop.y >= under.y + under.height - 1
  ).toBe(true);
  await page.keyboard.press('Escape');
});

test('a list section’s items can be a grid, a row to swipe or masonry, with a count per screen (#642)', async ({
  page,
}, testInfo) => {
  const id = await makeSite(page, 'Layouts');
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('testimonials');
  await sheet.locator('[data-section="testimonials"]').click();
  await expect(sheet).toBeHidden();
  const section = page.locator('[data-editor-block="testimonials"]');
  const add = section.getByRole('button', { name: 'Add quote', exact: true });
  for (const [i, name] of ['Meera', 'Arjun', 'Lena', 'Sam'].entries()) {
    await add.click();
    await section
      .locator(`[data-setting="items.${i}.quote"]`)
      .locator('textarea, input')
      .first()
      .fill(`Quote ${i + 1} is short, clear and fun.`);
    await section
      .locator(`[data-setting="items.${i}.name"]`)
      .locator('input')
      .first()
      .fill(name);
  }
  await saved(page);

  // Layout and its counts are in Style; the counts wait for a layout that
  // puts items side by side.
  await section.getByRole('tab', { name: 'Style' }).click();
  const layout = section.getByRole('radiogroup', {
    name: 'Layout',
    exact: true,
  });
  const group = (name: string) =>
    section.getByRole('radiogroup', { name, exact: true });
  await expect(
    layout.getByRole('radio', { name: 'One under another' })
  ).toHaveAttribute('aria-checked', 'true');
  await expect(group('On a computer')).toHaveCount(0);
  await expect(section.getByLabel('Arrows', { exact: true })).toHaveCount(0);

  await layout.getByRole('radio', { name: 'Swipe sideways' }).click();
  await expect(group('Side by side on a phone')).toBeVisible();
  await expect(group('On a tablet')).toBeVisible();
  await expect(group('On a computer').getByRole('radio')).toHaveCount(6);
  await expect(section.getByLabel('Arrows', { exact: true })).toBeVisible();
  await expect(section.getByLabel('Dots', { exact: true })).toBeVisible();
  await group('On a computer').getByRole('radio', { name: '2' }).click();
  await saved(page);
  await expectNoA11yViolations(page);

  await seePreview(page);
  const block = page.locator(
    '[data-preview-screen] [data-block="testimonials"]'
  );
  const track = block.locator('[data-items-track]');
  await expect(track).toHaveAttribute('role', 'region');
  await expect(block.locator('[data-items="carousel"] > li')).toHaveCount(4);
  // More than fits: the row scrolls sideways, and the page doesn't.
  expect(
    await track.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath(`swipe-${testInfo.project.name}.png`),
  });

  // Masonry and a grid draw from the same settings; the draft keeps them.
  await page.goto(`/sites/${id}/edit`);
  const open = page.getByRole('button', { name: 'Testimonials', exact: true });
  if ((await open.getAttribute('aria-expanded')) !== 'true') await open.click();
  await section.getByRole('tab', { name: 'Style' }).click();
  await expect(
    layout.getByRole('radio', { name: 'Swipe sideways' })
  ).toHaveAttribute('aria-checked', 'true');
  await layout.getByRole('radio', { name: 'Grid' }).click();
  await expect(section.getByLabel('Arrows', { exact: true })).toHaveCount(0);
  await saved(page);
  await seePreview(page);
  await expect(block.locator('[data-items="grid"] > li')).toHaveCount(4);
  await expect(block.locator('[data-items-track]')).toHaveCount(0);
});

test('a collection takes the same layouts, with a count per screen (#650)', async ({
  page,
}, testInfo) => {
  const id = await makeSite(page, 'Collection layouts');
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet.getByLabel('Find a section').fill('collection');
  await sheet.locator('[data-section="collection"]').click();
  await expect(sheet).toBeHidden();
  const section = page.locator('[data-editor-block="collection"]');
  const add = section.getByRole('button', { name: 'Add item', exact: true });
  for (const [i, title] of ['Presets', 'Course', 'Critique'].entries()) {
    await add.click();
    await section
      .locator(`[data-setting="items.${i}.title"]`)
      .locator('input')
      .first()
      .fill(title);
  }
  await saved(page);

  // The old List, Grid and Row to scroll gave way to the shared settings.
  await section.getByRole('tab', { name: 'Style' }).click();
  const layout = section.getByRole('radiogroup', {
    name: 'Layout',
    exact: true,
  });
  await expect(
    layout.getByRole('radio', { name: 'One under another' })
  ).toHaveAttribute('aria-checked', 'true');
  await expect(layout.getByRole('radio')).toHaveCount(4);
  await layout.getByRole('radio', { name: 'Masonry' }).click();
  await expect(
    section.getByRole('radiogroup', { name: 'On a computer', exact: true })
  ).toBeVisible();
  await saved(page);
  await expectNoA11yViolations(page);

  await seePreview(page);
  const block = page.locator('[data-preview-screen] [data-block="collection"]');
  await expect(block.locator('[data-items="masonry"] > li')).toHaveCount(3);
  await page.screenshot({
    path: testInfo.outputPath(`collection-${testInfo.project.name}.png`),
  });
});

test('the preview shows the page in each state a section waits for (C14)', async ({
  page,
}) => {
  const id = await makeSite(page, 'States');
  await page.goto(`/sites/${id}/edit`);
  const show = page.locator('[data-preview-state]');
  // No section waits for a state, so there's nothing to switch.
  await expect(show).toHaveCount(0);

  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'More' }).click();
  await profile
    .getByText('Show after a visitor action', { exact: true })
    .click();
  await profile
    .getByRole('group', { name: 'Show after a visitor action' })
    .getByLabel(/^State/)
    .fill('answered');
  await saved(page);

  await seePreview(page);
  const drawn = page.locator(
    '[data-preview-screen] [data-block="creator-header"]'
  );
  await expect(show).toHaveValue('all');
  await expect(drawn).toHaveCount(1);
  await show.selectOption({ label: 'A new visitor' });
  await expect(drawn).toHaveCount(0);
  await show.selectOption({ label: 'Once “answered” is on' });
  await expect(drawn).toHaveCount(1);
  await expectNoA11yViolations(page);
});
