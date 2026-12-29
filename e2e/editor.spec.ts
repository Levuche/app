import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// The page editor (#20) against the stand-in Buildbase server and a local D1
// database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

async function makeSite(page: Page, name: string) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/**
 * Below the editor's wide layout (the phone project), the sections and the
 * preview take turns, switched in the bottom bar; on a computer both show,
 * and there's no switch.
 */
async function seePreview(page: Page) {
  const show = page
    .locator('[data-editor-tabs]')
    .getByRole('button', { name: 'Preview', exact: true });
  if (await show.isVisible()) await show.click();
}

const blockList = (page: Page) =>
  page
    .locator('[data-editor-block]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-editor-block'))
    );

test('a creator starts a page from the video layout (#18)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/new');
  const layouts = page.locator('[data-starting-layouts]');
  // Links is picked to begin with, and every layout says what it holds.
  await expect(
    layouts.getByRole('radio', { name: 'Links', exact: true })
  ).toBeChecked();
  await expect(layouts.getByRole('radio')).toHaveCount(4);
  await expectNoA11yViolations(page);

  await page.getByLabel('Page name').fill('Theo films');
  await page.getByLabel('Address').fill(newHandle());
  // The drawing covers the radio itself, as the label it is.
  await layouts.locator('[data-layout="video"]').click();
  await expect(
    layouts.getByRole('radio', { name: 'Video creator' })
  ).toBeChecked();
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));

  // The video waits first, then the accounts and links, all empty.
  expect(await blockList(page)).toEqual([
    'creator-header',
    'youtube-video',
    'social-icons',
    'link-list',
  ]);
  await expect(page.locator('[data-preview-screen]')).toContainText(
    'Add links to show this section.'
  );
});

test('a creator fills in their links and sees them in the preview', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await makeSite(page, 'Riya bakes');
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Page' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();

  // The starting layout: the profile shows, the empty lists ask for links.
  const preview = page.locator('[data-preview-screen]');
  await expect(preview.locator('[data-block="creator-header"]')).toContainText(
    'Riya bakes'
  );
  await expect(preview).toContainText('Add accounts to show this section.');
  await expect(preview).toContainText('Add links to show this section.');
  await expectNoA11yViolations(page);

  // Fill in a link: it shows in the preview and saves by itself.
  await page.getByRole('button', { name: 'Links', exact: true }).click();
  // The section's own help is its page in the gallery, in a new tab (#470).
  const help = page.locator('[data-section-help="link-list"]');
  await expect(help).toHaveText('Help with this section');
  await expect(help).toHaveAttribute('href', /\/components\/link-list$/);
  await expect(help).toHaveAttribute('target', '_blank');
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await page.getByLabel(/^Title/).fill('Order a cake');
  await page.getByLabel(/^Address/).fill('https://example.com/cakes');
  await seePreview(page);
  await expect(
    preview.getByRole('link', { name: /Order a cake/ })
  ).toBeVisible();
  await saved(page);

  // Still there after a reload: it was saved as the draft.
  await page.reload();
  await seePreview(page);
  await expect(
    page
      .locator('[data-preview-screen]')
      .getByRole('link', { name: /Order a cake/ })
  ).toBeVisible();

  // The preview takes the width of each screen, on a phone or a tablet too
  // (#1188): a computer page is zoomed down to fit the room there is.
  await page.getByRole('button', { name: 'Computer' }).click();
  await expect(page.locator('[data-preview-screen]')).toHaveAttribute(
    'data-preview-screen',
    'desktop'
  );
  // The page is laid out as a 1200 px computer screen, whatever room the
  // editor has, and zoomed down to fit it, not squeezed into the tablet's
  // layout.
  const drawn = page.locator('[data-preview-page]');
  await expect
    .poll(() => drawn.evaluate((el) => (el as HTMLElement).offsetWidth))
    .toBe(1200);
  const room = (await page.locator('[data-preview-screen]').boundingBox())!;
  expect((await drawn.boundingBox())!.width).toBeLessThanOrEqual(
    room.width + 1
  );
});

test('a page started from an example is a copy of it, sample words and all (#582)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  // As levuche.com's "Make a page like this" sends it (#171).
  await page.goto('/new?example=coaching/maths-made-kind');
  await expect(
    page.getByRole('heading', { name: 'Starting from Maths Made Kind' })
  ).toBeVisible();
  // The example decides the sections, so no starting layout is offered;
  // it asks for a copy or its look only, a copy picked.
  await expect(page.locator('[data-starting-layouts]')).toHaveCount(0);
  await expect(
    page.getByRole('radio', { name: 'A copy of the example' })
  ).toBeChecked();
  await expectNoA11yViolations(page);
  await page.getByLabel('Page name').fill('Priya tutors');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
  expect(await blockList(page)).toEqual([
    'creator-header',
    'section-heading',
    'membership-card',
    'testimonials',
    'faq-list',
    'social-icons',
  ]);
  const preview = page.locator('[data-preview-screen]');
  const header = preview.locator('[data-block="creator-header"]');
  await expect(header).toContainText('Priya tutors');
  await expect(header).toContainText('think they hate maths');
  await expect(preview).toContainText('Work with me');
  await expect(preview).toContainText('Do you offer group rates?');
  await expect(preview).not.toContainText('Maths Made Kind');

  // An example's theme is none of the six looks, so Design says which theme
  // the page has in place of a picked look (#701), until they pick one.
  await page.goto(page.url().replace(/\/edit.*$/, '/edit?tab=design'));
  const looks = page.locator('[data-design-looks]');
  await expect(looks.getByRole('radio', { checked: true })).toHaveCount(0);
  const noLook = page.locator('[data-design-no-look]');
  await expect(noLook).toContainText(
    /None of these is picked: your page has the .+ theme from an example\./
  );
  await page.locator('[data-look="night"]').click();
  await expect(
    page.locator('[data-look="night"] input[type="radio"]')
  ).toBeChecked();
  await expect(noLook).toHaveCount(0);
});

test('opening a section brings it into view on the preview', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'A phone shows the sections or the preview, not both.');
  await signInAs(page, newCreator());
  await page.goto('/new?example=coaching/maths-made-kind');
  await page.getByLabel('Page name').fill('Priya tutors');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));
  // Short enough that the questions start out of sight.
  await page.setViewportSize({ width: 1280, height: 500 });
  const preview = page.locator('[data-preview-screen]');
  const questions = preview.locator(
    '[data-edit-block]:has([data-block="faq-list"])'
  );
  await expect(questions).not.toBeInViewport();
  await page
    .getByRole('button', { name: /Questions and answers/, expanded: false })
    .first()
    .click();
  await expect(questions).toBeInViewport();
});

test('a page started from an example page of tiles keeps its tiles where they were (#536)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/new?example=fitness/northlight-reps');
  await expect(
    page.getByRole('heading', { name: 'Starting from Northlight Reps' })
  ).toBeVisible();
  await page.getByLabel('Page name').fill('Tile copy');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));
  const list = await blockList(page);
  expect(list).toHaveLength(10);
  expect(list[0]).toBe('creator-header');
  expect(list.filter((type) => type === 'logo-tile').length).toBeGreaterThan(4);
  // Even rows came with the copy, so the small tiles are squares.
  const preview = page.locator('[data-preview-screen]');
  await expect(preview.locator('[data-rows="even"]')).toHaveCount(1);
  await expect(preview).toContainText('Tile copy');
});

test('a page can take an example’s look only, with the usual sections (#582)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/new?example=coaching/maths-made-kind');
  await page.getByText('Its look only', { exact: true }).click();
  await page.getByLabel('Page name').fill('Priya looks');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, '/edit'));
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'link-list',
  ]);
  await expect(page.locator('[data-preview-screen]')).not.toContainText(
    'Work with me'
  );
});

test('an unknown example starts the usual way', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/new?example=food/nobody-here');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();
  await expect(page.getByTestId('example-choice')).toHaveCount(0);
  await expect(page.locator('[data-starting-layouts]')).toBeVisible();
});

test('a new page offers examples under the form, and one starts the page', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/new');
  // A blank start stays first: the form, then the examples (#172).
  const picker = page.locator('[data-example-picker]');
  await expect(
    picker.getByRole('heading', { name: 'Or start from an example' })
  ).toBeVisible();
  const examples = picker.locator('[data-example-list]').getByRole('link');
  await expect(examples).toHaveCount(6);
  // A search reads every kind, and says so when nothing fits (#1648).
  const search = picker.getByLabel('Find an example');
  await search.fill('tamarind');
  await expect(examples).toHaveText(['Tamarind Table']);
  await search.fill('zzzz');
  await expect(picker.locator('[data-no-example]')).toBeVisible();
  await expect(examples).toHaveCount(0);
  await search.fill('');
  await picker.getByLabel('Kind of page').selectOption('fitness');
  await expect(examples).toHaveCount(6);
  await picker.getByRole('button', { name: 'Show 6 more' }).click();
  await expect(examples).toHaveCount(12);
  await expectNoA11yViolations(page);
  const width = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(width).toBeLessThanOrEqual(0);

  const name = (await examples.first().innerText()).trim();
  await examples.first().click();
  await expect(page).toHaveURL(/\/new\?example=fitness%2F/);
  await expect(
    page.getByRole('heading', { name: `Starting from ${name}` })
  ).toBeVisible();
  await expect(picker).toHaveCount(0);
});

test('an example drawing shows its pictures, asking no website for them (#1507)', async ({
  page,
}) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    if (/^https:\/\/([a-z0-9-]+\.)*levuche\.com\//.test(request.url()))
      asked.push(request.url());
  });
  await signInAs(page, newCreator());
  await page.goto('/new');
  const list = page.locator('[data-example-list]');
  await list.scrollIntoViewIfNeeded();
  const pictures = list.locator('img[src*="/examples/"]');
  await expect(pictures.first()).toBeAttached();
  // The first card's picture is in view, so it loads whatever `loading` says.
  await expect
    .poll(() =>
      pictures.evaluateAll(
        (all) =>
          all.filter(
            (one) => one instanceof HTMLImageElement && one.naturalWidth > 0
          ).length
      )
    )
    .toBeGreaterThan(0);
  const broken = await pictures.evaluateAll((all) =>
    all
      .filter(
        (one) =>
          one instanceof HTMLImageElement &&
          one.complete &&
          one.currentSrc !== '' &&
          one.naturalWidth === 0
      )
      .map((one) => one.getAttribute('src'))
  );
  expect(broken).toEqual([]);
  expect(asked).toEqual([]);
});

