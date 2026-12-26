import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { SITES } from './live-page';
import { seedPages } from './site-pages';

// Publishing (#21) against the stand-in Buildbase server and a local D1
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

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** Takes the empty social icons and links off, leaving the profile. */
async function removeEmptyBlocks(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await saved(page);
  }
}

/** Marks the site bought (#19) in the stand-in Buildbase, without paying. */
async function markPaid(request: APIRequestContext, id: string) {
  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
}

async function publish(page: Page, id: string, note = '') {
  await page.goto(`/sites/${id}/publish`);
  if (note) await page.getByLabel('Note (optional)').fill(note);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  // Wait for the answer, so a test that goes elsewhere next doesn't cut the
  // publish short.
  await page.waitForURL(/[?&]done=/);
}

test('a draft that needs a fix is listed, with a link to the block', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Not ready');
  // Home's first steps lead there.
  await page.getByRole('link', { name: 'Publish your page' }).click();

  await expect(
    page.getByRole('heading', { name: 'Needs a fix', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-needs-fix]')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  // The page they're about to put live sits beside it (#686): with nothing
  // live yet there's no before, so the draft shows alone.
  const look = page.locator('[data-before-after]');
  await expect(look.getByRole('heading', { name: 'Your page' })).toBeVisible();
  await expect(look.locator('[data-before]')).toHaveCount(0);
  await expect(
    page
      .frameLocator('[data-after] iframe')
      .locator('[data-block="creator-header"]')
  ).toContainText('Not ready');
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Fix links' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit\\?block=`));
  await expect(
    page.getByRole('button', { name: 'Links', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');
});

test('Publish is a sheet in the editor, and says "Update" after the first time', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'From the editor');
  await page.goto(`/sites/${id}/edit`);
  const open = () => page.locator('[data-open-publish]').click();

  // Empty sections are listed first, each with a way to it.
  await open();
  let sheet = page.getByRole('dialog', { name: 'Publish your page' });
  await expect(sheet.locator('[data-needs-fix]')).toHaveCount(2);
  await expectNoA11yViolations(page);
  await sheet.getByRole('button', { name: 'Fix links' }).click();
  await expect(sheet).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Links', exact: true })
  ).toHaveAttribute('aria-expanded', 'true');

  // Not bought yet: buying is on the publish screen.
  await removeEmptyBlocks(page, id);
  await open();
  await expect(
    sheet.getByRole('link', { name: 'Buy your page' })
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // Bought: published from the sheet, with a note.
  await markPaid(request, id);
  await page.reload();
  await open();
  await sheet.getByLabel('What changed? (optional)').fill('First go');
  await sheet.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);
  const liveNow = page.getByRole('region', { name: 'Your page is live' });
  await expect(liveNow).toBeVisible();
  // Opening it from here is the creator's own visit, kept out of their
  // stats (#456); the address they copy stays plain.
  const own = new URL(
    (await liveNow.getByRole('link').first().getAttribute('href')) ?? ''
  );
  expect(own.searchParams.get('lv')).toBe('self');
  await expect(liveNow).not.toContainText('lv=');

  // After that it's "Update your page", and it says when nothing changed.
  await page.goto(`/sites/${id}/edit`);
  await expect(page.locator('[data-open-publish]')).toHaveText(
    'Update your page'
  );
  await open();
  sheet = page.getByRole('dialog', { name: 'Update your page' });
  await expect(sheet).toContainText(
    'Nothing has changed since you last published.'
  );
});

test('a page is bought before it first goes live', async ({ page }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Paying first');
  await removeEmptyBlocks(page, id);

  await page.goto(`/sites/${id}/publish`);
  const buy = page.locator('[data-buy]');
  await expect(buy).toContainText('Buy your page to publish it');
  await expect(buy).toContainText('$9, paid once');
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Leaving the checkout comes back with nothing bought.
  await page.getByRole('button', { name: 'Buy for $9' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $9.00' })).toBeVisible();
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'You didn’t finish paying, so nothing was charged.'
  );
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);

  // Back from paying before Buildbase has switched the page on: nothing
  // more is sold, so the same page can't be bought twice.
  await page.goto(`/sites/${id}/publish?done=paid`);
  await expect(buy).toContainText('Your payment is being confirmed');
  await expect(buy).toContainText('There’s nothing more to pay.');
  await expect(page.getByRole('button', { name: /^Buy for/ })).toHaveCount(0);
  await page.goto(`/sites/${id}/publish`);

  await page.getByRole('button', { name: 'Buy for $9' }).click();
  // Wait for the checkout page, so Pay is pressed there and not mid-way.
  await expect(page.getByRole('heading', { name: 'Pay $9.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?done=paid`));
  await expect(page.getByRole('status').first()).toHaveText(
    'Thanks, your page is bought. Publish it whenever you’re ready.'
  );
  await expect(page.locator('[data-buy]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
});

test('a page Buildbase gave no answer about isn’t sold', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'No answer yet');
  await removeEmptyBlocks(page, id);
  const unknown = await request.post(`${MOCK}/e2e/entitlement`, {
    data: { workspaceId: id, known: false },
  });
  expect(unknown.ok()).toBe(true);

  await page.goto(`/sites/${id}/publish`);
  await expect(page.locator('[data-buy]')).toContainText(
    'We couldn’t check whether this page is bought just now'
  );
  await expect(page.getByRole('button', { name: /^Buy for/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
});

test('an editor asks an admin to buy the page', async ({ page, request }) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Editor waits');
  await removeEmptyBlocks(page, id);

  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, editor);
  await page.goto(`/sites/${id}/publish`);
  await expect(page.locator('[data-buy]')).toContainText(
    'Ask an admin of this page to buy it.'
  );
  await expect(page.getByRole('button', { name: /^Buy for/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);

  // Nor can an editor put a selling section on sale (#438), whatever the
  // screen shows: the server says who can.
  const putOnSale = await page.evaluate(async (workspaceId) => {
    const answer = await fetch(`/api/sites/${workspaceId}/sale-card`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    return { status: answer.status, body: await answer.json() };
  }, id);
  expect(putOnSale).toEqual({
    status: 403,
    body: {
      error: 'not_allowed',
      message: 'Only the owner and admins can change what’s on sale.',
    },
  });
});

test('publishing makes a version live, and an older one can go live again', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Going live');
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);

  await publish(page, id, 'First go');
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  // Straight after publishing, the live link to share.
  await expect(
    page.getByRole('region', { name: 'Your page is live' })
  ).toBeVisible();
  await expect(page.locator('[data-share]')).toBeVisible();
  await expectNoA11yViolations(page);

  // Earlier versions are in Settings, under More.
  await page.goto(`/sites/${id}/settings?open=versions`);
  const first = page.locator('[data-version="1"]');
  await expect(first).toContainText('Live');
  await expect(first).toContainText('First go');
  await expect(first).toContainText('Published by you');
  await expectNoA11yViolations(page);

  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-status="live"]')).toHaveText('Live');
  // Which version visitors see, and when it went live.
  await expect(page.locator('[data-live-version]')).toContainText(
    'Version 1, published'
  );
  // In the browser's own time zone, not UTC (#520).
  await expect(
    page.locator('[data-live-version] time[data-local-time]')
  ).not.toContainText('UTC');
  // Nothing new to publish: setting up the rest is the next step, not
  // publishing.
  await expect(page.locator('[data-next="publish"]')).toHaveCount(0);

  // A change to the draft makes publishing Home's next step.
  await page.goto(`/sites/${id}/edit`);
  await page.getByLabel(/^Name \(needed\)$/).fill('Going live again');
  await saved(page);
  await page.goto(`/sites/${id}`);
  const next = page.locator('[data-next="publish"]');
  await expect(next).toContainText('Your changes aren’t live yet');
  await next.getByRole('link', { name: 'Review and publish' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish$`));

  await publish(page, id);
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  await page.goto(`/sites/${id}/settings?open=versions`);
  await page
    .getByRole('button', { name: 'Go back to this one, version 1' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live again.'
  );
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-live-version]')).toContainText(
    'Version 1, published'
  );
});

test('a preview link shows the draft until it ends, in a sandbox of its own', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const handle = newHandle();
  const id = await makeSite(page, 'Sneak peek', handle);
  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Make a link for a day' }).click();
  const link = page.getByRole('link', { name: /\/preview\// });
  const url = (await link.getAttribute('href')) ?? '';
  expect(url).toMatch(new RegExp(`^${SITES}/preview/${handle}/[0-9a-z]{32}$`));

  // Anyone with the link, signed in or not, sees the draft.
  const visitor = await (await browser.newContext()).newPage();
  const response = await visitor.goto(url);
  expect(response?.status()).toBe(200);
  expect((await response?.allHeaders())?.['x-robots-tag']).toContain('noindex');
  await expect(visitor.locator('[data-preview-note]')).toContainText(
    `A preview of localhost/${handle}`
  );
  await expect(visitor.locator('[data-block="creator-header"]')).toContainText(
    'Sneak peek'
  );
  await expectNoA11yViolations(visitor);
  expect(await visitor.evaluate(() => window.origin)).toBe('null');
  // Every page under the link is as private: no cache, no referrer.
  for (const address of [url, `${url}/no-such-page`]) {
    const headers = (await visitor.request.get(address)).headers();
    expect(headers['cache-control']).toContain('no-store');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['x-robots-tag']).toContain('noindex');
    // Drawn in a sandbox, with an origin of its own; no form is sent.
    expect(headers['content-security-policy']).toMatch(/sandbox /);
    expect(headers['content-security-policy']).toMatch(/form-action 'none'/);
    expect(headers['content-security-policy']).not.toMatch(
      /allow-same-origin|allow-forms|script-src/
    );
  }

  await page.getByRole('button', { name: 'End the link now' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Your preview link has ended.'
  );
  expect((await visitor.goto(url))?.status()).toBe(410);
});

test('two people who publish at once each get their own version', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Together');
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);

  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);

  // Both have Publish open, and both press it at the same moment.
  await Promise.all(
    [page, other].map((one) => one.goto(`/sites/${id}/publish`))
  );
  await Promise.all(
    [page, other].map(async (one) => {
      await one.getByRole('button', { name: 'Publish', exact: true }).click();
      await one.waitForURL(/[?&]done=/);
    })
  );
  const said = await Promise.all(
    [page, other].map((one) => one.getByRole('status').first().textContent())
  );
  expect(said.sort()).toEqual(['Version 1 is live.', 'Version 2 is live.']);

  // Neither publish was lost: both versions are listed, and the newer is live.
  await page.goto(`/sites/${id}/settings?open=versions`);
  await expect(page.locator('[data-version="1"]')).toContainText(
    'Published by'
  );
  await expect(page.locator('[data-version="2"]')).toContainText('Live');
  await other.context().close();
});

test('a viewer sees the versions but cannot publish', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Viewer look');
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);
  await publish(page, id);

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`/sites/${id}/publish`);
  await expect(
    page.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await page.getByRole('link', { name: 'See earlier versions' }).click();
  await expect(page.locator('[data-version="1"]')).toContainText(
    'Published by'
  );
  await expect(
    page.locator('[data-version="1"]').getByRole('button')
  ).toHaveCount(0);
});

// Discard changes (#1061): the whole draft goes back to the live version,
// after a confirm, and comes back until the draft is changed again.

const NAME = /^Name \(needed\)$/;

async function rename(page: Page, id: string, name: string) {
  await page.goto(`/sites/${id}/edit`);
  await page.getByLabel(NAME).fill(name);
  await saved(page);
}

/** A page live as version 1 under `name`, its draft renamed since. */
async function changedSinceLive(
  page: Page,
  request: APIRequestContext,
  name: string
) {
  const id = await makeSite(page, name);
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);
  await publish(page, id);
  await rename(page, id, `${name}, edited`);
  return id;
}

const discardSection = (page: Page) => page.locator('[data-discard-changes]');
const discardedSection = (page: Page) =>
  page.locator('[data-discarded-changes]');
const discardDialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Discard your changes?' });

/** Opens the confirm; the safe button has focus. */
async function askToDiscard(page: Page) {
  await discardSection(page).locator('> button').click();
  await expect(
    discardDialog(page).getByRole('button', { name: 'Keep my changes' })
  ).toBeFocused();
}

const confirmDiscard = (page: Page) =>
  discardDialog(page).getByRole('button', { name: 'Discard changes' }).click();

test('discarding asks first, and keeping changes nothing', async ({
  page,
  request,
}) => {
  // Many screens in a row: it runs at 20 to 30 s in CI, at the edge of the
  // 30 s default.
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Second thoughts');

  // The editor's Update sheet leads there.
  await page.goto(`/sites/${id}/edit`);
  await page.locator('[data-open-publish]').click();
  await page
    .getByRole('dialog', { name: 'Update your page' })
    .getByRole('link', { name: 'See what changed on Publish' })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish#changes$`));
  await expect(discardSection(page)).toContainText(
    'Discard them and your draft goes back to version 1, the one visitors see. That puts back 1 section.'
  );
  await expect(discardedSection(page)).toHaveCount(0);
  await expectNoA11yViolations(page);

  // The confirm says what goes back. Keeping changes nothing.
  await askToDiscard(page);
  await expect(discardDialog(page)).toContainText(
    'Your draft goes back to version 1, the one visitors see. That puts back 1 section.'
  );
  await expectNoA11yViolations(page);
  await discardDialog(page)
    .getByRole('button', { name: 'Keep my changes' })
    .click();
  await expect(discardDialog(page)).toBeHidden();
  await expect(discardSection(page)).toBeVisible();
  // Escape keeps them too.
  await askToDiscard(page);
  await page.keyboard.press('Escape');
  await expect(discardDialog(page)).toBeHidden();
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Second thoughts, edited');
});

// The second half of the test above, with a page of its own: together they
// ran at the 30 s limit on a phone once Publish drew the page before and
// after (#1364), and timed out at whichever step the time ran out on.
test('discarded changes leave the live version, and can be put back', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Second thoughts');

  // Discarding puts the live name back, and nothing is left to publish.
  await page.goto(`/sites/${id}/publish`);
  await askToDiscard(page);
  await confirmDiscard(page);
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are discarded. Your draft is the live version again.'
  );
  await expect(
    page.getByText('Nothing has changed since version 1.')
  ).toBeVisible();
  await expect(discardSection(page)).toHaveCount(0);
  await expect(discardedSection(page)).toContainText(
    'You discarded 1 section just now. That can be put back until the draft is changed again.'
  );
  await expectNoA11yViolations(page);
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Second thoughts');
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-next="publish"]')).toHaveCount(0);

  // Put back, the change is in the draft again, to publish or discard.
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are back in your draft.'
  );
  await expect(discardedSection(page)).toHaveCount(0);
  await expect(discardSection(page)).toBeVisible();
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Second thoughts, edited');

  // Published, there is nothing to discard and nothing to put back.
  await publish(page, id);
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  await expect(discardSection(page)).toHaveCount(0);
  await expect(discardedSection(page)).toHaveCount(0);
});

test('a discarded draft can’t be put back once the draft has changed', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Moved on');
  await page.goto(`/sites/${id}/publish`);
  await askToDiscard(page);
  await confirmDiscard(page);
  await expect(discardedSection(page)).toBeVisible();

  // A second tab still offers Put back while the draft is changed.
  const stale = await page.context().newPage();
  await stale.goto(`/sites/${id}/publish`);
  await expect(discardedSection(stale)).toBeVisible();
  await rename(page, id, 'Moved on for good');

  await stale.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(stale.getByRole('status').first()).toHaveText(
    'Your draft has changed since you discarded, so those changes can’t be put back.'
  );
  await expect(discardedSection(stale)).toHaveCount(0);
  // The new change is the one to discard now.
  await expect(discardSection(stale)).toBeVisible();
  await stale.goto(`/sites/${id}/edit`);
  await expect(stale.getByLabel(NAME)).toHaveValue('Moved on for good');
  await stale.close();
});

test('a discard confirmed after a teammate’s change discards nothing', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Shared draft');
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);

  // The owner has the confirm open while the editor changes the draft.
  await page.goto(`/sites/${id}/publish`);
  await askToDiscard(page);
  await rename(other, id, 'Shared draft, by the editor');
  await confirmDiscard(page);
  await expect(page.getByRole('status').first()).toHaveText(
    'Your draft changed after you opened this page, so nothing was discarded. Look at what it holds now, then discard.'
  );
  await expect(discardDialog(page)).toBeHidden();
  await other.reload();
  await expect(other.getByLabel(NAME)).toHaveValue(
    'Shared draft, by the editor'
  );

  // The owner discards what the screen shows now. The editor's screen still
  // shows the old name, so their next save is refused and names who
  // changed the section.
  await askToDiscard(page);
  await confirmDiscard(page);
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are discarded. Your draft is the live version again.'
  );
  await other.getByLabel(NAME).fill('Shared draft, typed over');
  await expect(other.locator('[data-save="error"]')).toHaveText(
    /^Sam Rivera changed this section just now, so your last change wasn’t saved\./
  );
  await other.reload();
  await expect(other.getByLabel(NAME)).toHaveValue('Shared draft');

  // The editor sees who discarded, and may put the changes back.
  await other.goto(`/sites/${id}/publish`);
  await expect(discardedSection(other)).toContainText(
    'Sam Rivera discarded 1 section'
  );
  await other.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(other.getByRole('status').first()).toHaveText(
    'Your changes are back in your draft.'
  );
  await other.context().close();
});

