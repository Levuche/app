import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { expectHere, pageMenu, pagePlace, siteSwitcher } from './shell';

// Sites against the stand-in Buildbase server (e2e/mock-buildbase.mjs) and a
// local D1 database: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

// The same values are in e2e/mock-buildbase.mjs and e2e/e2e.env.
const COOKIE = 'bb-session-id-testtest';
const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';

/** A creator of their own, with no sites yet: any "e2e-" session is one. */
const newCreator = () => `e2e-${randomUUID()}`;
/** An address no other test or earlier run has used. */
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;

async function signInAs(page: Page, session: string) {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

/** Fills in /new and makes the site; answers its workspace id. */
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

test('a new creator makes a site and lands on it', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/');
  await expect(page).toHaveURL(/\/new$/);
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();
  // With no page to switch to, the page button keeps its room in the side
  // menu and the phone's top bar and stays out of sight, so nothing shows
  // for a moment and nothing moves when the list loads (#688).
  await expect(
    page.locator('[data-site-switcher][data-switcher-held]')
  ).toHaveCount(2);
  await expect(siteSwitcher(page)).toHaveCount(0);
  await expectNoA11yViolations(page);

  const handle = newHandle();
  const id = await makeSite(page, "Sam's studio", handle);
  await expect(page.locator('[data-switcher-held]')).toHaveCount(0);
  await expect(siteSwitcher(page).filter({ visible: true })).toContainText(
    "Sam's studio"
  );
  // The address shows on the link card and in the sharing picture preview.
  await expect(
    page.getByRole('paragraph').filter({ hasText: `${handle}.levuche.page` })
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // Teammates have their own row in Settings, with the count (#434).
  await page.goto(`/sites/${id}/settings?open=team`);
  await expect(page.locator('[data-setting-row="team"] summary')).toContainText(
    '1 person'
  );
  await expect(
    page.getByText('Only you work on this page.', { exact: false })
  ).toBeVisible();
  // The owner has no Leave: they delete the page instead.
  await expect(page.locator('[data-leave-page]')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Invite a teammate' })
  ).toBeEnabled();
  await expectNoA11yViolations(page);

  // With one site, signing in goes straight to it.
  await page.goto('/');
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
});

test('a new page asks for its look, then opens in the editor with how far setup has got (#18)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/new');
  await expect(page.locator('[data-first-run-step]')).toHaveText('Step 1 of 2');
  await page.getByLabel('Page name').fill('Straight in');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();

  // First its look, on the editor's Design tab, with a way on.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await expect(
    page.getByRole('heading', { name: 'Make it look like yours', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-first-run-step]')).toHaveText('Step 2 of 2');
  await page.locator('[data-look="night"]').click();
  await expect(page.locator('[data-save]')).toHaveText('Saved');
  await expectNoA11yViolations(page);
  await page.getByRole('link', { name: 'Next: fill in your page' }).click();

  // The editor, with the first section open and the setup strip above.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit$/);
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
  const strip = page.locator('[data-setup-strip]');
  await expect(strip).toContainText('Fill in your page, then publish.');
  await expect(strip.locator('[data-setup-count]')).toHaveText(
    '1 of 4 steps done'
  );
  await expect(
    page.locator('[data-editor-block] button[aria-expanded="true"]')
  ).toHaveCount(1);
  await expectNoA11yViolations(page);

  // Its link goes back to the full list on Home.
  await strip.getByRole('link', { name: 'See your steps' }).click();
  await expect(page.locator('[data-first-steps]')).toBeVisible();
});

test('the address is checked as it is typed', async ({ page }) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  await makeSite(page, 'First', handle);

  await signInAs(page, newCreator());
  await page.goto('/new');
  const address = page.getByLabel('Address');
  const check = page.getByRole('status').filter({ hasText: /levuche/i });

  await address.fill(newHandle());
  await expect(check).toHaveText(/\.levuche\.page is free\./);

  await address.fill('admin');
  await expect(check).toHaveText('admin is kept for Levuche.');

  await address.fill(handle);
  await expect(check).toHaveText(`${handle}.levuche.page is taken.`);
  await expectNoA11yViolations(page);

  // Picking a suggested name puts it in the box, and it's free.
  await page
    .getByRole('button', { name: `Use ${handle}-page.levuche.page` })
    .click();
  await expect(address).toHaveValue(`${handle}-page`);
  await expect(check).toHaveText(`${handle}-page.levuche.page is free.`);
});