test('the overview shows ideas, and applies one only the way they pick (#581)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Kabir cooks');
  const ideas = page.locator('[data-example-ideas]');
  await expect(
    ideas.getByRole('heading', { name: 'Ideas for your page' })
  ).toBeVisible();
  const cards = ideas.getByRole('listitem').getByRole('button');
  await expect(cards).toHaveCount(3);
  const sheet = page.locator('[data-sheet="example-idea"]');
  const open = async () => {
    await page.goto(`/sites/${id}`);
    await cards.first().click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole('button', { name: 'Use this example' }).click();
    await expect(
      sheet.getByRole('group', { name: 'How do you want to use it?' })
    ).toBeVisible();
  };

  // Looking, and asking, changes nothing.
  await open();
  await expect(
    sheet.getByRole('radio', { name: /Replace my page with this example/ })
  ).toBeChecked();
  await expectNoA11yViolations(page);
  await sheet.getByRole('button', { name: 'Not now' }).click();
  await expect(
    sheet.getByRole('button', { name: 'Use this example' })
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await page.goto(`/sites/${id}/edit`);
  const own = ['creator-header', 'social-icons', 'link-list'];
  expect(await blockList(page)).toEqual(own);

  // Its look only: the sections stay.
  await open();
  await sheet.getByText('Use its look only').click();
  await sheet.getByRole('button', { name: 'Use its look' }).click();
  await expect(sheet.getByRole('status')).toContainText(
    'Your page now has this example’s look.'
  );
  await page.goto(`/sites/${id}/edit`);
  expect(await blockList(page)).toEqual(own);

  // Add its sections: filled in, after the page's own, one header.
  await open();
  await sheet.getByText('Add its sections to my page').click();
  await sheet.getByRole('button', { name: 'Add its sections' }).click();
  const status = sheet.getByRole('status');
  await expect(status).toContainText(/Added \d+ sections/);
  const added = Number(/Added (\d+)/.exec(await status.innerText())![1]);
  await page.goto(`/sites/${id}/edit`);
  const blocks = await blockList(page);
  expect(blocks.slice(0, 3)).toEqual(own);
  expect(blocks).toHaveLength(3 + added);
  expect(blocks.filter((type) => type === 'creator-header')).toHaveLength(1);

  // Replace: the page becomes the example, sample words in, its own name kept.
  await open();
  // The sheet's line under its title is the example's tagline.
  const tagline = (await sheet.locator('p').first().innerText()).trim();
  await sheet.getByRole('button', { name: 'Replace my page' }).click();
  await expect(sheet.getByRole('status')).toContainText(
    /Your page is now a copy of this example, with \d+ sections/
  );
  await page.goto(`/sites/${id}/edit`);
  const replaced = await blockList(page);
  expect(replaced[0]).toBe('creator-header');
  expect(replaced).not.toEqual(blocks);
  const header = page
    .locator('[data-preview-screen]')
    .locator('[data-block="creator-header"]');
  await expect(header).toContainText('Kabir cooks');
  await expect(header).toContainText(tagline);
});

test('blocks are added, moved and removed', async ({ page }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Moving blocks');
  await page.goto(`/sites/${id}/edit`);

  // One "Add a section" opens a sidebar of sections; the new one opens.
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await expect(sheet.getByLabel('Paste a link')).toBeVisible();
  await expectNoA11yViolations(page);
  // Each section says what it's for, under its name.
  await sheet
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Text', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');
  // Typed, as a person would: the editor turns **words** into bold as the
  // second ** goes in (app#1144), which pasting or filling doesn't.
  await page.getByRole('textbox', { name: /^Text/ }).click();
  await page.keyboard.type('Fresh bread every **Saturday**.');
  await expect(
    page.locator('[data-preview-screen] [data-block="text-block"]')
  ).toContainText('Fresh bread every Saturday.');
  await expect(
    page.locator('[data-preview-screen] [data-block="text-block"] strong')
  ).toHaveText('Saturday');
  await saved(page);

  await page.getByRole('button', { name: 'Move Text up' }).click();
  // Screen readers hear where it went.
  await expect(page.locator('[data-moved]')).toHaveText(
    'Text moved to 3 of 4.'
  );
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'text-block',
    'link-list',
  ]);

  // Removed at once, with Undo in the note.
  await page.getByRole('button', { name: 'Social icons', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Social icons' }).click();
  await saved(page);
  await page
    .getByRole('button', { name: 'Undo removing Social icons' })
    .click();
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'text-block',
    'link-list',
  ]);
  // It comes back open, where it was.
  await expect(
    page.getByRole('button', { name: 'Social icons', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Remove Social icons' }).click();
  await saved(page);

  // The new order and the removal were saved.
  await page.reload();
  expect(await blockList(page)).toEqual([
    'creator-header',
    'text-block',
    'link-list',
  ]);
});

test('the Add sidebar finds sections by group and by search', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Finding sections');
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  const count = sheet.locator('[data-section-picker] [role="status"]');
  const sections = sheet.locator('[data-section]');

  // Every section, under its group's heading, each with its own drawing:
  // 65 to add, the six selling sections (Featured product, Product in a
  // list, Free download, Tip jar, Service and Membership) among them now that
  // every page can sell. All of them can be added: none is locked in a pack.
  await expect(count).toHaveText('65 sections');
  await expect(sections).toHaveCount(65);
  await expect(sheet.getByRole('heading', { name: 'Trust' })).toBeVisible();
  await expect(
    sheet.locator('[data-section="faq-list"] [data-section-preview]')
  ).toHaveCount(1);
  // A small drawing of each section's shape, not one icon for its whole
  // group (#705): two sections in Trust are drawn differently.
  await expect(
    sheet.locator('[data-section] [data-section-preview] svg')
  ).toHaveCount(65);
  const drawn = (type: string) =>
    sheet
      .locator(`[data-section="${type}"] [data-section-drawing="${type}"]`)
      .innerHTML();
  expect(await drawn('faq-list')).not.toBe(await drawn('testimonials'));

  // A group narrows the list.
  const groups = sheet.getByRole('group', { name: 'Groups' });
  await groups.getByRole('button', { name: 'Trust' }).click();
  await expect(groups.getByRole('button', { name: 'Trust' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(count).toHaveText('8 sections in Trust');
  await expect(sections).toHaveCount(8);
  // One of ui's pack sections, listed like the rest.
  await expect(sheet.locator('[data-section="timeline"]')).toHaveCount(1);

  // Search looks at names and what each one is for, inside the group.
  await sheet.getByLabel('Find a section').fill('fans');
  await expect(count).toHaveText('1 section found in Trust');
  await sheet.getByLabel('Find a section').fill('picture');
  await expect(count).toHaveText(
    'No sections match “picture” in Trust. Try other words or All.'
  );
  await groups.getByRole('button', { name: 'All' }).click();
  await expect(sections.first()).toHaveAttribute('data-section', 'site-image');
  await expectNoA11yViolations(page);

  // A new search each time it opens.
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await expect(sheet.getByLabel('Find a section')).toHaveValue('');
  await expect(count).toHaveText('65 sections');

  // Reviews isn't offered, so it isn't listed,
  // though the stand-in still lists the old packs' add-ons.
  await sheet.getByLabel('Find a section').fill('reviews');
  await expect(sheet.locator('[data-section="review-summary"]')).toHaveCount(0);

  // A section that was only added from a link before, filled in from the list.
  await sheet.getByLabel('Find a section').fill('questions');
  await sheet.locator('[data-section="faq-list"]').click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Questions and answers', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'link-list',
    'faq-list',
  ]);
});

test('blocks are typed on, moved, added, removed and copied on the page itself', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'On the page');
  await page.goto(`/sites/${id}/edit`);
  await seePreview(page);
  const preview = page.locator('[data-preview-screen]');
  // Each block in the preview is in a frame named for it, with its buttons.
  const frame = (name: string) =>
    preview.getByRole('group', { name, exact: true });

  // The name is typed where it shows, and saves as the panel does.
  await preview.locator('[data-edit="name"]').click();
  const box = preview.getByRole('textbox');
  await box.fill('Riya’s bakery');
  await box.press('Enter');
  await expect(page.getByLabel(/^Name \(needed\)$/)).toHaveValue(
    'Riya’s bakery'
  );
  await saved(page);

  // Moved with the frame's own button.
  await frame('Social icons').focus();
  await frame('Social icons')
    .getByRole('button', { name: 'Move down' })
    .click();
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'link-list',
    'social-icons',
  ]);

  // A block put right under the profile, from the frame's menu.
  await frame('Profile').focus();
  await frame('Profile')
    .getByRole('button', { name: 'Add a section below' })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await expect(sheet.locator('[data-add-after]')).toHaveText(
    'It goes below Profile.'
  );
  await sheet.locator('[data-section="text-block"]').click();
  await expect(sheet).toBeHidden();
  // It opens in the list; a phone stays on the preview, where it was added.
  // (By its place in the list: the closed Add sheet has a Text button too.)
  await expect(
    page.locator('[data-editor-block="text-block"] button[aria-expanded]')
  ).toHaveAttribute('aria-expanded', 'true');
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'text-block',
    'link-list',
    'social-icons',
  ]);

  // Removed from the page at once; the note can put it back.
  await frame('Social icons').focus();
  await frame('Social icons')
    .getByRole('button', { name: 'Remove', exact: true })
    .click();
  await expect(page.locator('[data-pasted-notice]')).toContainText(
    'Removed Social icons.'
  );
  await saved(page);

  // Copied, right after itself.
  await frame('Links').focus();
  await frame('Links').getByRole('button', { name: 'Duplicate' }).click();
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'text-block',
    'link-list',
    'link-list',
  ]);

  // The Edit button opens the section in the list.
  await frame('Text').focus();
  await frame('Text')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await expect(
    page.getByRole('button', { name: 'Text', exact: true })
  ).toBeFocused();
  // The pointer off the preview, so no section's hover-only buttons count
  // in the check (where it rests depends on the screen's layout).
  await page.mouse.move(0, 0);
  await expectNoA11yViolations(page);

  // All of it was saved.
  await page.reload();
  expect(await blockList(page)).toEqual([
    'creator-header',
    'text-block',
    'link-list',
    'link-list',
  ]);
  await expect(
    page.locator('[data-preview-screen] [data-block="creator-header"]')
  ).toContainText('Riya’s bakery');
});

