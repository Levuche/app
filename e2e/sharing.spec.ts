import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Sharing and search in Settings (#7), against the stand-in Buildbase
// server and a local D1 database: skipped on a deployed preview. What the
// live site does with these settings is tested in sites/src/serve.test.ts.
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

async function makeSite(page: Page, name: string, handle = newHandle()) {
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

// In Settings: the look of the link in its own row, tags and search under More.
const sharing = (page: Page) => page.locator('[data-setting-row="sharing"]');
const more = (page: Page) => page.locator('[data-setting-row="more"]');
const TAG = 'Tell the sites you link to that people came from your page';

/** Whether the preview's photo is what shows at its left edge and middle. */
async function photoShows(preview: Locator) {
  return preview.evaluate((frame) => {
    const photo = frame.querySelector('[data-share-photo]');
    if (!photo) return false;
    const box = photo.getBoundingClientRect();
    // The frame is inert, which hides it from hit testing, so lift that
    // for the check.
    frame.removeAttribute('inert');
    const at = (x: number) =>
      document.elementFromPoint(x, box.top + box.height / 2);
    const shown = [box.left + box.width * 0.2, box.left + box.width / 2].every(
      (x) => photo.contains(at(x))
    );
    frame.setAttribute('inert', '');
    return shown;
  });
}

test('a creator sets the title, description and link tags, and hides the page from search', async ({
  page,
}, testInfo) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Share me');
  await page.goto(`/sites/${id}/settings`);
  const card = sharing(page);
  // Closed until opened; it says what it's set to now.
  await expect(card.getByLabel('Title')).toBeHidden();
  await expect(card.locator('summary')).toContainText('Share me');
  await card.locator('summary').click();

  // The picture is drawn from the profile, and the title falls back to it.
  await expect(card.locator('[data-share-preview]')).toContainText('Share me');
  // It says when visitors see a change (#697).
  await expect(card.locator('[data-when-live="publish"]')).toHaveText(
    'Changes show on your page once you publish.'
  );
  // The photo (here the initials) shows whole, not under the side strip.
  expect(await photoShows(card.locator('[data-share-preview]'))).toBe(true);
  await expect(card.getByLabel('Title')).toHaveAttribute(
    'placeholder',
    'Share me'
  );
  await expectNoA11yViolations(page);

  await card.getByLabel('Title').fill('Share me: packs and guides');
  await card.getByLabel('Description').fill('Prompt packs for makers.');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );

  // Each setting opens as its own page now, so go to the tags one.
  const tags = more(page).locator('[data-more="tags"]');
  await page.goto(`/sites/${id}/settings?open=tags`);
  // On for a new page (#459); the creator turns it off.
  await expect(tags.getByLabel(TAG)).toBeChecked();
  await tags.getByLabel(TAG).uncheck();
  await tags.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(tags.locator('[data-tag-links-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );

  // The browser bar colour (C17): a code, or the page colour in a tap.
  await page.goto(`/sites/${id}/settings?open=sharing`);
  const bar = card.getByLabel('Browser bar colour');
  await bar.fill('orange');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.locator('[data-sharing-status]')).toHaveText(
    'Write the bar colour as a code like #f6f0e6, or leave it empty.'
  );
  await card.getByRole('button', { name: 'Use my page colour' }).click();
  await expect(bar).toHaveValue(/^#[0-9a-f]{6}$/);
  await bar.fill('#F6F0E6');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );

  await page.goto(`/sites/${id}/settings?open=sharing`);
  await expect(card.getByLabel('Title')).toHaveValue(
    'Share me: packs and guides'
  );
  await expect(card.getByLabel('Browser bar colour')).toHaveValue('#f6f0e6');
  // The creator's own picture and icon can be uploaded here.
  await expect(
    card
      .locator('[data-share-own-picture]')
      .getByText('Your own sharing picture', { exact: true })
  ).toBeVisible();
  await expect(
    card.locator('[data-site-icon]').getByText('Site icon', { exact: true })
  ).toBeVisible();
  await expect(card.getByLabel('Description')).toHaveValue(
    'Prompt packs for makers.'
  );
  await expect(card.locator('summary')).toContainText(
    'Share me: packs and guides'
  );

  // Hiding from search applies at once, and can be undone.
  await page.goto(`/sites/${id}/settings?open=search`);
  await expect(tags.getByLabel(TAG)).not.toBeChecked();
  const search = more(page).locator('[data-more="search"]');
  await expect(search.locator('[data-search-state]')).toContainText(
    'Search engines like Google can list your page.'
  );
  await expect(search.locator('[data-when-live="now"]')).toHaveText(
    'Changes show on your live page straight away, with no publish.'
  );
  await search.getByRole('button', { name: 'Hide from search' }).click();
  await expect(search.locator('[data-search-status]')).toHaveText(
    'Your page now asks search engines not to list it.'
  );
  await expect(search.locator('[data-search-state]')).toContainText('Hidden');
  await search.getByRole('button', { name: 'Show in search' }).click();
  await expect(search.locator('[data-search-status]')).toHaveText(
    'Search engines can list your page again.'
  );
  await expect(
    search.getByRole('button', { name: 'Hide from search' })
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // Google Search Console's code: the whole tag goes in, only its code is
  // kept, and it can be taken off again.
  const google = more(page).locator('[data-more="search-console"]');
  await expect(google.getByText('Publish your page first')).toBeVisible();
  const box = google.getByLabel('Google’s HTML tag');
  await box.fill('google0123456789abcdef.html');
  await google.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(google.locator('[data-search-console-status]')).toContainText(
    'That isn’t Google’s HTML tag.'
  );
  await expectNoA11yViolations(page);
  await testInfo.attach('search-console-steps', {
    body: await google.screenshot(),
    contentType: 'image/png',
  });
  await box.fill(
    '<meta name="google-site-verification" content="made-up_code-0123456789" />'
  );
  await google.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(google.locator('[data-search-console-status]')).toHaveText(
    'Saved. Go back to Search Console and choose Verify.'
  );
  await expect(google.locator('[data-search-console-state]')).toContainText(
    'Google’s code is on your page.'
  );
  await expectNoA11yViolations(page);
  await testInfo.attach('search-console-saved', {
    body: await google.screenshot(),
    contentType: 'image/png',
  });
  await google.getByRole('button', { name: 'Take the code off' }).click();
  await expect(google.locator('[data-search-console-status]')).toHaveText(
    'The code is off your page.'
  );
  await expect(box).toBeVisible();
});

test('a viewer sees the sharing settings but cannot change them', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Viewer share');

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`/sites/${id}/settings?open=sharing`);
  const card = sharing(page);
  await expect(card.getByLabel('Title')).toBeDisabled();
  await expect(card.getByLabel('Browser bar colour')).toBeDisabled();
  await expect(card.getByRole('button')).toHaveCount(0);
  await page.goto(`/sites/${id}/settings?open=tags`);
  const tags = more(page).locator('[data-more="tags"]');
  await expect(tags.getByLabel(TAG)).toBeDisabled();
  await expect(tags.getByRole('button')).toHaveCount(0);
});