test('a kept-back address is refused when sent', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Help desk');
  await page.getByLabel('Address').fill('help');
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'help is kept' })
  ).toHaveText('help is kept for Levuche.');
});

test('an address typed with capitals, dots or accents is fixed, not blocked (#288)', async ({
  page,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  await page.goto('/new');
  const address = page.getByLabel('Address');
  const check = page.getByRole('status').filter({ hasText: /levuche/i });

  // An Instagram-style name: the rule, and the address it makes to pick.
  await address.fill(`${handle}.yoga`);
  await expect(
    page.getByRole('status').filter({ hasText: 'lowercase letters' })
  ).toBeVisible();
  await page
    .getByRole('button', { name: `Use ${handle}-yoga.levuche.page` })
    .click();
  await expect(address).toHaveValue(`${handle}-yoga`);
  await expect(check).toHaveText(`${handle}-yoga.levuche.page is free.`);

  // Accents are dropped, not turned into hyphens.
  await address.fill(`${handle}-anaïs`);
  await expect(
    page.getByRole('button', { name: `Use ${handle}-anais.levuche.page` })
  ).toBeVisible();

  // Capitals and a space around it: said to be free, and the page is made.
  await page.getByLabel('Page name').fill('Ananya Yoga');
  await address.fill(` ${handle.toUpperCase()} `);
  await expect(check).toHaveText(`${handle}.levuche.page is free.`);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
});

test('signed out, the address check answers nothing', async ({ request }) => {
  const response = await request.get('/api/handles?handle=sam');
  expect(response.status()).toBe(401);
});

test('the top bar fits, with nothing over anything else (#516)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await makeSite(page, 'A page with a rather long name for the bar');
  // The app shell's top bar (app#839): the page pill on a phone or the
  // screen's name from 768 px, then Publish.
  const boxes = await page
    .locator('[data-top-bar]')
    .locator('a, button, [data-screen-title]')
    .evaluateAll((all) =>
      all
        .filter((one) => (one as HTMLElement).offsetParent !== null)
        .map((one) => {
          const box = one.getBoundingClientRect();
          return {
            name: one.textContent?.trim() ?? '',
            left: box.left,
            right: box.right,
          };
        })
    );
  expect(boxes.length).toBeGreaterThanOrEqual(2);
  const width = page.viewportSize()?.width ?? 0;
  for (const [i, one] of boxes.entries()) {
    expect(one.right, `${one.name} stays on the screen`).toBeLessThanOrEqual(
      width
    );
    for (const other of boxes.slice(i + 1))
      expect(
        one.right <= other.left || other.right <= one.left,
        `${one.name} and ${other.name} don't overlap`
      ).toBe(true);
  }
});

test("the overview shows the site's status and copies its link", async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const handle = newHandle();
  await signInAs(page, newCreator());
  await makeSite(page, 'Overview', handle);

  // The overview's own status: the page pill in the menu says it too, once
  // the list of pages has loaded.
  await expect(
    page.getByRole('main').getByText('Not live yet', { exact: true })
  ).toBeVisible();
  // The address shows on the link card and in the sharing picture preview.
  await expect(
    page.getByRole('paragraph').filter({ hasText: `${handle}.levuche.page` })
  ).toBeVisible();
  // Not live: the address is shown, not linked.
  await expect(
    page.getByRole('link', { name: `${handle}.levuche.page` })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Copied' })
  ).toHaveText('Copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `https://${handle}.levuche.page`
  );
});

test('the link is copied with the keyboard, and said each time', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const handle = newHandle();
  await signInAs(page, newCreator());
  await makeSite(page, 'Keys', handle);

  const yourLink = page.getByRole('region', { name: 'Your link' });
  const copy = yourLink.getByRole('button', { name: 'Copy link', exact: true });
  const said = yourLink.getByRole('status');
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());

  await copy.focus();
  await page.keyboard.press('Enter');
  await expect(said).toHaveText('Copied.');
  expect(await clipboard()).toBe(`https://${handle}.levuche.page`);

  // A second press, while it still says so, copies and says it again.
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.keyboard.press('Space');
  await expect.poll(clipboard).toBe(`https://${handle}.levuche.page`);
  await expect(said).toHaveText('Copied.');
  await expectNoA11yViolations(page);

  // Then the line empties, and focus stays on the button.
  await expect(said).toHaveText('', { timeout: 6000 });
  await expect(copy).toBeFocused();
});