test('on a phone, tabs switch between the sections, the design and the preview', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Phone first');
  await page.goto(`/sites/${id}/edit`);

  const bar = page.locator('[data-editor-bar]');
  const tabs = page.locator('[data-editor-tabs]');
  const preview = page.locator('[data-preview-screen]');
  await expect(bar.getByRole('button', { name: 'Publish' })).toBeVisible();
  await expect(bar.locator('[data-save]')).toHaveText('Saved');
  await expect(preview).toBeHidden();
  // Only the phone preview here, so no screen switch.
  await expect(page.getByRole('group', { name: 'Screen' })).toBeHidden();

  await tabs.getByRole('button', { name: 'Preview', exact: true }).click();
  await expect(preview).toBeVisible();
  await expect(
    tabs.getByRole('button', { name: 'Preview', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(
    tabs.getByRole('button', { name: 'Sections', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toBeHidden();
  await expectNoA11yViolations(page);

  await tabs.getByRole('button', { name: 'Sections', exact: true }).click();
  await expect(preview).toBeHidden();
  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toBeVisible();
});

test('a creator picks a look, a colour and a layout on the Design tab (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Made to look');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const backToEditing = async () => {
    const edit = page.locator('[data-back-to-editing]');
    if (await edit.isVisible()) await edit.click();
  };

  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  // A dark look makes the page dark.
  await page.locator('[data-look="night"]').click();
  await expect(page.getByRole('radio', { name: 'Night' })).toBeChecked();
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'dark');
  await backToEditing();

  // Another look, then a colour of the creator's own and one column.
  await page.locator('[data-look="clean"]').click();
  // A ready colour is one tap, and shows which one is in use.
  const accents = page.getByRole('group', { name: 'Ready accent colours' });
  await accents.getByRole('button', { name: 'Violet' }).click();
  await expect(
    page.getByLabel('Buttons and links', { exact: true })
  ).toHaveValue('#7c3aed');
  await expect(accents.getByRole('button', { name: 'Violet' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await page.getByLabel('Buttons and links', { exact: true }).fill('#1d4ed8');
  await expect(accents.getByRole('button', { name: 'Violet' })).toHaveAttribute(
    'aria-pressed',
    'false'
  );
  await expect(
    page.getByRole('button', { name: 'Use Clean’s colours again' })
  ).toBeVisible();
  await page.getByRole('radio', { name: /One column/ }).check();
  // A glow from a corner behind every section.
  const backgrounds = page.locator('[data-page-backgrounds]');
  await expect(
    backgrounds.getByRole('radio', { name: /^Plain/ })
  ).toBeChecked();
  await backgrounds.getByRole('radio', { name: /^Glow/ }).check();
  const corners = page.getByRole('group', { name: 'Where the glow starts' });
  await expect(
    corners.getByRole('radio', { name: 'Top', exact: true })
  ).toBeChecked();
  await corners.getByRole('radio', { name: 'Top right' }).check();
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'light');
  await expect(preview).toHaveAttribute('style', /--site-accent:\s*#1d4ed8/);
  await expect(preview).toHaveAttribute('data-page-background', 'glow');
  await expect(preview).toHaveAttribute('style', /--page-glow-at:\s*100% 0%/);
  await expect(
    page.locator('[data-preview-screen] [data-frame="column"]')
  ).toBeVisible();

  // It was saved as the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Clean' })).toBeChecked();
  await expect(
    page.getByLabel('Buttons and links', { exact: true })
  ).toHaveValue('#1d4ed8');
  await expect(page.getByRole('radio', { name: /One column/ })).toBeChecked();
  await expect(
    page
      .locator('[data-page-backgrounds]')
      .getByRole('radio', { name: /^Glow/ })
  ).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Top right' })).toBeChecked();
  await expectNoA11yViolations(page);

  // Dots in place of the glow; the corner choice goes with it.
  await page
    .locator('[data-page-backgrounds]')
    .getByRole('radio', { name: /^Dots/ })
    .check();
  await expect(page.getByRole('radio', { name: 'Top right' })).toHaveCount(0);
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-page-pattern', 'dots');
  await backToEditing();

  // Its look's own colours come back in one press.
  await page.getByRole('button', { name: 'Use Clean’s colours again' }).click();
  await expect(
    page.getByRole('button', { name: 'Use Clean’s colours again' })
  ).toHaveCount(0);
  await saved(page);
});

test('a creator picks light, dark or the visitor’s device (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Day and night');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const schemes = page.locator('[data-design-schemes]');
  const backToEditing = async () => {
    const edit = page.locator('[data-back-to-editing]');
    if (await edit.isVisible()) await edit.click();
  };

  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-look="clean"]').click();
  await expect(schemes.getByRole('radio', { name: /^Light/ })).toBeChecked();
  await expect(page.locator('[data-design-versions]')).toHaveCount(0);

  // Clean's dark version.
  await schemes.getByRole('radio', { name: /^Dark/ }).check();
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'dark');
  await expect(preview).toHaveAttribute('style', /--site-bg:\s*#0b1120/);
  await backToEditing();

  // Both versions: the colour fields change the one the preview shows.
  await schemes
    .getByRole('radio', { name: /^Match the visitor’s device/ })
    .check();
  const versions = page.getByRole('group', { name: 'Colours for' });
  await expect(
    versions.getByRole('radio', { name: 'Dark version' })
  ).toBeChecked();
  await page
    .getByRole('textbox', { name: 'Page background', exact: true })
    .fill('#101828');
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'dark');
  await expect(preview).toHaveAttribute('style', /--site-bg:\s*#101828/);
  await backToEditing();
  await versions.getByRole('radio', { name: 'Light version' }).check();
  await expect(
    page.getByRole('textbox', { name: 'Page background', exact: true })
  ).toHaveValue('#ffffff');
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'light');
  await backToEditing();
  await expectNoA11yViolations(page);

  // Saved as the draft, both versions.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    page
      .locator('[data-design-schemes]')
      .getByRole('radio', { name: /^Match the visitor’s device/ })
  ).toBeChecked();
  await page
    .getByRole('group', { name: 'Colours for' })
    .getByRole('radio', { name: 'Dark version' })
    .check();
  await expect(
    page.getByRole('textbox', { name: 'Page background', exact: true })
  ).toHaveValue('#101828');
});

test('a light brand colour is kept as picked, saying how the page shows it (#247)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Yellow brand');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const backToEditing = async () => {
    const edit = page.locator('[data-back-to-editing]');
    if (await edit.isVisible()) await edit.click();
  };
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-look="clean"]').click();

  // A code pasted in the box, as brand colours come.
  const code = page.getByLabel('Buttons and links: colour code');
  await code.fill('#FDE047');
  await code.press('Enter');
  await expect(code).toHaveValue('#fde047');
  await expect(
    page.getByLabel('Buttons and links', { exact: true })
  ).toHaveValue('#fde047');
  const note = page.locator('[data-color-note="design-accent"]');
  await expect(note).toContainText(
    'Shown a shade darker on your page so buttons and links stand out'
  );
  await saved(page);
  await expectNoA11yViolations(page);

  // A dark page shows it as picked.
  await page
    .getByRole('button', { name: /^Keep it as picked on a \w+ page$/ })
    .click();
  await expect(note).toHaveCount(0);
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'dark');
  await expect(preview).toHaveAttribute('style', /--site-accent:\s*#fde047/);
  await backToEditing();

  // What was picked is kept with the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(page.getByLabel('Buttons and links: colour code')).toHaveValue(
    '#fde047'
  );

  // A code that isn't one says so, and changes nothing.
  const bg = page.getByLabel('Page background: colour code');
  const before = await bg.inputValue();
  await bg.fill('yellowish');
  await bg.press('Tab');
  await expect(page.getByText('That isn’t a colour code.')).toBeVisible();
  await expect(bg).toHaveAttribute('aria-invalid', 'true');
  await bg.fill(before);
  await bg.press('Tab');
  await expect(page.getByText('That isn’t a colour code.')).toHaveCount(0);
});

test('a creator gives headings and subheadings their own colours (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Heading colours');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const backToEditing = async () => {
    const edit = page.locator('[data-back-to-editing]');
    if (await edit.isVisible()) await edit.click();
  };
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-look="clean"]').click();

  const headings = page.getByLabel('Headings: colour code', { exact: true });
  const subheadings = page.getByLabel('Subheadings: colour code', {
    exact: true,
  });
  await headings.fill('#9A3E16');
  await headings.press('Enter');
  await expect(headings).toHaveValue('#9a3e16');
  await subheadings.fill('#1F4E79');
  await subheadings.press('Enter');
  await expect(subheadings).toHaveValue('#1f4e79');
  await saved(page);
  await expectNoA11yViolations(page);

  // A colour too light to read isn't kept, and the field says why.
  await headings.fill('#F6E0D0');
  await headings.press('Enter');
  await expect(
    page.locator('[data-design-heading-colour="heading"]')
  ).toContainText('headings need 4.5 to 1');

  // The preview draws both.
  await seePreview(page);
  await expect(preview).toHaveAttribute(
    'style',
    /--site-heading-color:\s*#9a3e16/
  );
  await expect(preview).toHaveAttribute(
    'style',
    /--site-subheading-color:\s*#1f4e79/
  );
  await backToEditing();

  // Kept with the draft, and put back on the text colour one at a time.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    page.getByLabel('Headings: colour code', { exact: true })
  ).toHaveValue('#9a3e16');
  await page
    .getByRole('button', { name: 'Use the text colour for headings' })
    .click();
  await expect(
    page.getByRole('button', { name: 'Use the text colour for headings' })
  ).toHaveCount(0);
  await expect(
    page.getByLabel('Subheadings: colour code', { exact: true })
  ).toHaveValue('#1f4e79');
  await saved(page);
});