test('two people who discard at once: one discards, the other had nothing left', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Both at once');
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);

  await Promise.all(
    [page, other].map(async (one) => {
      await one.goto(`/sites/${id}/publish`);
      await askToDiscard(one);
    })
  );
  await Promise.all(
    [page, other].map(async (one) => {
      await confirmDiscard(one);
      await one.waitForURL(/[?&]done=discard/);
    })
  );
  const said = await Promise.all(
    [page, other].map((one) => one.getByRole('status').first().textContent())
  );
  expect(said.sort()).toEqual([
    'There was nothing to discard: your draft already is the live version.',
    'Your changes are discarded. Your draft is the live version again.',
  ]);
  // Both see the same draft, the live one, and one way to put it back.
  for (const one of [page, other]) {
    await one.goto(`/sites/${id}/publish`);
    await expect(discardedSection(one)).toBeVisible();
    await expect(discardSection(one)).toHaveCount(0);
  }
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Both at once');
  await other.context().close();
});

test('a slow discard is sent once, and one that never arrives changes nothing', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Slow line');
  await page.goto(`/sites/${id}/publish`);

  // The request never reaches the server: nothing is discarded.
  const isAction = (headers: Record<string, string>) =>
    Boolean(headers['next-action']);
  await page.route('**/*', (route) =>
    isAction(route.request().headers()) ? route.abort() : route.continue()
  );
  await askToDiscard(page);
  const lost = page.waitForEvent('requestfailed', (sent) =>
    isAction(sent.headers())
  );
  await confirmDiscard(page);
  await lost;
  await page.unrouteAll({ behavior: 'wait' });
  await page.goto(`/sites/${id}/publish`);
  await expect(discardSection(page)).toBeVisible();
  await expect(discardedSection(page)).toHaveCount(0);

  // A slow answer: the button holds and says so, so a second press can't
  // send it again. A second discard would answer that nothing was left.
  await page.route('**/*', async (route) => {
    if (isAction(route.request().headers()))
      await new Promise((done) => setTimeout(done, 2_000));
    await route.continue();
  });
  await askToDiscard(page);
  await confirmDiscard(page);
  const busy = discardDialog(page).getByRole('button', {
    name: 'Discarding…',
  });
  await expect(busy).toBeDisabled();
  await busy.click({ force: true, timeout: 1_000 }).catch(() => {});
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are discarded. Your draft is the live version again.'
  );
  await page.unrouteAll({ behavior: 'wait' });
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Slow line');
});