/**
 * Marks a site live in the local database, quicker than filling in its
 * blocks to publish (e2e/publish.spec.ts publishes for real).
 */
function makeLive(handle: string) {
  d1(
    `UPDATE sites SET status = 'live', live_version = 1 WHERE id = (SELECT site_id FROM handles WHERE handle = '${handle}')`
  );
}

test('an admin takes a live site down and puts it back', async ({
  page,
  request,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  // Not live yet: nothing to take down.
  const id = await makeSite(page, 'On and off', handle);
  await page.goto(`/sites/${id}/settings?open=more`);
  await expect(
    page.getByRole('button', { name: 'Take your page down' })
  ).toHaveCount(0);

  makeLive(handle);
  // A live site has been bought (#19); going back online checks again.
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-status="live"]')).toHaveText('Live');
  await expect(
    page.getByRole('link', { name: `${handle}.levuche.page` })
  ).toBeVisible();
  // Live with nothing to do: sharing is the main button.
  await expect(page.locator('[data-share]')).toHaveText('Share');

  await page.goto(`/sites/${id}/settings?open=more`);
  await page.getByRole('button', { name: 'Take your page down' }).click();
  await expect(
    page.getByRole('button', { name: 'Put back online' })
  ).toBeVisible();

  // Home says so, and putting it back is the next step.
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-status="offline"]')).toHaveText(
    'Taken down'
  );
  await expect(
    page.getByRole('link', { name: `${handle}.levuche.page` })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Put back online' }).click();
  await expect(page.locator('[data-status="live"]')).toHaveText('Live');
});

test('an editor of a page that’s taken down isn’t told visitors see it', async ({
  page,
  request,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Down for now', handle);
  makeLive(handle);
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`/sites/${id}/settings?open=more`);
  await page.getByRole('button', { name: 'Take your page down' }).click();
  await expect(
    page.getByRole('button', { name: 'Put back online' })
  ).toBeVisible();

  // An editor can't put it back, so their next step is publishing, and it
  // says visitors don't see the page at all for now.
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, editor);
  await page.goto(`/sites/${id}`);
  const next = page.locator('[data-next="publish"]');
  await expect(next).toContainText(
    'Your page is taken down, so visitors see it once an admin puts it back online.'
  );
  await expect(next).not.toContainText('Visitors still see the page');
});