test('an Auto page gives each version its own heading colour (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Heading colours both ways');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const backToEditing = async () => {
    const edit = page.locator('[data-back-to-editing]');
    if (await edit.isVisible()) await edit.click();
  };
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-look="clean"]').click();
  await page
    .locator('[data-design-schemes]')
    .getByRole('radio', { name: /^Match the visitor’s device/ })
    .check();
  const versions = page.getByRole('group', { name: 'Colours for' });
  const headings = page.getByLabel('Headings: colour code', { exact: true });

  // The light version takes a maroon that would never read on the dark one.
  await versions.getByRole('radio', { name: 'Light version' }).check();
  await headings.fill('#9A3E16');
  await headings.press('Enter');
  await expect(headings).toHaveValue('#9a3e16');
  await saved(page);

  // The dark version starts with none of its own, refuses the maroon and
  // takes a lighter shade.
  await versions.getByRole('radio', { name: 'Dark version' }).check();
  await expect(
    page.locator('[data-design-heading-colour="heading"]')
  ).toContainText('take the text colour until you pick one');
  await headings.fill('#9A3E16');
  await headings.press('Enter');
  await expect(
    page.locator('[data-design-heading-colour="heading"]')
  ).toContainText('on your dark page');
  await headings.fill('#F2A97E');
  await headings.press('Enter');
  await expect(headings).toHaveValue('#f2a97e');
  await saved(page);
  await expectNoA11yViolations(page);

  // The preview of each version draws its own.
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site', 'dark');
  await expect(preview).toHaveAttribute(
    'style',
    /--site-heading-color:\s*#f2a97e/
  );
  await backToEditing();
  await versions.getByRole('radio', { name: 'Light version' }).check();
  await seePreview(page);
  await expect(preview).toHaveAttribute(
    'style',
    /--site-heading-color:\s*#9a3e16/
  );
  await backToEditing();

  // Kept with the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page
    .getByRole('group', { name: 'Colours for' })
    .getByRole('radio', { name: 'Dark version' })
    .check();
  await expect(
    page.getByLabel('Headings: colour code', { exact: true })
  ).toHaveValue('#f2a97e');
});

test('a viewer sees the page but cannot change it', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Look only');
  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);

  await signInAs(page, viewer);
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-first-steps]')).toHaveCount(0);
  await page.goto(`/sites/${id}/edit`);
  await expect(page.locator('[data-save]')).toContainText(
    'You can look at this page, but not change it. Ask Sam Rivera, the owner'
  );
  await expect(
    page.getByRole('button', { name: 'Add a section', exact: true })
  ).toHaveCount(0);
  await expect(page.locator('[data-open-publish]')).toHaveCount(0);
  await expect(
    page.locator('[data-preview-screen] [data-block-frame-bar] button')
  ).toHaveCount(0);
  await expect(page.locator('[data-edit-mode]')).toHaveCount(0);
  await expect(page.getByLabel(/^Name \(needed\)$/)).toBeDisabled();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Clean' })).toBeDisabled();
  await expect(
    page.getByLabel('Buttons and links', { exact: true })
  ).toBeDisabled();
});

// A 1×1 PNG, as a camera roll might hand it over.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

test('a creator uploads a profile picture (#24)', async ({ page, request }) => {
  await signInAs(page, newCreator());
  await makeSite(page, 'Asha paints');
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Page' })
    .click();
  // The first section, the profile, opens with the editor.
  await expect(
    page
      .locator('[data-editor-block="creator-header"]')
      .getByRole('button')
      .first()
  ).toHaveAttribute('aria-expanded', 'true');

  // Something that isn't a picture is turned away in plain words.
  await page.getByLabel('Upload profile picture').setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a picture'),
  });
  await expect(
    page.getByRole('status').filter({ hasText: 'JPEG' })
  ).toBeVisible();

  // A picture uploads, fills the field and shows in the preview.
  await page.getByLabel('Upload profile picture').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(
    page.getByRole('status').filter({ hasText: 'Uploaded.' })
  ).toBeVisible();
  const field = page.getByLabel(/^Profile picture/);
  await expect(field).toHaveValue(new RegExp(`^${APP}/files/[0-9a-f-]{36}$`));
  const address = await field.inputValue();
  await saved(page);
  await expect(
    page.locator('[data-preview-screen] img[src*="/files/"]')
  ).toHaveCount(1);

  // The picture is served from the app, kept long and never run as a page.
  const picture = await request.get(address);
  expect(picture.status()).toBe(200);
  expect(picture.headers()['content-type']).toMatch(/^image\/(webp|png|jpeg)$/);
  expect(picture.headers()['content-security-policy']).toContain('sandbox');
  expect(picture.headers()['cache-control']).toContain('immutable');

  // A width the picture isn't wider than, or one that isn't offered, is
  // the original (src/lib/picture-sizes.ts).
  for (const width of ['400', '640']) {
    const same = await request.get(`${address}?w=${width}`);
    expect(same.status()).toBe(200);
    expect(same.headers()['content-type']).toBe(
      picture.headers()['content-type']
    );
    expect((await same.body()).length).toBe((await picture.body()).length);
  }

  // A picture that isn't kept isn't there.
  const missing = await request.get(`${APP}/files/${randomUUID()}`);
  expect(missing.status()).toBe(404);
});

test('a picture is one row: a thumbnail, Upload, Replace, Remove and an address (#179)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await makeSite(page, 'Asha draws');
  await page
    .getByRole('navigation', { name: 'Your page' })
    .getByRole('link', { name: 'Page' })
    .click();
  const row = page.locator('[data-setting="avatar"]');
  const address = page.getByLabel(/^Profile picture/);
  await expect(address).toBeHidden();
  await expect(row.locator('img')).toHaveCount(0);

  // A file dropped on the row uploads and shows as the thumbnail.
  const files = await page.evaluateHandle((data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const dropped = new DataTransfer();
    dropped.items.add(new File([bytes], 'me.png', { type: 'image/png' }));
    return dropped;
  }, PNG.toString('base64'));
  await row
    .locator('[data-picture-row]')
    .dispatchEvent('drop', { dataTransfer: files });
  await expect(row.getByRole('status')).toHaveText('Uploaded.');
  await expect(row.locator('img')).toHaveAttribute(
    'src',
    new RegExp(`^${APP}/files/`)
  );
  await expect(address).toHaveValue(new RegExp(`^${APP}/files/`));
  await expect(page.getByLabel('Replace profile picture')).toBeAttached();
  await saved(page);

  // Remove takes it away; Upload is back.
  await row.getByRole('button', { name: 'Remove profile picture' }).click();
  await expect(row.locator('img')).toHaveCount(0);
  await expect(page.getByLabel('Upload profile picture')).toBeAttached();
  await saved(page);

  // An address is pasted in its own box, made a full link when left.
  await row.getByRole('button', { name: 'Use an address' }).click();
  await expect(address).toBeVisible();
  await address.fill('example.com/a.jpg');
  await address.blur();
  await expect(address).toHaveValue('https://example.com/a.jpg');
  await saved(page);
  await expectNoA11yViolations(page);
});

// A one-second WebM clip, 64 px square, with its length written (ffmpeg).
const CLIP = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAJxEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEMTbuMU6uEHFO7a1OsggJb7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECPQAAAAAAAFlSua8GuAQAAAAAAADjXgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAX14QDgibCBQLqBQJqBAhJUw2fUc3PRY8CLY8WIAAAAAAAAAAFnyJxFo4dFTkNPREVSRIePTGF2YyBsaWJ2cHgtdnA5Z8ihRaOIRFVSQVRJT05Eh5MwMDowMDowMS4wMDAwMDAwMDAAH0O2dUDw54EAo66BAACAgkmDQgAD8AP2ADgkHBhCAAAwYAAAE7//948AACP////zEDf////6e0AAo5OBAGQAhgBAkpwASUAAAyAAAFRwo5OBAMgAhgBAkpwASsAAAyAAAFRwo5OBASwAhgBAkpwAScAAAyAAAFRwo5OBAZAAhgBAkpwASKAAAyAAAFRwo5OBAfQAhgBAkpwAR4AAAyAAAFRwo5OBAlgAhgBAkpwARuAAAyAAAFRwo5OBArwAhgBAkpwARkAAAyAAAFRwo5OBAyAAhgBAkpwARcAAAyAAAFRwo5OBA4QAhgBAkpwARUAAAyAAAFRwHFO7a5G7j7OBALeK94EB8YIBZfCBAw==',
  'base64'
);

test('a creator uploads a clip for a section’s video background (app#999)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Clip behind');
  await page.goto(`/sites/${id}/edit`);
  const texts = page.locator('[data-editor-block="text-block"]');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  const text = texts.first();
  await text.getByRole('textbox', { name: /^Text/ }).fill('Over a clip');
  await saved(page);
  await text.getByRole('tab', { name: 'Style' }).click();
  await text.locator('[data-setting="background"] summary').click();
  await text
    .locator('[data-setting="background.type"]')
    .getByRole('radio', { name: 'Video', exact: true })
    .click();
  const row = text.locator('[data-setting="background.video"]');

  // Something that isn't a clip is turned away in plain words.
  await row.getByLabel('Upload video').setInputFiles({
    name: 'me.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(row.getByRole('status')).toContainText('MP4 or WebM');

  // A clip uploads and fills the field.
  await row.getByLabel('Upload video').setInputFiles({
    name: 'waves.webm',
    mimeType: 'video/webm',
    buffer: CLIP,
  });
  await expect(row.getByRole('status')).toHaveText('Uploaded.');
  const address = row.getByLabel('Video address');
  await expect(address).toHaveValue(new RegExp(`^${APP}/files/[0-9a-f-]{36}$`));
  await expect(row.getByLabel('Replace video')).toBeAttached();
  await saved(page);

  // Served as a clip, a range at a time, as Safari asks for it.
  const clip = await address.inputValue();
  const whole = await request.get(clip);
  expect(whole.status()).toBe(200);
  expect(whole.headers()['content-type']).toBe('video/webm');
  expect(whole.headers()['accept-ranges']).toBe('bytes');
  const part = await request.get(clip, { headers: { Range: 'bytes=0-1' } });
  expect(part.status()).toBe(206);
  expect(part.headers()['content-range']).toBe(`bytes 0-1/${CLIP.length}`);
  expect((await part.body()).length).toBe(2);
  await expectNoA11yViolations(page);
});