test('a viewer can’t discard changes or put them back', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Hands off');
  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, viewer);

  await other.goto(`/sites/${id}/publish`);
  await expect(
    other.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
  await expect(discardSection(other)).toHaveCount(0);

  // Nor after the owner discards.
  await page.goto(`/sites/${id}/publish`);
  await askToDiscard(page);
  await confirmDiscard(page);
  await expect(discardedSection(page)).toBeVisible();
  await other.reload();
  await expect(discardedSection(other)).toHaveCount(0);
  await expect(
    other.getByRole('button', { name: 'Put the changes back' })
  ).toHaveCount(0);
  await other.context().close();
});

test('a page that was never published has nothing to discard', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Not live yet');
  await removeEmptyBlocks(page, id);
  await page.goto(`/sites/${id}/publish`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(discardSection(page)).toHaveCount(0);
  await expect(discardedSection(page)).toHaveCount(0);
});

// What changed (#1062): a line for each part of the draft that differs
// from the live version, with See it and Discard on each.

const whatChanged = (page: Page) => page.locator('[data-what-changed]');
/** The line of What changed that holds `words`. */
const changeLine = (page: Page, words: string) =>
  whatChanged(page).getByRole('listitem').filter({ hasText: words });
const discardLine = (page: Page, words: string) =>
  changeLine(page, words)
    .getByRole('button', { name: /^Discard/ })
    .click();
