import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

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
  // A new page opens on its brand step (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  await page.goto(page.url().replace(/\/brand\?start=1$/, ''));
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
  await expect(buy).toContainText('$9.00, paid once');
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Leaving the checkout comes back with nothing bought.
  await page.getByRole('button', { name: 'Buy for $9.00' }).click();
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

  await page.getByRole('button', { name: 'Buy for $9.00' }).click();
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
  await page.getByRole('button', { name: 'Go back to version 1' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live again.'
  );
  await expect(page.locator('[data-version="1"]')).toContainText('Live');
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-live-version]')).toContainText(
    'Version 1, published'
  );
});

test('the private preview link shows the draft until it is turned off', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const handle = newHandle();
  const id = await makeSite(page, 'Sneak peek', handle);
  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  const link = page.getByRole('link', { name: /\/draft\// });
  const url = (await link.getAttribute('href')) ?? '';
  expect(url).toMatch(/\/draft\/[0-9a-z]{64}$/);

  // Anyone with the link, signed in or not, sees the draft.
  const visitor = await (await browser.newContext()).newPage();
  const response = await visitor.goto(url);
  expect(response?.status()).toBe(200);
  expect((await response?.allHeaders())?.['x-robots-tag']).toContain('noindex');
  await expect(
    visitor.getByText(`A preview of ${handle}.levuche.page`)
  ).toBeVisible();
  await expect(visitor.locator('[data-block="creator-header"]')).toContainText(
    'Sneak peek'
  );
  await expectNoA11yViolations(visitor);

  await page.getByRole('button', { name: 'Turn off the private link' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Your private link is off.'
  );
  expect((await visitor.goto(url))?.status()).toBe(404);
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