test('a creator runs two colours behind the page (#3)', async ({ page }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Two colours');
  await page.goto(`/sites/${id}/edit?tab=design`);
  await page.locator('[data-look="clean"]').click();
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^Two colours/ }).check();
  const way = page.getByRole('group', { name: 'Which way it runs' });
  await expect(way.getByRole('radio', { name: 'Diagonal' })).toBeChecked();
  await way.getByRole('radio', { name: 'Across' }).check();
  const drift = page.getByRole('checkbox', { name: /^Drift across once/ });
  await expect(drift).not.toBeChecked();
  await drift.check();
  await saved(page);
  await expectNoA11yViolations(page);

  // Soft enough to read on: each colour mixed into the page colour.
  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'gradient');
  await expect(preview).toHaveAttribute(
    'style',
    /--page-gradient:\s*linear-gradient\(90deg, color-mix\(/
  );
  // It drifts across once, unless the visitor asks for less motion.
  await expect(preview).toHaveAttribute('data-page-background-move', 'true');
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Saved as the draft; the fade has no direction to pick.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    backgrounds.getByRole('radio', { name: /^Two colours/ })
  ).toBeChecked();
  await expect(way.getByRole('radio', { name: 'Across' })).toBeChecked();
  await expect(drift).toBeChecked();
  await backgrounds.getByRole('radio', { name: /^Fade/ }).check();
  await expect(way).toHaveCount(0);
  await expect(drift).toHaveCount(0);
});

test('a creator layers dots and a glow behind the page (C10)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Layers');
  await page.goto(`/sites/${id}/edit?tab=design`);
  await page.locator('[data-look="clean"]').click();
  const backgrounds = page.locator('[data-page-backgrounds]');

  // The ready-made one: faint dots over a glow from one corner.
  await backgrounds.getByRole('radio', { name: /^A glow with dots/ }).check();
  await saved(page);
  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'layers');
  await expect(preview).toHaveAttribute(
    'style',
    /--page-layers:\s*radial-gradient\(/
  );
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Their own list starts from it, one row a layer.
  await backgrounds.getByRole('radio', { name: /^Your own layers/ }).check();
  const layers = page.locator('[data-page-layers]');
  await expect(layers.locator('details')).toHaveCount(2);
  await expectNoA11yViolations(page);
  // A row opens to show its settings and its Remove.
  await layers.locator('summary').first().click();
  await layers.getByRole('button', { name: 'Remove layer 1' }).click();
  await expect(layers.locator('details')).toHaveCount(1);
  await saved(page);

  // Saved as the draft: just the glow, as their own list.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    backgrounds.getByRole('radio', { name: /^Your own layers/ })
  ).toBeChecked();
  await expect(layers.locator('details')).toHaveCount(1);

  // With no layer left the page is plain again.
  await layers.locator('summary').first().click();
  await layers.getByRole('button', { name: 'Remove layer 1' }).click();
  await expect(
    backgrounds.getByRole('radio', { name: /^Plain/ })
  ).toBeChecked();
  await expect(layers).toHaveCount(0);
  await saved(page);
});

test('a creator puts twinkling stars behind the page (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Stars');
  await page.goto(`/sites/${id}/edit?tab=design`);
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^Stars/ }).check();
  // They twinkle as the page opens unless the creator says otherwise.
  const twinkle = page.getByRole('checkbox', {
    name: /^Twinkle as the page opens/,
  });
  await expect(twinkle).toBeChecked();
  await saved(page);
  await expectNoA11yViolations(page);

  // Drawn in the page's colours, under the words.
  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'pattern');
  await expect(preview).toHaveAttribute('data-page-pattern', 'stars');
  await expect(preview).toHaveAttribute('data-page-background-move', 'true');
  await expect(preview).toHaveAttribute('style', /--page-ink:\s*color-mix\(/);
  const mask = await preview.evaluate((element) => {
    const layer = getComputedStyle(element, '::before');
    return layer.maskImage || layer.webkitMaskImage;
  });
  expect(mask).toContain('data:image/svg+xml');
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Still stars are kept through a reload; other backgrounds have no twinkle.
  await twinkle.uncheck();
  await saved(page);
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    backgrounds.getByRole('radio', { name: /^Stars/ })
  ).toBeChecked();
  await expect(twinkle).not.toBeChecked();
  await backgrounds.getByRole('radio', { name: /^Dots/ }).check();
  await expect(twinkle).toHaveCount(0);
});

test('a creator puts their own picture behind the page (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Behind the page');
  await page.goto(`/sites/${id}/edit?tab=design`);
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^A picture/ }).check();
  await page.getByLabel('Upload your picture', { exact: true }).setInputFiles({
    name: 'beach.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(
    backgrounds.getByRole('status').filter({ hasText: 'Uploaded.' })
  ).toBeVisible();
  await expect(
    backgrounds.getByRole('img', { name: 'Your background picture' })
  ).toHaveAttribute('src', new RegExp(`^${APP}/files/[0-9a-f-]{36}$`));
  await saved(page);

  // Drawn behind every section, under the page colour.
  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'image');
  await expect(preview).toHaveAttribute('style', /--page-picture:\s*url\(/);
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // More colour over it, and its top showing.
  const cover = page.getByRole('group', { name: 'Page colour over it' });
  await cover.getByRole('radio', { name: 'More colour' }).check();
  await page
    .getByRole('group', { name: 'Which part shows' })
    .getByRole('radio', { name: 'Top' })
    .check();
  await saved(page);
  await expectNoA11yViolations(page);

  // Saved as the draft; another background and back keeps the picture.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    backgrounds.getByRole('radio', { name: /^A picture/ })
  ).toBeChecked();
  await expect(cover.getByRole('radio', { name: 'More colour' })).toBeChecked();
  await backgrounds.getByRole('radio', { name: /^Dots/ }).check();
  await expect(page.locator('[data-page-picture]')).toHaveCount(0);
  await backgrounds.getByRole('radio', { name: /^A picture/ }).check();
  await expect(
    backgrounds.getByRole('img', { name: 'Your background picture' })
  ).toBeVisible();
  await expect(cover.getByRole('radio', { name: 'More colour' })).toBeChecked();
});

test('a creator picks one of our pictures for behind the page (#3)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Ready picture');
  await page.goto(`/sites/${id}/edit?tab=design`);
  const backgrounds = page.locator('[data-page-backgrounds]');
  await backgrounds.getByRole('radio', { name: /^A picture/ }).check();
  const ours = page.getByRole('group', { name: 'Pick one of ours' });
  await expect(ours.getByRole('radio')).toHaveCount(9);
  // The radio is hidden; the whole tile is its label, as a look's is.
  await ours.locator('[data-ready-picture="dunes"]').click();
  await expect(ours.getByRole('radio', { name: 'Dunes' })).toBeChecked();
  await saved(page);
  await expect(
    backgrounds.getByRole('img', { name: 'Your background picture' })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Drawn behind every section, from the app, under the page colour.
  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-page-background', 'image');
  await expect(preview).toHaveAttribute(
    'style',
    /--page-picture:\s*url\(["']?[^)]*\/backgrounds\/dunes\.webp/
  );
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Another of ours keeps the cover picked for the first.
  const cover = page.getByRole('group', { name: 'Page colour over it' });
  await cover.getByRole('radio', { name: 'More colour' }).check();
  await ours.locator('[data-ready-picture="night"]').click();
  await expect(ours.getByRole('radio', { name: 'Night sky' })).toBeChecked();
  await expect(cover.getByRole('radio', { name: 'More colour' })).toBeChecked();
  await saved(page);

  // Saved as the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(ours.getByRole('radio', { name: 'Night sky' })).toBeChecked();
  await expect(cover.getByRole('radio', { name: 'More colour' })).toBeChecked();
});

test('a section’s Edit button on the page brings back the Sections tab', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Back to sections');
  await page.goto(`/sites/${id}/edit?tab=design`);
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
  await seePreview(page);
  const frame = page
    .locator('[data-preview-screen]')
    .getByRole('group', { name: 'Links', exact: true });
  await frame.focus();
  await frame.getByRole('button', { name: 'Edit', exact: true }).click();

  await expect(
    page.getByRole('heading', { name: 'Sections', level: 2 })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Design', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');
  await expect(
    page.locator('[data-editor-block="link-list"] button[aria-expanded]')
  ).toHaveAttribute('aria-expanded', 'true');
});

test('a creator sets the page width, the space between sections and exact corners (C18)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Narrow column');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const sizing = page.locator('[data-design-sizing]');
  const exact = (name: string) =>
    sizing.locator(`[data-setting="${name}"]`).getByLabel('Exact value');
  // Each size is a word (#706); Custom opens its exact number.
  const word = (name: string, option: string) =>
    sizing
      .locator(`[data-size="${name}"]`)
      .getByRole('radio', { name: option, exact: true });

  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    sizing.getByRole('radiogroup', { name: 'Content width' })
  ).toBeVisible();
  // Nothing set yet, so nothing to put back; each shows the usual, in words.
  await expect(page.locator('[data-design-sizing-reset]')).toHaveCount(0);
  await expect(word('width', 'Medium')).toBeChecked();
  await expect(word('sectionGap', 'Medium')).toBeChecked();
  await expect(exact('width')).toHaveCount(0);
  await expectNoA11yViolations(page);

  await word('sectionGap', 'Small').click();
  await expect(word('sectionGap', 'Small')).toBeChecked();
  await word('width', 'Custom').click();
  await exact('width').fill('488');
  await word('radius', 'Custom').click();
  await exact('radius').fill('22');
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-page-width', '');
  await expect(preview).toHaveAttribute('data-section-gap', '');
  await expect(preview).toHaveAttribute(
    'style',
    /--site-page-width:\s*30\.5rem/
  );
  await expect(preview).toHaveAttribute('style', /--site-radius:\s*22px/);
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Saved as the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(exact('width')).toHaveValue('488');
  await expect(exact('radius')).toHaveValue('22');
  await expect(word('sectionGap', 'Small')).toBeChecked();
  await expectNoA11yViolations(page);

  // A new look keeps the width and spacing, and brings its own corners.
  await page.locator('[data-look="night"]').click();
  await saved(page);
  await expect(exact('width')).toHaveValue('488');
  await expect(word('radius', 'Custom')).not.toBeChecked();

  // All back to the usual sizes in one press.
  await page.locator('[data-design-sizing-reset]').click();
  await saved(page);
  await expect(word('width', 'Medium')).toBeChecked();
  await expect(exact('width')).toHaveCount(0);
  await expect(page.locator('[data-design-sizing-reset]')).toHaveCount(0);
});