test('an admin deletes the page and brings it back within 30 days', async ({
  page,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Short lived', handle);
  makeLive(handle);

  // Deleting is last under Settings, More.
  await page.goto(`/sites/${id}/settings?open=delete`);
  const confirm = page.getByLabel(`Type ${handle} to confirm`);
  await expect(confirm).toBeVisible();
  await expect(page.locator('[data-more]').last()).toHaveAttribute(
    'data-more',
    'delete'
  );
  // The wrong address doesn't delete it.
  await confirm.fill('not-it');
  await page.getByRole('button', { name: 'Delete page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');

  await confirm.fill(handle);
  await page.getByRole('button', { name: 'Delete page' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Short lived is deleted'
  );
  await expect(page.getByText(/bring it back as it was until/)).toBeVisible();
  await expectNoA11yViolations(page);

  // Its other screens lead back to this one.
  await page.goto(`/sites/${id}/edit`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));

  await page.getByRole('button', { name: 'Bring it back' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Short lived'
  );
  await expect(page.locator('[data-status="live"]')).toHaveText('Live');
});

test('a page that sold can’t be deleted, and says why', async ({ page }) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Sold once', handle);
  d1(`UPDATE sites SET seller_ref = 'seller-${handle}'
      WHERE workspace_id = '${id}'`);
  const answers = async (answer: string) => {
    const told = await page.request.post(`${MOCK}/e2e/stop-unsold`, {
      data: { workspaceId: id, answer },
    });
    expect(told.ok()).toBe(true);
  };
  const remove = page.locator('[data-delete-site]');

  // It can't be checked: nothing goes, and what was typed stays.
  await answers('busy');
  await page.goto(`/sites/${id}/settings?open=delete`);
  const confirm = page.getByLabel(`Type ${handle} to confirm`);
  await confirm.fill(handle);
  await page.getByRole('button', { name: 'Delete page' }).click();
  await expect(remove.getByRole('alert')).toHaveText(
    'We can’t check that right now.'
  );
  await expect(confirm).toHaveValue(handle);
  await expectNoA11yViolations(page);

  // Someone bought between opening the screen and the press.
  await answers('sold');
  await page.getByRole('button', { name: 'Try again' }).click();
  const kept = page.locator('[data-sold-page]');
  await expect(kept).toContainText(
    'Someone just bought from it, so it can’t be deleted.'
  );
  await expect(remove).toHaveCount(0);

  // From then on there is no Delete.
  await page.goto(`/sites/${id}/settings?open=delete`);
  await expect(kept).toContainText(
    'People got something from this page, so it can’t be deleted.'
  );
  await expect(
    kept.getByRole('link', { name: 'levuche.com/contact' })
  ).toHaveAttribute('href', 'https://levuche.com/contact');
  await expect(remove).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('a taken address is refused and leaves nothing behind', async ({
  page,
}) => {
  const handle = newHandle();
  await signInAs(page, newCreator());
  await makeSite(page, 'First', handle);

  await signInAs(page, newCreator());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Second');
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // The form's alert, not Next's route announcer (also an alert).
  await expect(page.getByRole('alert').filter({ hasText: handle })).toHaveText(
    `${handle}.levuche.page is taken. Try another.`
  );
  await expect(page.getByLabel('Page name')).toHaveValue('Second');

  // The workspace made for it was deleted again: still no sites.
  await page.goto('/');
  await expect(page).toHaveURL(/\/new$/);
});

test('a site is not found by anyone outside it', async ({ page }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Private');

  await signInAs(page, newCreator());
  const response = await page.goto(`/sites/${id}`);
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole('heading', { name: 'Page not found' })
  ).toBeVisible();
  await expect(page.getByText('Private')).toHaveCount(0);
});

test('a slow screen shows an outline inside the menu until it’s ready', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Slow');
  // With one page, / goes straight to it.
  await makeSite(page, 'Other');
  const outline = page.locator('[data-screen-loading]');
  // The first screen of a visit comes whole, not after an outline.
  expect(await (await page.request.get(`/sites/${id}`)).text()).not.toContain(
    'data-screen-loading'
  );

  // The answers to a press wait until the test lets them go.
  let letGo = () => {};
  const held = new Promise<void>((resolve) => (letGo = resolve));
  await page.route(
    (url) => url.origin === APP && url.searchParams.has('_rsc'),
    async (route) => {
      await held;
      await route.continue();
    }
  );
  await page.goto('/');
  await page.getByRole('link', { name: 'Slow', exact: true }).click();
  await expect(outline).toBeVisible();
  // The old screen gives its place, and the menu stays.
  await expect(page.getByRole('main')).toHaveCount(0);
  await expect(page.locator('[data-app-shell]')).toBeVisible();

  letGo();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}$`));
  await expect(
    page.getByRole('heading', { name: 'Slow', level: 1 })
  ).toBeVisible();
  await expect(outline).toHaveCount(0);
});

test('a viewer can look at a site but not change it', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Shared');

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);

  await signInAs(page, viewer);
  await page.goto(`/sites/${id}`);
  await expect(page.getByRole('heading', { name: 'Shared' })).toBeVisible();
  await expect(
    page.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
});

test('someone invited with no pages of their own accepts and lands on the page (#435)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Bakery');

  const invited = newCreator();
  const sent = await request.post(`${MOCK}/e2e/invitation`, {
    data: { workspaceId: id, session: invited, role: 'editor' },
  });
  expect(sent.ok()).toBe(true);

  // Your pages shows the invitation rather than sending them to make one.
  await signInAs(page, invited);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'You’re invited', level: 1 })
  ).toBeVisible();
  await expect(page.locator('[data-no-pages-yet]')).toContainText('Bakery');
  await expect(
    page.getByRole('link', { name: 'Or make your own page' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}\\?done=joined$`));
  await expect(page.locator('[data-joined]')).toHaveText(
    'You’re an editor on Bakery. You can change it and publish it.'
  );
});

