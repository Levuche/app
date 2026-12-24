import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Pasting a link in the page editor adds the block it fits (#12), against
// the stand-in Buildbase server and a local D1 database: skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
/** The menu's Link choice, by its name and hint (not "Link card"). */
const LINK = /^Link A button/;

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

/** A new site, with its editor open. */
async function openEditor(page: Page, name: string) {
  // A pasted player's title and cover are read from its service (#255):
  // here that read fails, so nothing reaches the web and each player
  // starts as pasted. A test that wants a read answers it itself.
  await page.route('**/api/sites/*/link-card', (route) =>
    route.request().postDataJSON()?.kind === 'player'
      ? route.fulfill({
          json: { error: 'That link’s page couldn’t be read.' },
        })
      : route.fallback()
  );
  await signInAs(page, newCreator());
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  await page.goto(`${page.url()}/edit`);
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
}

/**
 * Pastes `text` where the keyboard is, as the browser does for Ctrl+V: a
 * paste event carrying the text. (Headless browsers don't paste from the
 * system clipboard on a key press.)
 */
async function paste(page: Page, text: string) {
  await page.evaluate((words) => {
    const data = new DataTransfer();
    data.setData('text/plain', words);
    (document.activeElement ?? document.body).dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      })
    );
  }, text);
}

/** Leaves the keyboard on the page itself, outside any field. */
const focusNothing = (page: Page) =>
  page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

const blockList = (page: Page) =>
  page
    .locator('[data-editor-block]')
    .evaluateAll((items) =>
      items.map((item) => item.getAttribute('data-editor-block'))
    );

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

const notice = (page: Page) => page.locator('[data-pasted-notice]');

test('a pasted video link adds a video under the selected block, and Undo takes it away', async ({
  page,
}) => {
  await openEditor(page, 'Pasted video');
  const link = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

  // The profile is selected when the editor opens, so it goes under it.
  await focusNothing(page);
  await paste(page, link);
  await expect(notice(page)).toContainText('Added Video.');
  await saved(page);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'youtube-video',
    'social-icons',
    'link-list',
  ]);
  // Filled in with the link; it asks for what the video is before it shows.
  await expect(
    page.getByRole('button', { name: 'Video', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('[data-setting="video"] input')).toHaveValue(link);
  await expect(page.locator('[data-preview-screen]')).toContainText(
    'Add what it is to show this section.'
  );
  await expectNoA11yViolations(page);

  // "Add what it is" takes the keyboard to that field.
  await notice(page).getByRole('button', { name: 'Add what it is' }).click();
  await expect(page.locator('[data-setting="title"] input')).toBeFocused();
  await page.keyboard.type('A song I love');
  await seePreview(page);
  await expect(
    page.locator('[data-preview-screen] [data-block="youtube-video"]')
  ).toBeVisible();
  await saved(page);

  // One press of Undo takes the block off, and it stays off.
  await notice(page).getByRole('button', { name: 'Undo adding Video' }).click();
  await expect(notice(page)).toContainText('Removed Video.');
  await saved(page);
  await page.reload();
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'link-list',
  ]);
});

test('a video link typed without https:// keeps its start time (#12)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted start');
  await focusNothing(page);
  await paste(page, 'youtu.be/dQw4w9WgXcQ?t=1m35s');
  await expect(notice(page)).toContainText('Added Video.');
  await saved(page);
  await expect(page.locator('[data-setting="video"] input')).toHaveValue(
    'https://youtu.be/dQw4w9WgXcQ?t=1m35s'
  );
  await expect(page.locator('[data-setting="start"] input')).toHaveValue('95');
});

test('a site’s own page is offered as a link, not a profile (#12)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted home');
  await focusNothing(page);
  await paste(page, 'https://x.com/home');
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await expect(menu.getByRole('menuitem', { name: LINK })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'X card' })).toHaveCount(0);
  await page.keyboard.press('Escape');
});

test('a chat link offers a Message button first, filled in (#12)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted chat');
  await focusNothing(page);
  await paste(page, 'https://wa.me/919876543210');
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  const message = menu.getByRole('menuitem', { name: /^Message on WhatsApp/ });
  await expect(message).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(notice(page)).toContainText('Added Message button.');
  await saved(page);
  await expect(page.locator('[data-setting="to"] input')).toHaveValue(
    '+919876543210'
  );
});

test('a Google Maps place offers a Map first, with its name (#12)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted place');
  await focusNothing(page);
  await paste(
    page,
    'https://www.google.com/maps/place/Chai+Corner/@12.9716,77.5946,15z'
  );
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await expect(menu.getByRole('menuitem', { name: /^Map\b/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(notice(page)).toContainText('Added Map.');
  await saved(page);
  await expect(page.locator('[data-setting="place"] input')).toHaveValue(
    'Chai Corner'
  );
});

test('a profile’s short Share link is opened for the profile (#12)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted short profile');
  // The server would follow the link; here it answers as the service would.
  await page.route('**/api/sites/*/share-link', (route) =>
    route.fulfill({ json: { ok: 'https://www.facebook.com/riya.bakes' } })
  );
  await focusNothing(page);
  await paste(page, 'https://www.facebook.com/share/1AbCdEfGh/');
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await expect(
    menu.getByRole('menuitem', { name: /^Facebook card/ })
  ).toBeFocused();
  await page.keyboard.press('Escape');
});