test('a creator gives every section one shadow, and a section shows where it comes from (#770)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Every section');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const every = page.locator('[data-design-every-section]');
  const large = every
    .locator('[data-setting="sectionDefaults.shadow"]')
    .getByRole('radio', { name: 'Large', exact: true });

  // A Text section, a card in the usual card colour, with no shadow of its own.
  const texts = page.locator('[data-editor-block="text-block"]');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(texts).toHaveCount(1);
  const text = texts.first();
  // An empty Text section isn't drawn, so give it words.
  await text.getByRole('textbox', { name: /^Text/ }).fill('Every card');
  await saved(page);
  await text.getByRole('tab', { name: 'Style' }).click();
  // Nothing set for every section yet, so no note.
  await expect(
    text.locator('[data-setting="shadow"] [data-setting-note]')
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(every.getByText('Every section', { exact: true })).toBeVisible();
  await expect(page.locator('[data-design-every-section-reset]')).toHaveCount(
    0
  );
  const shadowed = preview.locator('[data-shadow="lg"]');
  const before = await shadowed.count();
  await large.click();
  await saved(page);
  await seePreview(page);
  // The Text section, at least, now draws the page's shadow.
  await expect.poll(() => shadowed.count()).toBeGreaterThan(before);
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Saved as the draft.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(large).toHaveAttribute('aria-checked', 'true');
  await expectNoA11yViolations(page);

  // The section says its blank shadow follows the page's.
  await page.getByRole('button', { name: 'Sections', exact: true }).click();
  const opener = text.locator('button[aria-expanded]').first();
  if ((await opener.getAttribute('aria-expanded')) !== 'true')
    await opener.click();
  await text.getByRole('tab', { name: 'Style' }).click();
  const note = text.locator('[data-setting="shadow"] [data-setting-note]');
  await expect(note).toHaveAttribute('data-setting-note', 'note');
  await expect(note).toContainText('Design, Every section');

  // Back to each section's own in one press.
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.locator('[data-design-every-section-reset]').click();
  await saved(page);
  await expect(page.locator('[data-design-every-section-reset]')).toHaveCount(
    0
  );
});

test('a creator writes custom style for the page and one section, checked and kept inside the page (C19)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Own style');
  await page.goto(`/sites/${id}/edit`);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  const custom = page.locator('[data-design-custom-style]');
  const css = custom.getByLabel('Your own code (CSS)', { exact: true });

  // One section's own style, on its More tab.
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'More' }).click();
  const own = profile.getByLabel('Custom style (advanced)', { exact: true });
  await own.fill('& { outline: 3px solid rgb(1, 2, 3) }');
  await expect(profile.locator('[data-style-issues]')).toHaveCount(0);
  // Shown in the preview before it's applied (#729).
  const styled = page.locator('[data-preview-screen] [data-section-style]');
  await expect(styled).toHaveCount(1);
  await expect
    .poll(() => styled.evaluate((el) => getComputedStyle(el).outlineColor))
    .toBe('rgb(1, 2, 3)');
  await profile.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(profile.locator('[data-style-draft]')).toHaveCount(0);
  await saved(page);
  await expect(styled).toHaveCount(1);

  // The page's own style, on the Design tab.
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await css.fill('body { outline: 2px solid rgb(4, 5, 6) }');
  await expect(custom.locator('[data-style-issues]')).toHaveCount(0);
  await custom.getByRole('button', { name: 'Apply', exact: true }).click();
  await saved(page);
  await seePreview(page);
  await expect(preview).toHaveAttribute('data-site-style', /^k/);
  await expect
    .poll(() => preview.evaluate((el) => getComputedStyle(el).outlineColor))
    .toBe('rgb(4, 5, 6)');
  // Never the editor around it.
  await expect
    .poll(() =>
      page.evaluate(() => getComputedStyle(document.body).outlineStyle)
    )
    .toBe('none');
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // A picture from another site is refused, line by line, as it's typed,
  // and the preview draws none of the style until it's fixed.
  await css.fill(
    'h2 { color: red }\nbody { background: url(https://example.com/a.png) }'
  );
  await expect(custom.locator('[data-style-issues]')).toContainText('Line 2');
  await expect(css).toHaveAttribute('aria-invalid', 'true');
  await expect(preview).not.toHaveAttribute('data-site-style', /.+/);
  await expect(custom.locator('[data-style-count]')).toHaveText(
    'One thing to change in this style.'
  );
  await expectNoA11yViolations(page);

  // Apply keeps it out of the draft and says what's left.
  await custom.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(custom.locator('[data-style-held]')).toContainText(
    'Fix the line above'
  );

  // Cancel puts back the applied style, in the box and the preview.
  await custom.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(css).toHaveValue('body { outline: 2px solid rgb(4, 5, 6) }');
  await expect(custom.locator('[data-style-issues]')).toHaveCount(0);
  await expect(preview).toHaveAttribute('data-site-style', /^k/);

  // The draft kept only what was applied.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(css).toHaveValue('body { outline: 2px solid rgb(4, 5, 6) }');
  await css.fill('');
  await custom.getByRole('button', { name: 'Apply', exact: true }).click();
  await saved(page);
});

test('custom style lists every problem as it is typed, and each one finds its line (#729)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Many problems');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'More' }).click();
  const own = profile.getByLabel('Custom style (advanced)', { exact: true });
  const lines = [
    'h2 { color: red }',
    ...Array.from(
      { length: 5 },
      (_, i) => `.a${i} { background: url(https://example.com/${i}.png) }`
    ),
  ];
  // Typed, not filled, and never left: checked once typing pauses.
  await own.click();
  await own.pressSequentially(lines.join('\n'), { delay: 0 });
  const problems = profile.locator('[data-style-issues] li');
  await expect(problems).toHaveCount(5);
  await expect(profile.locator('[data-style-issues]')).toContainText(
    '5 things to change'
  );
  await expect(profile.locator('[data-style-count]')).toHaveText(
    '5 things to change in this style.'
  );
  await expect(own).toBeFocused();

  // Pressing the last one selects its line in the box.
  await problems
    .last()
    .getByRole('button', { name: /^Line 6/ })
    .click();
  await expect(own).toBeFocused();
  const picked = await own.evaluate((box) => {
    const el = box as HTMLTextAreaElement;
    return el.value.slice(el.selectionStart, el.selectionEnd);
  });
  expect(picked).toBe(lines[5]);

  // Nothing was applied: the draft and the preview have no style.
  await expect(
    page.locator('[data-preview-screen] [data-section-style]')
  ).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('custom style shows its count and keeps out a paste that is too long, saying how far over (#728)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Long style');
  await page.goto(`/sites/${id}/edit`);
  const profile = page.locator('[data-editor-block="creator-header"]');
  await profile.getByRole('tab', { name: 'More' }).click();
  const own = profile.getByLabel('Custom style (advanced)', { exact: true });
  await own.fill('h2 { color: red }');
  // The count shows from the first letter, not only near the end.
  await expect(profile.getByText(/^17 of [\d,]+ characters$/)).toBeVisible();
  const limit = Number(await own.getAttribute('maxlength'));
  // Paste more than the box holds: nothing is cut, nothing lands.
  await own.evaluate((box, length) => {
    const data = new DataTransfer();
    data.setData('text/plain', `/*${'x'.repeat(length)}*/`);
    (box as HTMLTextAreaElement).setSelectionRange(17, 17);
    box.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
    );
  }, limit);
  const said = profile.locator('[data-style-too-long]');
  await expect(said).toContainText(limit.toLocaleString('en-US'));
  await expect(said).toContainText('Nothing was pasted.');
  await expect(own).toHaveValue('h2 { color: red }');
  await expect(own).toHaveAttribute('aria-invalid', 'true');
  // Typing again clears the message.
  await own.press('End');
  await own.pressSequentially(' ');
  await expect(said).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('the Design tab opens even when clicked before the page’s script loads', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Clicked early');
  // Hold the editor's script, so the click lands on the page as the server
  // drew it, before React has taken it over.
  await page.route('**/_next/static/chunks/**', async (route) => {
    await new Promise((done) => setTimeout(done, 2_000));
    await route.continue();
  });
  await page.goto(`/sites/${id}/edit`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Design', level: 2 })
  ).toBeVisible();
});

test('two sections removed one after the other both stay gone', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Removed quickly');
  await page.goto(`/sites/${id}/edit`);
  await seePreview(page);
  const frame = (name: string) =>
    page
      .locator('[data-preview-screen]')
      .getByRole('group', { name, exact: true });
  // Slow saves, so the second removal goes out while the first waits.
  await page.route('**/*', async (route) => {
    if (route.request().headers()['next-action'])
      await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });

  await frame('Social icons').focus();
  await frame('Social icons')
    .getByRole('button', { name: 'Remove', exact: true })
    .click();
  // Off the page at once, before the server answers.
  await expect(frame('Social icons')).toHaveCount(0);
  await frame('Links').focus();
  await frame('Links')
    .getByRole('button', { name: 'Remove', exact: true })
    .click();
  await expect(frame('Links')).toHaveCount(0);
  await saved(page);

  await page.unrouteAll({ behavior: 'wait' });
  await page.reload();
  expect(await blockList(page)).toEqual(['creator-header']);
});

test('a quote with no name asks for who said it, not for quotes (#294)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Kind words');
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
    .fill('Every class left me calmer.');
  await saved(page);

  await seePreview(page);
  await expect(page.locator('[data-preview-screen]')).toContainText(
    'Add who said it to quote 1 to show this section.'
  );
});