const PART_DISCARDED =
  'That change is discarded. The rest of your draft is as it was.';

/** Adds a Text section that says `words`, and waits for the save. */
async function addText(page: Page, id: string, words: string) {
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Add a section', exact: true })
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await page.getByRole('textbox', { name: /^Text/ }).fill(words);
  await saved(page);
}

/** Changes the footer's credits line, a part of the draft outside the editor. */
async function changeFooter(page: Page, id: string, credits: string) {
  await page.goto(`/sites/${id}/settings?open=footer#footer`);
  const footer = page.locator('[data-footer-settings]');
  await footer.getByLabel('Credits').fill(credits);
  await footer.getByRole('button', { name: 'Save footer' }).click();
  await expect(footer.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );
}

// Opening a Text section used to save it again 0.7 s later, so a Discard on
// a page opened meanwhile was refused as "Your draft changed".
test('opening a Text section to look at it leaves the draft as it was', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Only looking');
  await addText(page, id, 'Read, not changed');
  const read = () =>
    d1<{ block: string; at: string }>(
      `SELECT b.id AS block, s.draft_changed_at AS at FROM blocks b JOIN pages p ON p.id = b.page_id JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}' AND b.type = 'text-block'`
    );
  const before = read();
  expect(before).toHaveLength(1);

  const saves: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.headers()['next-action'])
      saves.push(request.url());
  });
  await page.goto(`/sites/${id}/edit?block=${before[0].block}`);
  await expect(page.getByRole('textbox', { name: /^Text/ })).toHaveText(
    'Read, not changed'
  );
  // Past the wait before a save goes out.
  await page.waitForTimeout(1500);
  expect(saves).toEqual([]);
  expect(read()).toEqual(before);
});