test('a pasted player fills in its title from its service (#255)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted player');
  const asked: unknown[] = [];
  await page.route('**/api/sites/*/link-card', (route) => {
    const body = route.request().postDataJSON();
    asked.push(body);
    return route.fulfill({ json: { ok: { title: 'Songs for baking' } } });
  });
  const link = 'https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo';
  await focusNothing(page);
  await paste(page, link);
  await expect(notice(page)).toContainText(
    'Added Spotify, filled in from the page.'
  );
  await saved(page);
  expect(asked).toEqual([{ link, kind: 'player' }]);
  await expect(page.locator('[data-setting="title"] input')).toHaveValue(
    'Songs for baking'
  );
  // Its title was the one thing it needed, so the note asks for nothing.
  await expect(notice(page).getByRole('button', { name: /^Add / })).toHaveCount(
    0
  );
});

test('Ctrl+Z right after a paste takes the block back', async ({ page }) => {
  await openEditor(page, 'Pasted song');
  await focusNothing(page);
  await paste(page, 'https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo');
  await expect(notice(page)).toContainText('Added Spotify.');
  await saved(page);
  expect(await blockList(page)).toContain('spotify-embed');

  await focusNothing(page);
  await page.keyboard.press('Control+z');
  await expect(notice(page)).toContainText('Removed Spotify.');
  await saved(page);
  expect(await blockList(page)).not.toContain('spotify-embed');
});

test('a page that fits more than one block offers a menu', async ({ page }) => {
  await openEditor(page, 'Pasted shop');
  const link = 'https://www.example.com/cakes';

  await focusNothing(page);
  await paste(page, link);
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await expect(menu).toBeVisible();
  // Link, Link card, Map, QR code: not a booking page, as it isn't one (#249).
  await expect(menu.getByRole('menuitem')).toHaveCount(4);
  // The first choice has the keyboard; the arrow keys move between them.
  await expect(menu.getByRole('menuitem', { name: LINK })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(
    menu.getByRole('menuitem', { name: /^Link card\b/ })
  ).toBeFocused();
  await page.keyboard.press('End');
  await expect(
    menu.getByRole('menuitem', { name: /^QR code\b/ })
  ).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: LINK })).toBeFocused();
  await expectNoA11yViolations(page);

  // Escape closes it and adds nothing.
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'link-list',
  ]);

  // Picked with Enter: a list holding the link, named for its site.
  await focusNothing(page);
  await paste(page, link);
  await expect(menu.getByRole('menuitem', { name: LINK })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(notice(page)).toContainText('Added Links.');
  await saved(page);
  await seePreview(page);
  await expect(
    page
      .locator('[data-preview-screen]')
      .getByRole('link', { name: /example\.com/ })
  ).toBeVisible();
  expect(await blockList(page)).toEqual([
    'creator-header',
    'link-list',
    'social-icons',
    'link-list',
  ]);
});

test('a booking service’s page offers a booking page first (#249)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted booking');
  await focusNothing(page);
  await paste(page, 'https://calendly.com/riya/30min');
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await expect(menu.getByRole('menuitem')).toHaveCount(5);
  await expect(
    menu.getByRole('menuitem', { name: /^Booking page\b/ })
  ).toBeFocused();
  await page.keyboard.press('Escape');
});