test('the layout, the rows, Arrange and the sizes are in one place under Design (#551)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'One place');
  await page.goto(`/sites/${id}/edit?tab=design`);
  // In this order: where the profile sits, the rows, Arrange, the sizes.
  const order = await page
    .locator(
      '[data-design-frame], [data-design-rows], [data-design-arrange], [data-design-sizing]'
    )
    .evaluateAll((parts) =>
      parts.map((part) =>
        ['frame', 'rows', 'arrange', 'sizing'].find((name) =>
          part.hasAttribute(`data-design-${name}`)
        )
      )
    );
  expect(order).toEqual(['frame', 'rows', 'arrange', 'sizing']);

  const arrange = page.locator('[data-design-arrange-toggle]');
  await expect(arrange).toBeEnabled();
  await expect(arrange).toHaveAttribute('aria-pressed', 'false');
  await expectNoA11yViolations(page);
  // It opens the board in the preview, as the preview's own button does.
  await arrange.click();
  await expect(page.getByRole('group', { name: 'Arrange for' })).toBeVisible();
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();
  await expect(arrange).toHaveAttribute('aria-pressed', 'true');
  await expect(arrange).toHaveText('Done arranging');
  await arrange.click();
  await expect(arrange).toHaveAttribute('aria-pressed', 'false');

  // One column has nothing to arrange, and says why.
  await page
    .locator('[data-design-frame]')
    .getByRole('radio', { name: /^One column/ })
    .check();
  await saved(page);
  await expect(arrange).toBeDisabled();
  await expect(page.locator('[data-design-arrange-hint]')).toContainText(
    'Profile beside the rest'
  );
});

test('a creator picks even rows for a page of tiles, and the page keeps them', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Tiles page');
  await page.goto(`/sites/${id}/edit?tab=design`);
  const rows = page.locator('[data-design-rows]');
  await expect(
    rows.getByRole('radio', { name: /^Fit what is in them/ })
  ).toBeChecked();
  await rows.getByRole('radio', { name: /^Even, for a page of tiles/ }).check();
  await saved(page);
  await expectNoA11yViolations(page);

  await seePreview(page);
  const even = page.locator(
    '[data-preview-screen] [data-frame="beside"] [data-rows="even"]'
  );
  await expect(even).toHaveCount(1);
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Kept through a reload and a new look; fitting rows takes it off.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(rows.getByRole('radio', { name: /^Even/ })).toBeChecked();
  await rows.getByRole('radio', { name: /^Fit what is in them/ }).check();
  await saved(page);
  await seePreview(page);
  await expect(even).toHaveCount(0);
});

test.describe('the Design tab as a creator first finds it (#706)', () => {
  // Without the open groups every other test starts with
  // (e2e/design-folds.ts).
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the Design tab is a short list of groups: Look open, the rest one press away, kept as left', async ({
    page,
  }) => {
    await signInAs(page, newCreator());
    const id = await makeSite(page, 'Folded design');
    await page.goto(`/sites/${id}/edit?tab=design`);
    const fold = (name: string) => page.locator(`[data-design-fold="${name}"]`);
    const open = page.locator('[data-design-fold][open]');
    const rows = page.locator('[data-design-rows]');

    // Eight groups, and only Look shows its settings.
    await expect(page.locator('[data-design-fold]')).toHaveCount(8);
    await expect(open).toHaveCount(1);
    await expect(fold('look')).toHaveAttribute('open', '');
    await expect(page.locator('[data-design-looks]')).toBeVisible();
    await expect(page.locator('[data-design-schemes]')).toBeVisible();
    // Folded, a group says its name and what's in it.
    await expect(fold('colours').locator('summary')).toContainText('Colours');
    await expect(fold('colours').locator('summary')).toContainText(
      'Your buttons, links, page and headings'
    );
    await expect(page.locator('[data-page-backgrounds]')).toBeHidden();
    await expect(page.locator('[data-design-sizing]')).toBeHidden();
    await expect(rows).toBeHidden();
    await expectNoA11yViolations(page);

    // One press opens a group, by pointer or by keyboard, and its settings
    // work as before.
    await fold('layout').locator('summary').click();
    await expect(rows).toBeVisible();
    // Where things sit and their sizes are one group (#551).
    await expect(
      page
        .locator('[data-design-sizing]')
        .getByRole('radiogroup', { name: 'Content width' })
    ).toBeVisible();
    await fold('movement').locator('summary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-design-entrance]')).toBeVisible();
    await rows
      .getByRole('radio', { name: /^Even, for a page of tiles/ })
      .check();
    await saved(page);
    // And one press folds a group away.
    await fold('look').locator('summary').click();
    await expect(page.locator('[data-design-looks]')).toBeHidden();
    await expect(open).toHaveCount(2);
    await expectNoA11yViolations(page);

    // Kept on this device: back from Sections, and after a reload.
    const tabs = page.locator('[data-editor-tabs]');
    await tabs.getByRole('button', { name: 'Sections', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Sections', level: 2 })
    ).toBeVisible();
    await tabs.getByRole('button', { name: 'Design', exact: true }).click();
    await expect(rows).toBeVisible();
    await expect(page.locator('[data-design-looks]')).toBeHidden();
    await page.reload();
    await expect(fold('layout')).toHaveAttribute('open', '');
    await expect(fold('movement')).toHaveAttribute('open', '');
    await expect(open).toHaveCount(2);
    await expect(rows.getByRole('radio', { name: /^Even/ })).toBeChecked();
  });
});

test('a creator picks how sections appear and what links do under the pointer (C12)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Moving page');
  await page.goto(`/sites/${id}/edit?tab=design`);
  const motion = page.locator('[data-design-motion]');
  const entrance = motion.locator('[data-design-entrance]');
  const hover = motion.locator('[data-design-hover]');
  await expect(
    entrance.getByRole('radio', { name: /^Already there/ })
  ).toBeChecked();
  await entrance.getByRole('radio', { name: /^One after another/ }).check();
  await hover.getByRole('radio', { name: /^Glow/ }).check();
  // When sections appear (ui#317, #766): as the page opens until picked.
  const when = motion.locator('[data-design-motion-choice="entranceWhen"]');
  await expect(
    when.getByRole('radio', { name: /^As the page opens/ })
  ).toBeChecked();
  await when.getByRole('radio', { name: /^As each scrolls into view/ }).check();
  // What a tap does (ui#318, #767): as under the pointer until picked, and
  // the preview presses down at once when Press down is picked.
  const tap = motion.locator('[data-design-motion-choice="tap"]');
  await expect(
    tap.getByRole('radio', { name: /^As under the pointer/ })
  ).toBeChecked();
  await tap.getByRole('radio', { name: /^Press down/ }).check();
  await expect(page.locator('[data-preview-screen]')).toHaveAttribute(
    'data-hover-preview',
    'press'
  );
  await saved(page);
  await expectNoA11yViolations(page);

  await seePreview(page);
  const preview = page.locator('[data-preview-screen] [data-site]').first();
  await expect(preview).toHaveAttribute('data-entrance', 'stagger');
  await expect(preview).toHaveAttribute('data-hover', 'glow');
  await expect(preview).toHaveAttribute('data-entrance-when', 'scroll');
  await expect(preview).toHaveAttribute('data-tap', 'press');
  const edit = page.locator('[data-back-to-editing]');
  if (await edit.isVisible()) await edit.click();

  // Kept through a reload; Already there takes the entrance off.
  await page.reload();
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await expect(
    entrance.getByRole('radio', { name: /^One after another/ })
  ).toBeChecked();
  await expect(hover.getByRole('radio', { name: /^Glow/ })).toBeChecked();
  await expect(
    when.getByRole('radio', { name: /^As each scrolls into view/ })
  ).toBeChecked();
  await expect(tap.getByRole('radio', { name: /^Press down/ })).toBeChecked();
  await entrance.getByRole('radio', { name: /^Already there/ }).check();
  await when.getByRole('radio', { name: /^As the page opens/ }).check();
  await tap.getByRole('radio', { name: /^As under the pointer/ }).check();
  await saved(page);
  await seePreview(page);
  await expect(preview).not.toHaveAttribute('data-entrance', /.*/);
  await expect(preview).not.toHaveAttribute('data-entrance-when', /.*/);
  await expect(preview).not.toHaveAttribute('data-tap', /.*/);
});

test('a section picks its own hovers and tap, and the preview shows each at once (#767)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the preview shows beside the settings on wide screens');
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Pressing page');
  await page.goto(`/sites/${id}/edit`);
  const texts = page.locator('[data-editor-block="text-block"]');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(texts).toHaveCount(1);
  const text = texts.first();
  await text.getByRole('textbox', { name: /^Text/ }).fill('Press me');
  await saved(page);
  const frame = page
    .locator('[data-preview-screen] [data-edit-block]')
    .filter({ hasText: 'Press me' })
    .first();
  // Left unset, the section follows the page's hover and tap.
  await expect(frame.locator('[data-row-hover], [data-tap]')).toHaveCount(0);

  await text.getByRole('tab', { name: 'Style' }).click();
  await text
    .getByLabel('Its rows under the pointer')
    .selectOption({ label: 'Glow' });
  await expect(frame).toHaveAttribute('data-hover-preview', 'hover');
  await text
    .getByRole('radiogroup', { name: 'On tap and click' })
    .getByRole('radio', { name: 'Press down' })
    .click();
  await expect(frame).toHaveAttribute('data-hover-preview', 'press');
  await saved(page);
  await expectNoA11yViolations(page);
  // The preview shows it a moment, then the section is as it was drawn.
  await expect(frame).not.toHaveAttribute('data-hover-preview', /.*/);
  await expect(frame.locator('[data-row-hover="glow"]')).toHaveCount(1);
  await expect(frame.locator('[data-tap="press"]')).toHaveCount(1);

  // Kept through a reload.
  await page.reload();
  const opener = texts.first().locator('button[aria-expanded]').first();
  if ((await opener.getAttribute('aria-expanded')) !== 'true')
    await opener.click();
  await texts.first().getByRole('tab', { name: 'Style' }).click();
  // The choices are kept by place, so read the picked choice's name.
  await expect(
    texts
      .first()
      .getByLabel('Its rows under the pointer')
      .locator('option:checked')
  ).toHaveText('Glow');
  await expect(
    texts
      .first()
      .getByRole('radiogroup', { name: 'On tap and click' })
      .getByRole('radio', { name: 'Press down' })
  ).toBeChecked();
});