test('what may be hard to use is listed, opens its setting and never stops a publish (#734)', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Easy to use');
  await addText(page, id, 'Follow along');
  // Two pictures, one with no description, and a style that hides the outline.
  d1(
    `UPDATE blocks SET type = 'social-card', props = '${JSON.stringify({
      platform: 'instagram',
      handle: 'mia',
      tile: '2x2',
      customCss: 'a { outline: none }',
      pictures: [
        { src: `${APP}/icon-192.png`, alt: 'A blue mug' },
        { src: `${APP}/icon-192.png` },
      ],
    })}' WHERE type = 'text-block' AND page_id IN (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}')`
  );
  const list = page.locator('main [data-accessibility-list]').first();

  await page.goto(`/sites/${id}/publish`);
  await expect(list.locator('summary')).toHaveText(
    '2 things may be hard for some visitors to read or use'
  );
  // Reached and opened from the keyboard.
  await list.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(list.locator('[data-accessibility-note]')).toHaveCount(2);
  await expect(list).toContainText('Picture 2 has no description');
  await expect(list).toContainText('This hides the outline');
  await expectNoA11yViolations(page);

  // The link opens the setting itself, and the address forgets it.
  await list.getByRole('link', { name: /^Describe it/ }).click();
  await expect(page).toHaveURL(/\/edit\?block=[^&]+$/);
  const box = page
    .locator('[data-setting="pictures.1.alt"]')
    .getByRole('textbox');
  await expect(box).toBeFocused();
  await box.fill('Steam rising from the mug');
  await saved(page);
  // The editor's own list is up to date at once.
  await expect(list.locator('summary')).toHaveText(
    '1 thing may be hard for some visitors to read or use'
  );
  await expectNoA11yViolations(page);
});