test('someone with no pages and no invitations goes on to make one', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto('/');
  await expect(page).toHaveURL(/\/new$/);
});

test('a viewer sees their role and who to ask, and only the controls theirs (#436)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Studio');

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);

  // With a page of their own too, Your pages lists both.
  await signInAs(page, viewer);
  await makeSite(page, 'Mine');
  await page.goto('/');
  const shared = page.locator(`[data-site-card="${id}"]`);
  await expect(shared.locator('[data-card-role="viewer"]')).toHaveText(
    'Viewer'
  );
  await expect(shared).toContainText('Shared with you');
  await expect(
    shared.getByRole('link', { name: 'View Studio', exact: true })
  ).toBeVisible();
  const own = page.locator('[data-site-card]').filter({ hasText: 'Mine' });
  await expect(own).not.toContainText('Shared with you');
  await expect(own.getByRole('link', { name: 'Edit Mine' })).toBeVisible();

  // The page's tabs say the role; Settings says who can do what's hidden.
  await page.goto(`/sites/${id}/settings?open=more#more`);
  await expect(page.locator('[data-role-chip="viewer"]')).toContainText(
    'Viewer'
  );
  await expect(page.locator('[data-read-only-notice]')).toContainText(
    'Ask Sam Rivera, the owner, or an admin'
  );
  await expect(
    page.locator('[data-read-only-notice] [data-guide-link="team"]')
  ).toHaveAccessibleName('Help: Working as a team');
  await expect(page.locator('[data-who-can="delete"]')).toHaveText(
    'Only the owner can delete this page or bring it back.'
  );
  // In the closed Name row, so read, not seen.
  await expect(page.locator('[data-who-can="rename"]')).toHaveText(
    'Only the owner and admins can change the page’s name and picture.'
  );
  await expect(page.locator('[data-site-setting="general"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
});

test('someone taken off a page is told so; anyone else gets not found (#437)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Studio');
  const teammate = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: teammate, role: 'editor' },
  });
  expect(added.ok()).toBe(true);

  await signInAs(page, teammate);
  await page.goto(`/sites/${id}`);
  await expect(pageMenu(page)).toBeVisible();

  const removed = await request.delete(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: teammate },
  });
  expect(removed.ok()).toBe(true);
  await page.goto(`/sites/${id}/settings`);
  await expect(
    page.getByRole('heading', { name: 'You’re no longer on this page' })
  ).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Your pages' })
    .click();
  await expect(page).not.toHaveURL(new RegExp(id));

  // Someone who never had it open can't tell it's there.
  await signInAs(page, newCreator());
  await page.goto(`/sites/${id}`);
  await expect(
    page.getByRole('heading', { name: 'Page not found' })
  ).toBeVisible();
});

test('the site list and the switcher lead to each site', async ({ page }) => {
  await signInAs(page, newCreator());
  const first = await makeSite(page, 'Bakery');
  const second = await makeSite(page, 'Bookshop');

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Your pages' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Bakery', exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Bookshop', exact: true })
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // Each card says where the page stands, and goes straight to its editor.
  const card = page.locator(`[data-site-card="${first}"]`);
  await expect(card.locator('[data-status]')).toHaveText('Not live yet');
  await expect(card).toContainText('Not published yet');
  await card.getByRole('link', { name: 'Edit Bakery' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${first}/edit$`));

  // Search, the status filter and the table view (#940), all in the
  // address: a search finds one page, and the table lists the same.
  await page.goto('/');
  const controls = page.locator('[data-list-controls]');
  await controls.getByRole('searchbox').fill('Bookshop');
  await controls.getByRole('searchbox').press('Enter');
  await expect(page).toHaveURL(/[?&]q=Bookshop/);
  await expect(page.locator('[data-site-card]')).toHaveCount(1);
  await expect(page.locator(`[data-site-card="${second}"]`)).toBeVisible();
  await page.locator('[data-view="table"]').click();
  await expect(page).toHaveURL(/[?&]view=table/);
  await expect(page.locator('[data-site-row]')).toHaveCount(1);
  await expect(page.locator(`[data-site-row="${second}"]`)).toContainText(
    'Not live yet'
  );
  await expectNoA11yViolations(page);
  await page.goto('/?state=live');
  await expect(page.locator('[data-pages-none]')).toBeVisible();
  await page.goto('/?view=table&state=unpublished');
  await expect(page.locator('[data-site-row]')).toHaveCount(2);

  await page.goto(`/sites/${second}`);
  // Exact names: the overview's example ideas (picked by the site's id) can
  // include "Little Ink Bookshop" or "Corner Crumb Bakery".
  await expect(siteSwitcher(page)).toContainText('Bookshop');
  // The name is the server's until Buildbase's list has loaded.
  await expect(
    page.locator('[data-site-switcher] [aria-busy="true"]')
  ).toHaveCount(0);
  await siteSwitcher(page).click();
  // Buildbase's switcher: the open site, then "Switch to" on each other one.
  const switcher = page.getByRole('dialog');
  await expect(switcher.getByText('Bakery', { exact: true })).toBeVisible();
  await switcher.getByRole('button', { name: 'Switch to' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${first}$`));
  await expect(page.getByRole('heading', { name: 'Bakery' })).toBeVisible();
  // Exact: the page's example ideas can name a bakery of their own.
  await expect(siteSwitcher(page)).toContainText('Bakery');
});