test('a link its section can’t use says why under its box (#249)', async ({
  page,
}) => {
  await openEditor(page, 'Wrong link');
  await focusNothing(page);
  await paste(page, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await expect(notice(page)).toContainText('Added Video.');
  await saved(page);

  const field = page.locator('[data-setting="video"]');
  const box = field.locator('input');
  await box.fill('https://www.youtube.com/@riyabakes');
  await box.press('Tab');
  await expect(
    field.getByText(/That’s a YouTube channel, not a video\./)
  ).toBeVisible();
  await expect(box).toHaveAttribute('aria-invalid', 'true');
  await expectNoA11yViolations(page);

  // A video's link takes the message away.
  await box.fill('https://youtu.be/dQw4w9WgXcQ');
  await box.press('Tab');
  await expect(field.getByText(/YouTube channel/)).toHaveCount(0);
  await expect(box).not.toHaveAttribute('aria-invalid', 'true');
});

test('a social profile can become a card', async ({ page }) => {
  await openEditor(page, 'Pasted profile');
  await focusNothing(page);
  await paste(page, 'https://www.instagram.com/riya.bakes/');
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await menu.getByRole('menuitem', { name: 'Instagram card' }).click();
  await expect(notice(page)).toContainText('Added Social card.');
  await saved(page);
  await seePreview(page);
  await expect(
    page.locator('[data-preview-screen] [data-block="social-card"]')
  ).toBeVisible();
});

test('a paste into a text field stays the creator’s own text', async ({
  page,
}) => {
  await openEditor(page, 'Typing a link');
  await page.getByLabel(/^Name \(needed\)$/).focus();
  await paste(page, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(notice(page)).toHaveText('');
  expect(await blockList(page)).toEqual([
    'creator-header',
    'social-icons',
    'link-list',
  ]);
});

test('a slow link card read doesn’t hold up other changes (#5)', async ({
  page,
}) => {
  await openEditor(page, 'Slow card');
  // Hold the card's page read until the end, as a slow site would.
  let release: () => void = () => {};
  const held = new Promise<void>((done) => (release = done));
  let reading = false;
  await page.route('**/api/sites/*/link-card', async (route) => {
    reading = true;
    await held;
    await route.continue();
  });

  await focusNothing(page);
  await paste(page, 'https://bakery.example/cakes');
  await page
    .getByRole('menu', { name: 'Add this link as' })
    .getByRole('menuitem', { name: /^Link card\b/ })
    .click();
  await expect.poll(() => reading).toBe(true);

  // While the card's page is still being read, another section goes in and
  // saves at once.
  await focusNothing(page);
  await paste(page, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  await expect(notice(page)).toContainText('Added Video.');
  await saved(page);
  const sections = await blockList(page);
  expect(sections).toContain('link-card');
  expect(sections).toContain('youtube-video');

  release();
  await saved(page);
});

test('a link typed into "Paste a link" adds its block too', async ({
  page,
}) => {
  await openEditor(page, 'Typed link');
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const field = page.getByLabel('Paste a link');

  await field.fill('not a link');
  await page.getByRole('button', { name: 'Add from link' }).click();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  // (Next's route announcer is an alert too, so this one is found by id.)
  const help = page.locator('#paste-link-help');
  await expect(help).toHaveAttribute('role', 'alert');
  await expect(help).toContainText('isn’t a full link');

  await field.fill('https://vimeo.com/76979871');
  await page.getByRole('button', { name: 'Add from link' }).click();
  await expect(notice(page)).toContainText('Added Player.');
  await expect(
    page.getByRole('dialog', { name: 'Add a section', exact: true })
  ).toBeHidden();
  await expect(field).toHaveValue('');
  await saved(page);
  expect(await blockList(page)).toContain('link-embed');
});

test('a link card starts with the site’s name and fills in from the page (#5)', async ({
  page,
}) => {
  await openEditor(page, 'Pasted card');
  // A name that never reaches the web (.example), so the page can't be read
  // and the card keeps what it started with.
  const link = 'https://bakery.example/cakes';

  await focusNothing(page);
  await paste(page, link);
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await menu.getByRole('menuitem', { name: /^Link card\b/ }).click();
  await expect(notice(page)).toContainText(
    'Added Link card. The page couldn’t be read, so check its title.'
  );
  await saved(page);
  expect(await blockList(page)).toContain('link-card');
  await seePreview(page);
  await expect(
    page
      .locator('[data-preview-screen]')
      .getByRole('link', { name: /bakery\.example/ })
  ).toBeVisible();
});

test('a link card reads its page again when asked (#5)', async ({ page }) => {
  await openEditor(page, 'Fresh card');
  // The page can't be read at first, then has a title and a line.
  let answer: object = { error: 'That link’s page couldn’t be read.' };
  await page.route('**/api/sites/*/link-card', (route) =>
    route.fulfill({ json: answer })
  );

  await focusNothing(page);
  await paste(page, 'https://bakery.example/cakes');
  await page
    .getByRole('menu', { name: 'Add this link as' })
    .getByRole('menuitem', { name: /^Link card\b/ })
    .click();
  await saved(page);

  const again = page.locator('[data-read-again]');
  const button = again.getByRole('button', { name: 'Read the page again' });
  await button.click();
  await expect(again.getByRole('status')).toHaveText(
    'That link’s page couldn’t be read. The card stays as it was.'
  );

  answer = { ok: { title: 'Riya’s cakes', detail: 'Fresh every morning.' } };
  await button.click();
  await expect(again.getByRole('status')).toHaveText(
    'Updated from the page as it is now.'
  );
  await expect(page.getByLabel(/^Title/)).toHaveValue('Riya’s cakes');
  await saved(page);

  await button.click();
  await expect(again.getByRole('status')).toHaveText(
    'Already up to date with the page.'
  );
});

test('a pasted share link loses the parts the app added to say who shared it (#290)', async ({
  page,
}) => {
  await openEditor(page, 'Shared link');
  await focusNothing(page);
  await paste(
    page,
    'https://www.example.com/cakes?fbclid=IwAR0x&discount=SAVE10'
  );
  const menu = page.getByRole('menu', { name: 'Add this link as' });
  await menu.getByRole('menuitem', { name: LINK }).click();
  await expect(notice(page)).toContainText('Added Links.');
  await saved(page);
  await seePreview(page);
  await expect(
    page
      .locator('[data-preview-screen]')
      .getByRole('link', { name: /example\.com/ })
  ).toHaveAttribute('href', 'https://www.example.com/cakes?discount=SAVE10');
});