test('What changed lists each part, and Discard puts back one and keeps the rest', async ({
  page,
  request,
}) => {
  // Many screens in a row: it runs at 20 to 30 s in CI, at the edge of the
  // 30 s default.
  test.setTimeout(60_000);
  await signInAs(page, newCreator());
  // A real change (the name), a test (a Text section) and the footer.
  const id = await changedSinceLive(page, request, 'Some of it');
  await addText(page, id, 'Only a test');
  await changeFooter(page, id, 'Photos by Ana');

  await page.goto(`/sites/${id}/publish`);
  await expect(whatChanged(page)).toContainText(
    'Your draft differs from version 1, the one visitors see, in these 3 parts.'
  );
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(3);
  await expect(changeLine(page, 'Profile')).toContainText('Some of it, edited');
  await expect(changeLine(page, 'Profile')).toContainText('Changed');
  await expect(changeLine(page, 'Only a test')).toContainText('Text');
  await expect(changeLine(page, 'Only a test')).toContainText('Added');
  await expect(changeLine(page, 'Footer')).toContainText('Changed');
  await expectNoA11yViolations(page);

  // See it opens that section in the editor.
  await changeLine(page, 'Only a test')
    .getByRole('link', { name: /^See it/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit\\?block=`));
  await expect(page.getByRole('textbox', { name: /^Text/ })).toHaveText(
    'Only a test'
  );

  // Discard the test alone: the name and the footer stay changed.
  await page.goto(`/sites/${id}/publish`);
  await discardLine(page, 'Only a test');
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(2);
  await expect(changeLine(page, 'Only a test')).toHaveCount(0);
  await expect(discardSection(page)).toContainText('1 section and the footer');
  await expect(discardedSection(page)).toContainText(
    'You discarded 1 section just now. That can be put back until the draft is changed again.'
  );
  await expectNoA11yViolations(page);
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Some of it, edited');
  await expect(page.locator('[data-editor-block="text-block"]')).toHaveCount(0);

  // Put back, the test section is in the draft again.
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are back in your draft.'
  );
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(3);
  await expect(discardedSection(page)).toHaveCount(0);
});

// The second half of the test above, with a page of its own, for the same
// reason as the discard tests: one test was as long as its time limit.
test('each part can be discarded in turn, down to the live version', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  // A real change (the name), a test (a Text section) and the footer.
  const id = await changedSinceLive(page, request, 'Some of it');
  await addText(page, id, 'Only a test');
  await changeFooter(page, id, 'Photos by Ana');
  await page.goto(`/sites/${id}/publish`);
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(3);
  await expect(discardedSection(page)).toHaveCount(0);

  // One line at a time, down to the live version.
  await discardLine(page, 'Footer');
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await expect(discardedSection(page)).toContainText(
    'You discarded the footer just now.'
  );
  await discardLine(page, 'Only a test');
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await expect(whatChanged(page)).toContainText('in this part.');
  await discardLine(page, 'Profile');
  await expect(page.getByRole('status').first()).toHaveText(
    'Your changes are discarded. Your draft is the live version again.'
  );
  await expect(whatChanged(page)).toHaveCount(0);
  await expect(discardSection(page)).toHaveCount(0);
  await expect(
    page.getByText('Nothing has changed since version 1.')
  ).toBeVisible();
  // Only the last one discarded can still come back.
  await expect(discardedSection(page)).toContainText(
    'You discarded 1 section just now.'
  );
  await page.goto(`/sites/${id}/edit`);
  await expect(page.getByLabel(NAME)).toHaveValue('Some of it');
});

test('a removed section comes back when its line is discarded', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Bring it back');
  await removeEmptyBlocks(page, id);
  await addText(page, id, 'Fresh bread every Saturday');
  await markPaid(request, id);
  await publish(page, id);

  await page.goto(`/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Text' }).click();
  await saved(page);
  await rename(page, id, 'Bring it back, renamed');

  await page.goto(`/sites/${id}/publish`);
  const removed = changeLine(page, 'Fresh bread every Saturday');
  await expect(removed).toContainText('Removed');
  // A section that's gone has nowhere to be seen.
  await expect(removed.getByRole('link')).toHaveCount(0);
  await discardLine(page, 'Fresh bread every Saturday');
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(1);

  await page.goto(`/sites/${id}/edit`);
  await expect(page.locator('[data-editor-block="text-block"]')).toHaveCount(1);
  await expect(page.getByLabel(NAME)).toHaveValue('Bring it back, renamed');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /^Text/ })).toHaveText(
    'Fresh bread every Saturday'
  );
});