test('Catch the eye stays on one section, and the editor says when it moves (#785)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the preview shows beside the settings on wide screens');
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Shining page');
  await page.goto(`/sites/${id}/edit`);
  const texts = page.locator('[data-editor-block="text-block"]');
  for (const words of ['First card', 'Second card']) {
    const count = await texts.count();
    await page
      .getByRole('button', { name: 'Add a section', exact: true })
      .click();
    await page
      .getByRole('dialog', { name: 'Add a section', exact: true })
      .getByRole('button', {
        name: 'Text Paragraphs and lists, with bold and links',
      })
      .click();
    await expect(texts).toHaveCount(count + 1);
    await texts.nth(count).getByRole('textbox', { name: /^Text/ }).fill(words);
    await saved(page);
  }
  const frameOf = (words: string) =>
    page
      .locator('[data-preview-screen] [data-edit-block]')
      .filter({ hasText: words })
      .first();
  // Left unset, nothing on the page plays.
  await expect(
    page.locator('[data-preview-screen] [data-attention]')
  ).toHaveCount(0);

  const pick = async (index: number, effect: string) => {
    const text = texts.nth(index);
    const opener = text.locator('button[aria-expanded]').first();
    if ((await opener.getAttribute('aria-expanded')) !== 'true')
      await opener.click();
    await text.getByRole('tab', { name: 'Style' }).click();
    await text.locator('summary').filter({ hasText: 'Catch the eye' }).click();
    await text
      .getByRole('group', { name: 'Catch the eye' })
      .getByRole('radio', { name: effect, exact: true })
      .click();
    return text;
  };
  await pick(0, 'Shine across');
  await saved(page);
  await expect(
    frameOf('First card').locator('[data-attention="shine"]')
  ).toHaveCount(1);

  // A second section taking it takes it off the first, and says so.
  const second = await pick(1, 'Wiggle');
  await expect(second.getByText(/one section per page/)).toBeVisible();
  await saved(page);
  await expectNoA11yViolations(page);
  await expect(
    frameOf('Second card').locator('[data-attention="wiggle"]')
  ).toHaveCount(1);
  await expect(frameOf('First card').locator('[data-attention]')).toHaveCount(
    0
  );

  // Kept through a reload: still only on the second section.
  await page.reload();
  await expect(
    page.locator('[data-preview-screen] [data-attention]')
  ).toHaveCount(1);
  await expect(
    frameOf('Second card').locator('[data-attention="wiggle"]')
  ).toHaveCount(1);
});

test('a creator saves a look as a style preset and reuses it (#730)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Presets');
  await page.goto(`/sites/${id}/edit`);

  const texts = page.locator('[data-editor-block="text-block"]');
  const addText = async (words: string) => {
    const count = await texts.count();
    await page
      .getByRole('button', { name: 'Add a section', exact: true })
      .click();
    await page
      .getByRole('dialog', { name: 'Add a section', exact: true })
      .getByRole('button', {
        name: 'Text Paragraphs and lists, with bold and links',
      })
      .click();
    await expect(texts).toHaveCount(count + 1);
    await texts.nth(count).getByRole('textbox', { name: /^Text/ }).fill(words);
    await saved(page);
  };
  await addText('First card');
  const first = texts.nth(0);
  await first.getByRole('tab', { name: 'Style' }).click();
  const bar = first.locator('[data-style-preset]');
  await expect(bar.getByLabel('Saved look')).toHaveValue('');
  await first.getByRole('radio', { name: 'Accent', exact: true }).click();
  await saved(page);
  await bar
    .getByRole('button', { name: 'Save this look to use again' })
    .click();
  await bar.getByLabel('Name this look').fill('Orange card');
  await bar.getByRole('button', { name: 'Save this look' }).click();
  await expect(bar.getByRole('status')).toHaveText('Saved as “Orange card”.');
  await expectNoA11yViolations(page);

  // A second text section picks it: its words stay, its look follows.
  await addText('Second card');
  const second = texts.nth(1);
  await second.getByRole('tab', { name: 'Style' }).click();
  await second
    .locator('[data-style-preset]')
    .getByLabel('Saved look')
    .selectOption({ label: 'Orange card' });
  await saved(page);
  const previews = page.locator(
    '[data-preview-screen] [data-block="text-block"]'
  );
  await expect(previews.nth(1)).toHaveAttribute('data-tone', 'accent');
  await expect(previews.nth(1)).toContainText('Second card');
  await expect(previews.nth(0)).toContainText('First card');

  // Its own change is marked, and goes back to the preset's.
  await second.getByRole('radio', { name: 'Quiet card', exact: true }).click();
  const own = second.locator('[data-preset-overrides]');
  await expect(own).toContainText('Colours');
  await own.getByRole('button', { name: /Use the saved look’s/ }).click();
  await expect(own).toBeHidden();
  await saved(page);

  // Changing the preset from the first section reaches the second.
  await page.getByRole('button', { name: 'Text', exact: true }).first().click();
  await first.getByRole('tab', { name: 'Style' }).click();
  await first.getByRole('radio', { name: 'Quiet card', exact: true }).click();
  await first
    .locator('[data-preset-overrides]')
    .getByRole('button', { name: 'Update the saved look' })
    .click();
  await expect(first.locator('[data-style-preset] [role="status"]')).toHaveText(
    'Updated “Orange card” and 1 section.'
  );
  await expect(previews.nth(1)).toHaveAttribute('data-tone', 'muted');

  // After a reload the link is still there; deleting keeps the look.
  await page.reload();
  await page.getByRole('button', { name: 'Text', exact: true }).nth(1).click();
  await second.getByRole('tab', { name: 'Style' }).click();
  const after = second.locator('[data-style-preset]');
  await expect(after.getByLabel('Saved look')).toHaveValue(/.+/);
  await after.getByRole('button', { name: 'Delete' }).click();
  await after.getByRole('button', { name: 'Delete saved look' }).click();
  await expect(after.getByRole('status')).toHaveText(
    'Deleted. Sections kept their look.'
  );
  await expect(previews.nth(1)).toHaveAttribute('data-tone', 'muted');
});

test('a section’s own space says why it isn’t used on a page with the profile beside the rest, and not on one column (#755)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Space');
  await page.goto(`/sites/${id}/edit`);

  const texts = page.locator('[data-editor-block="text-block"]');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(texts).toHaveCount(1);
  const text = texts.first();
  await text.getByRole('tab', { name: 'Style' }).click();
  const note = text.locator('[data-setting="space"] [data-setting-note]');
  await expect(note).toHaveAttribute('data-setting-note', 'note');
  await expect(note).toContainText('Pick One column under Design');
  await expectNoA11yViolations(page);

  // On one column the space applies, so the note goes.
  await page.getByRole('button', { name: 'Design', exact: true }).click();
  await page.getByRole('radio', { name: /One column/ }).check();
  await saved(page);
  await page.getByRole('button', { name: 'Sections', exact: true }).click();
  await text.getByRole('tab', { name: 'Style' }).click();
  await expect(text.locator('[data-setting="space"]')).toBeVisible();
  await expect(
    text.locator('[data-setting="space"] [data-setting-note]')
  ).toHaveCount(0);
});

test('a section’s button style says when its words won’t read on its fill, and saves anyway (#753)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Buttons');
  await page.goto(`/sites/${id}/edit`);

  const texts = page.locator('[data-editor-block="text-block"]');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(texts).toHaveCount(1);
  const text = texts.first();
  await text.getByRole('tab', { name: 'Style' }).click();
  const group = text.locator('[data-setting="buttonStyle"]');
  await group.locator('summary').first().click();
  const note = group.locator(':scope > [data-setting-note]');
  await expect(note).toHaveCount(0);
  await group.getByLabel('Fill', { exact: true }).fill('#ffffff');
  await group.getByLabel('Words', { exact: true }).fill('#eeeeee');
  await expect(note).toHaveAttribute('data-setting-note', 'warning');
  await expect(note).toContainText('4.5:1');
  await saved(page);
  await expectNoA11yViolations(page);

  // Words that read take the warning away.
  await group.getByLabel('Words', { exact: true }).fill('#111111');
  await expect(note).toHaveCount(0);
});

test('a wide editor shows the page on phone, tablet and computer side by side, all kept up to date (#733)', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'side by side is for wide screens');
  await page.setViewportSize({ width: 1440, height: 900 });
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Three screens');
  await page.goto(`/sites/${id}/edit`);
  const screens = page.getByRole('group', { name: 'Screen' });
  const toggle = screens.getByRole('button', {
    name: 'Every screen side by side',
  });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(
    screens.getByRole('button', { name: 'Phone', exact: true })
  ).toHaveAttribute('aria-pressed', 'false');

  const preview = page.locator('[data-preview-screen="all"]');
  const each = ['phone', 'tablet', 'desktop'].map((key) =>
    preview.locator(`[data-side-screen="${key}"]`)
  );
  await expect(each[0].locator('figcaption')).toHaveText('Phone · 390 px');
  await expect(each[1].locator('figcaption')).toHaveText('Tablet · 820 px');
  await expect(each[2].locator('figcaption')).toHaveText('Computer · 1200 px');
  for (const one of each)
    await expect(one.locator('[data-block="creator-header"]')).toContainText(
      'Three screens'
    );
  // Scaled by the same amount, so each keeps its true proportion.
  const phone = await each[0].boundingBox();
  const computer = await each[2].boundingBox();
  expect(phone && computer && phone.width / computer.width).toBeCloseTo(
    390 / 1200,
    2
  );
  await expectNoA11yViolations(page);

  // A change shows on all three at once.
  await page.getByRole('button', { name: 'Links', exact: true }).click();
  await page.getByRole('button', { name: 'Add link', exact: true }).click();
  await page.getByLabel(/^Title/).fill('Order a cake');
  // A link draws once it has an address too.
  await page.getByLabel(/^Address/).fill('https://example.com/cakes');
  for (const one of each) await expect(one).toContainText('Order a cake');

  // Picking one screen goes back to it alone.
  await screens.getByRole('button', { name: 'Tablet', exact: true }).click();
  await expect(page.locator('[data-preview-screen="tablet"]')).toBeVisible();
  await expect(page.locator('[data-side-by-side]')).toHaveCount(0);

  // Too narrow an editor doesn't offer it.
  await page.setViewportSize({ width: 1100, height: 900 });
  await expect(toggle).toHaveCount(0);
});

test('on a phone, Done closes an open section and goes back to its row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Phone done');
  await page.goto(`/sites/${id}/edit`);
  const settings = page.locator('[data-editor-settings]').first();
  if (!(await settings.isVisible()))
    await page.locator('[data-editor-block] h3 button').first().click();
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('[data-editor-settings]')).toHaveCount(0);
  await expect(
    page.locator('[data-editor-block] h3 button').first()
  ).toBeFocused();
});