test("a site's tabs and first steps lead to each screen", async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'First steps');
  await expectHere(page, 'Home');

  // A new site has its link and nothing else yet; adding links is next.
  const steps = page.getByRole('region', { name: 'Get your page out' });
  await expect(steps.getByText('1 of 4 done')).toBeVisible();
  await expect(steps.getByText('Claim your link, done')).toBeVisible();
  // It opens the editor on the list of links, not on the profile.
  await expect(
    steps.getByRole('link', { name: 'Add your links' })
  ).toHaveAttribute('href', new RegExp(`^/sites/${id}/edit\\?block=`));
  await expectNoA11yViolations(page);

  // A later step can be done first: policies open in Settings.
  await steps
    .getByRole('link', { name: 'Write or link your policies' })
    .click();
  await expect(page).toHaveURL(
    new RegExp(`/sites/${id}/settings\\?open=policies#policies$`)
  );
  await expectHere(page, 'Settings');
  const form = page.getByRole('form', { name: 'Terms' });
  await form
    .getByLabel('Have one already? Link to it')
    .fill('https://steps.example/terms');
  await form.getByRole('button', { name: 'Use my link' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);
  await expectNoA11yViolations(page);

  await (await pagePlace(page, 'Home')).click();
  await expect(steps.getByText('2 of 4 done')).toBeVisible();
  await expect(
    steps.getByText('Write or link your policies, done')
  ).toBeVisible();

  await (await pagePlace(page, 'Page')).click();
  await expect(
    page.getByRole('heading', { name: 'Edit your page', level: 1 })
  ).toBeVisible();
  // Publish is a sheet in the editor; buying the page is on its own screen.
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: 'Publish your page' });
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toBeHidden();
  await page.goto(page.url().replace(/\/edit$/, '/publish'));
  await expect(
    page.getByRole('heading', { name: 'Publish', level: 1 })
  ).toBeVisible();
  await expectHere(page, 'Page');
  await expectNoA11yViolations(page);

  // The old policies address still leads there.
  await page.goto(`/sites/${id}/policies`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/settings`));

  // Viewers get the same tabs, and no first steps.
  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`/sites/${id}`);
  await expect(await pagePlace(page, 'Settings')).toBeVisible();
  await expect(steps).toHaveCount(0);
});

// Home says whether the page is bought (#699), in Settings' own words, and
// the words open Payment there.
test('Home says whether the page is bought, and opens Payment in Settings', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Bought or not');
  const paid = page.locator('[data-paid]');
  await expect(paid).toHaveAttribute('data-paid', 'no');
  await expect(paid).toHaveText('Not bought yet');
  await expectNoA11yViolations(page);

  await paid.click();
  await expect(page).toHaveURL(/\/settings\?open=payment#payment$/);
  const row = page.locator('#payment');
  await expect(row).toContainText('Not bought yet');
  await expect(row).toContainText('You buy your page when you first publish');

  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`/sites/${id}`);
  await expect(paid).toHaveAttribute('data-paid', 'yes');
  await expect(paid).toHaveText('Bought');
});