test('a viewer sees what changed but can’t discard any of it', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Look only');
  await changeFooter(page, id, 'Photos by Ana');
  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, viewer);

  await other.goto(`/sites/${id}/publish`);
  await expect(whatChanged(other).getByRole('listitem')).toHaveCount(2);
  await expect(whatChanged(other).getByRole('button')).toHaveCount(0);
  await expect(whatChanged(other)).not.toContainText('Discard one');
  await expectNoA11yViolations(other);

  // Nor a way to put back what the owner discards.
  await page.goto(`/sites/${id}/publish`);
  await discardLine(page, 'Footer');
  await expect(discardedSection(page)).toBeVisible();
  await other.reload();
  await expect(whatChanged(other).getByRole('listitem')).toHaveCount(1);
  await expect(discardedSection(other)).toHaveCount(0);
  await other.context().close();
});

test('a line discarded after a teammate’s change discards nothing', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Shared list');
  await changeFooter(page, id, 'Photos by Ana');
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);

  // The owner's list is on screen while the editor changes the draft.
  await page.goto(`/sites/${id}/publish`);
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(2);
  await rename(other, id, 'Shared list, by the editor');
  await discardLine(page, 'Footer');
  await expect(page.getByRole('status').first()).toHaveText(
    'Your draft changed after you opened this page, so nothing was discarded. Look at what it holds now, then discard.'
  );
  await expect(changeLine(page, 'Footer')).toBeVisible();
  await expect(changeLine(page, 'Profile')).toContainText(
    'Shared list, by the editor'
  );

  // The list is the draft as it is now, so the same press goes through,
  // and the editor's change is untouched.
  await discardLine(page, 'Footer');
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await other.reload();
  await expect(other.getByLabel(NAME)).toHaveValue(
    'Shared list, by the editor'
  );

  // The editor sees who discarded what, and may put it back.
  await other.goto(`/sites/${id}/publish`);
  await expect(discardedSection(other)).toContainText(
    'Sam Rivera discarded the footer'
  );
  await other.getByRole('button', { name: 'Put the changes back' }).click();
  await expect(other.getByRole('status').first()).toHaveText(
    'Your changes are back in your draft.'
  );
  await expect(changeLine(other, 'Footer')).toBeVisible();
  await other.context().close();
});

test('two people who discard the same line at once: one does, the other had nothing left', async ({
  browser,
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Same line');
  await changeFooter(page, id, 'Photos by Ana');
  const editor = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: editor, role: 'editor' },
  });
  expect(added.ok()).toBe(true);
  const other = await (await browser.newContext()).newPage();
  await signInAs(other, editor);

  await Promise.all(
    [page, other].map(async (one) => {
      await one.goto(`/sites/${id}/publish`);
      await expect(changeLine(one, 'Footer')).toBeVisible();
    })
  );
  await Promise.all(
    [page, other].map(async (one) => {
      await discardLine(one, 'Footer');
      await one.waitForURL(/[?&]done=discard/);
    })
  );
  const said = await Promise.all(
    [page, other].map((one) => one.getByRole('status').first().textContent())
  );
  expect(said.sort()).toEqual([
    PART_DISCARDED,
    'That part already is as visitors see it, so nothing was discarded.',
  ]);
  // Both see the same draft: the name still changed, the footer live.
  for (const one of [page, other]) {
    await one.goto(`/sites/${id}/publish`);
    await expect(whatChanged(one).getByRole('listitem')).toHaveCount(1);
    await expect(changeLine(one, 'Profile')).toBeVisible();
  }
  await other.context().close();
});

test('a slow discard of one line is sent once, and one that never arrives changes nothing', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await changedSinceLive(page, request, 'Slow list');
  await changeFooter(page, id, 'Photos by Ana');
  await page.goto(`/sites/${id}/publish`);

  // The request never reaches the server: nothing is discarded.
  const isAction = (headers: Record<string, string>) =>
    Boolean(headers['next-action']);
  await page.route('**/*', (route) =>
    isAction(route.request().headers()) ? route.abort() : route.continue()
  );
  const lost = page.waitForEvent('requestfailed', (sent) =>
    isAction(sent.headers())
  );
  await discardLine(page, 'Footer');
  await lost;
  await page.unrouteAll({ behavior: 'wait' });
  await page.goto(`/sites/${id}/publish`);
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(2);
  await expect(discardedSection(page)).toHaveCount(0);

  // A slow answer: the button holds and says so, so a second press can't
  // send it again.
  await page.route('**/*', async (route) => {
    if (isAction(route.request().headers()))
      await new Promise((done) => setTimeout(done, 2_000));
    await route.continue();
  });
  await discardLine(page, 'Footer');
  const busy = changeLine(page, 'Footer').getByRole('button', {
    name: 'Discarding…',
  });
  await expect(busy).toBeDisabled();
  await busy.click({ force: true, timeout: 1_000 }).catch(() => {});
  await expect(page.getByRole('status').first()).toHaveText(PART_DISCARDED);
  await page.unrouteAll({ behavior: 'wait' });
  await expect(whatChanged(page).getByRole('listitem')).toHaveCount(1);
  await expect(changeLine(page, 'Profile')).toBeVisible();
});

// An example's made-up links and sample pictures (#583): Publish lists the
// sections that still hold them, and publishing still works.
test('a section still holding an example link is listed, and publishing still works', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Left from an example');
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);
  await addText(page, id, 'Book a call at https://example.com/book');

  await page.goto(`/sites/${id}/publish`);
  const leftovers = page.locator('[data-example-leftovers]');
  await expect(
    leftovers.getByRole('heading', { name: 'Still from an example' })
  ).toBeVisible();
  await expect(leftovers.locator('[data-row=example-leftover]')).toHaveCount(1);
  await expect(leftovers).toContainText(
    'It still links to a made-up example address.'
  );
  await expectNoA11yViolations(page);

  // Change opens that section in the editor.
  await leftovers.getByRole('link', { name: /^Change / }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit\\?block=`));

  // It's a warning, not a fix: the page still publishes.
  await publish(page, id);
  await expect(page.getByRole('status').first()).toBeVisible();
});

test('a picture from another site that can’t be copied is left out of the live page, and Publish says so', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const handle = newHandle();
  const id = await makeSite(page, 'Borrowed picture', handle);
  await removeEmptyBlocks(page, id);
  // A profile picture on a site nobody answers for: it can't be fetched.
  const outside = 'https://pictures.levuche-e2e-nowhere.net/me.jpg';
  d1(
    `UPDATE blocks SET props = json_set(props, '$.avatar', '${outside}') WHERE type = 'creator-header' AND page_id IN (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}')`
  );
  await markPaid(request, id);
  await publish(page, id);
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live. A picture from another site couldn’t be copied, so the live page leaves it out: upload it instead.'
  );
  // The section it was in is one press away (#1500).
  const missing = page.locator('[data-pictures-left-out]');
  await expect(missing.getByRole('listitem')).toHaveCount(1);
  await expect(
    missing.getByRole('link', { name: 'Change profile' })
  ).toHaveAttribute('href', new RegExp(`/sites/${id}/edit\\?block=`));
  // The draft keeps the address, so it's no change to discard.
  await expect(
    page.getByRole('button', { name: 'Discard changes' })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);
  // The live page asks nothing of that site; the draft keeps the address.
  const html = await (await request.get(`${SITES}/${handle}`)).text();
  expect(html).toContain('Borrowed picture');
  expect(html).not.toContain('levuche-e2e-nowhere');
  const [draft] = d1<{ props: string }>(
    `SELECT b.props FROM blocks b JOIN pages p ON p.id = b.page_id JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}' AND b.type = 'creator-header'`
  );
  expect(draft.props).toContain(outside);
});

test('on a site with several pages, Publish says which page a section is on and folds a long list (#1500)', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Many pages');
  await removeEmptyBlocks(page, id);
  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'pages' },
  });
  // Eight more pages, each with a section that still points at example.com,
  // and one of them with a picture that can't be copied.
  const titles = ['Shop', 'About', 'Classes', 'Music', 'Press', 'Tour', 'Help'];
  seedPages(id, [...titles, 'Photos']);
  const ofSite = `page_id IN (SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id WHERE s.workspace_id = '${id}'`;
  d1(
    `UPDATE blocks SET props = json_set(props, '$.detail', 'See https://example.com/more') WHERE type = 'section-heading' AND ${ofSite})`
  );
  d1(
    `UPDATE blocks SET type = 'site-image', props = '{"src":"https://pictures.levuche-e2e-nowhere.net/me.jpg","alt":"Me"}' WHERE ${ofSite} AND p.title = 'Photos')`
  );

  await page.goto(`/sites/${id}/publish`);
  const leftovers = page.locator('[data-example-leftovers]');
  const rows = leftovers.locator('[data-row=example-leftover]');
  await expect(rows).toHaveCount(titles.length);
  await expect(rows.filter({ visible: true })).toHaveCount(5);
  await expect(leftovers.getByText('Shop', { exact: true })).toBeVisible();
  await expect(
    leftovers.getByRole('link', { name: 'Change heading on About' })
  ).toBeVisible();
  await leftovers.getByText('Show 2 more').click();
  await expect(rows.filter({ visible: true })).toHaveCount(titles.length);
  await expectNoA11yViolations(page);

  await publish(page, id);
  await expect(page.getByRole('status').first()).toContainText(
    'the live page leaves it out'
  );
  const missing = page.locator('[data-pictures-left-out]');
  await expect(missing.getByText('Photos', { exact: true })).toBeVisible();
  const change = missing.getByRole('link', { name: /^Change .+ on Photos$/ });
  await expect(change).toBeVisible();
  await expectNoA11yViolations(page);
  await change.click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/edit\\?block=`));
  await expect(
    page.locator('[data-page-strip] [aria-current=page]')
  ).toContainText('Photos');
});
