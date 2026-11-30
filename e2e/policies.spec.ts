import { randomUUID } from 'node:crypto';
import {
  type APIRequestContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// A creator's own policy links (#10) against the stand-in Buildbase server
// and a local D1 database: skipped on a deployed preview.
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
  // A new page opens in the editor (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit$/);
  await page.goto(page.url().replace(/\/edit$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

// The Your policies row in Settings, which says what it's set to.
const policies = (page: Page) =>
  page.locator('[data-setting-row="policies"] summary');

test('a creator links their policies, and fixes a link that isn’t https', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Fine print');

  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('None yet');
  await policies(page).click();
  await expectNoA11yViolations(page);

  const form = page.getByRole('form', { name: 'Your policy links' });
  const privacy = form.getByLabel('Privacy policy');
  await privacy.fill('http://fine.example/privacy');
  await form.getByLabel('Terms').fill('https://fine.example/terms');
  await form.getByRole('button', { name: 'Save links' }).click();

  // Nothing is saved while a link needs fixing, and what was typed stays.
  await expect(form.getByRole('alert')).toHaveText(
    'Nothing was saved. Fix the links marked below.'
  );
  await expect(privacy).toHaveAttribute('aria-invalid', 'true');
  await expect(form.locator('[data-legal-error="privacy"]')).toContainText(
    'starting with https://'
  );
  await expect(form.getByLabel('Terms')).toHaveValue(
    'https://fine.example/terms'
  );
  await expectNoA11yViolations(page);

  await privacy.fill('https://fine.example/privacy');
  await form.getByRole('button', { name: 'Save links' }).click();
  await expect(form.getByRole('status')).toHaveText(
    'Saved. Your page shows these links once you publish.'
  );
  await expect(privacy).not.toHaveAttribute('aria-invalid', 'true');

  // The row says which policies the page links to.
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy and Terms linked');

  // Emptying a box takes that link off.
  await page.goto(`/sites/${id}/policies`);
  await form.getByLabel('Terms').fill('');
  await form.getByRole('button', { name: 'Save links' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy linked');
});

test('the page’s foot lists the creator’s policies first, then Levuche’s', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Footnotes');
  await page.goto(`/sites/${id}/policies`);
  const form = page.getByRole('form', { name: 'Your policy links' });
  await form.getByLabel('Legal notice').fill('https://foot.example/imprint');
  await form.getByLabel('Privacy policy').fill('https://foot.example/privacy');
  await form.getByLabel('Refund policy').fill('https://foot.example/refunds');
  await form.getByRole('button', { name: 'Save links' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/draft\// })
      .getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const footer = visitor.locator('[data-block="creator-footer"]');
  await expect(footer).toBeVisible();

  // The creator's own, in a fixed order, whatever order they were typed in.
  const own = footer.getByRole('navigation', { name: 'Site policies' });
  await expect(own.getByRole('link')).toHaveText([
    'Privacy policy',
    'Refund policy',
    'Legal notice',
  ]);
  await expect(
    own.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', 'https://foot.example/privacy');

  // Then Levuche's, in small print beside the credit line.
  for (const [name, href] of [
    ['Made with Levuche', 'https://levuche.com'],
    ['Levuche Terms', 'https://levuche.com/terms'],
    ['Levuche Privacy', 'https://levuche.com/privacy'],
    ['Cookie policy', 'https://levuche.com/cookies'],
  ])
    await expect(
      footer.getByRole('link', { name, exact: true })
    ).toHaveAttribute('href', href);
  const names = await footer.getByRole('link').allTextContents();
  expect(names.indexOf('Legal notice')).toBeLessThan(
    names.indexOf('Levuche Terms')
  );

  // Nothing scrolls sideways, and the foot passes the accessibility checks.
  expect(
    await visitor.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await expectNoA11yViolations(visitor);
});

test('a page with no policies of its own still carries Levuche’s', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Bare foot');
  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/draft\// })
      .getAttribute('href')) ?? '';

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const footer = visitor.locator('[data-block="creator-footer"]');
  await expect(
    footer.getByRole('navigation', { name: 'Site policies' }).getByRole('link')
  ).toHaveCount(0);
  await expect(
    footer.getByRole('link', { name: 'Levuche Terms', exact: true })
  ).toBeVisible();
  await expect(
    footer.getByRole('link', { name: 'Cookie policy', exact: true })
  ).toBeVisible();
});

test('a viewer sees the policies but cannot change them', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Look only');
  await page.goto(`/sites/${id}/policies`);
  const form = page.getByRole('form', { name: 'Your policy links' });
  await form.getByLabel('Terms').fill('https://look.example/terms');
  await form.getByRole('button', { name: 'Save links' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Terms linked');
  await policies(page).click();
  await expect(
    page.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'https://look.example/terms' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save links' })).toHaveCount(0);
  await expectNoA11yViolations(page);
});

test('a creator writes a policy, publishes a version and starts the next', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Written down');

  await page.goto(`/sites/${id}/settings?open=policies`);
  await page.getByRole('link', { name: 'New policy' }).click();
  await expect(
    page.getByRole('heading', { name: 'New policy', level: 1 })
  ).toBeVisible();
  await expect(
    page.getByRole('radio', { name: /^Privacy policy/ })
  ).toBeChecked();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Start writing' }).click();

  // It starts as a draft with headings and hints, never legal wording.
  await expect(page).toHaveURL(/\/policies\/[^/?]+\?done=created$/);
  await expect(
    page.getByRole('heading', { name: 'Privacy policy', level: 1 })
  ).toBeVisible();
  await expect(
    page.getByText('This is a starting point, not legal advice.')
  ).toBeVisible();
  const form = page.getByRole('form', { name: 'Your policy' });
  await expect(form.getByLabel('Address')).toHaveValue('privacy');
  const text = form.getByLabel('Text', { exact: true });
  await expect(text).toHaveValue(/^## Who runs this page\n/);
  await expectNoA11yViolations(page);

  // The buttons type the format's marks, and the draft saves by itself.
  await text.evaluate((box: HTMLTextAreaElement) => {
    box.focus();
    box.setSelectionRange(3, 7);
  });
  await form.getByRole('button', { name: 'Bold' }).click();
  await expect(text).toHaveValue(/^## \*\*Who\*\* runs this page\n/);
  await expect(form.getByRole('status')).toHaveText('Saved');
  // Saving leaves what was typed in the box.
  await expect(text).toHaveValue(/^## \*\*Who\*\* runs this page\n/);

  // An address it can't have isn't saved, and says why.
  await form.getByLabel('Address').fill('Not OK!');
  await form.getByRole('button', { name: 'Save draft' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'Not saved yet. Fix what’s marked below.'
  );
  await expect(form.locator('[data-policy-error="slug"]')).toContainText(
    'small letters'
  );
  await form.getByLabel('Address').fill('my-privacy');

  // Publishing asks for a note, then freezes it as version 1.
  await form.getByRole('button', { name: 'Publish this version' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish version 1?' });
  await expect(dialog).toBeVisible();
  await expectNoA11yViolations(page);
  await dialog.getByLabel('What changed (optional)').fill('First go');
  await dialog.getByRole('button', { name: 'Publish version 1' }).click();
  await expect(page).toHaveURL(/\?done=published$/);
  await expect(
    page.getByRole('heading', { name: 'Version 1', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-policy-text]')).toContainText(
    '## **Who** runs this page'
  );
  await expect(page.getByText(/by you: First go/).first()).toBeVisible();
  await expect(page.getByRole('form', { name: 'Your policy' })).toHaveCount(0);

  // A new version starts from it, and can be thrown away again.
  await page.getByRole('button', { name: 'Start a new version' }).click();
  await expect(page).toHaveURL(/\?done=started$/);
  await expect(form.getByLabel('Text', { exact: true })).toHaveValue(
    /^## \*\*Who\*\*/
  );
  await expect(
    form.getByRole('button', { name: 'Publish this version' })
  ).toBeVisible();
  await page.getByRole('button', { name: 'Throw away this draft' }).click();
  await expect(page).toHaveURL(/\?done=discarded$/);
  await expect(
    page.getByRole('heading', { name: 'Version 1', level: 2 })
  ).toBeVisible();

  // Settings lists it, with where it stands.
  await page.goto(`/sites/${id}/settings`);
  await expect(policies(page)).toContainText('Privacy policy');
  await policies(page).click();
  const listed = page.locator('[data-policies] li');
  await expect(listed).toHaveCount(1);
  await expect(listed).toContainText('.levuche.page/my-privacy');
  await expect(listed).toContainText('Not on your page yet');
  await expect(listed).toContainText('Version 1, published');
  await expectNoA11yViolations(page);

  // A second Privacy policy isn't offered; anything else is.
  await page.getByRole('link', { name: 'New policy' }).click();
  await expect(
    page.getByRole('radio', { name: /^Privacy policy/ })
  ).toHaveCount(0);
  await page
    .getByLabel('Title for something else')
    .fill('Shipping and returns');
  await expect(
    page.getByRole('radio', { name: /^Something else/ })
  ).toBeChecked();
  await page.getByRole('button', { name: 'Start writing' }).click();
  await expect(page).toHaveURL(/\?done=created$/);
  await expect(
    page.getByRole('form', { name: 'Your policy' }).getByLabel('Address')
  ).toHaveValue('shipping-and-returns');

  // Removing it takes it off the list.
  await page
    .getByRole('button', { name: 'Remove Shipping and returns' })
    .click();
  await expect(page).toHaveURL(/\/settings\?open=policies&done=policy-removed/);
  await expect(page.getByText('The policy is removed.')).toBeVisible();
  await expect(page.locator('[data-policies] li')).toHaveCount(1);

  // Home's first steps count a written policy as well as a link.
  await page.goto(`/sites/${id}`);
  await expect(
    page
      .getByRole('region', { name: 'Get your page out' })
      .getByText('Write or link your policies, done')
  ).toBeVisible();
});

test('a viewer reads a written policy but cannot change it', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Read only policy');
  await page.goto(`/sites/${id}/policies/new`);
  await page.getByRole('radio', { name: /^Terms/ }).check();
  await page.getByRole('button', { name: 'Start writing' }).click();
  await expect(page).toHaveURL(/\?done=created$/);
  const policy = page.url().split('?')[0];

  const viewer = newCreator();
  const added = await request.post(`${MOCK}/e2e/members`, {
    data: { workspaceId: id, session: viewer, role: 'viewer' },
  });
  expect(added.ok()).toBe(true);
  await signInAs(page, viewer);
  await page.goto(policy);
  await expect(
    page.getByRole('heading', { name: 'Draft', level: 2 })
  ).toBeVisible();
  await expect(page.locator('[data-policy-text]')).toContainText(
    '## What I sell'
  );
  await expect(page.getByRole('form', { name: 'Your policy' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remove/ })).toHaveCount(0);
  await page.goto(`/sites/${id}/settings?open=policies`);
  await expect(page.getByRole('link', { name: 'New policy' })).toHaveCount(0);
  await page.goto(`/sites/${id}/policies/new`);
  await expect(
    page.getByText('You can look at this page, but not change it.')
  ).toBeVisible();
});

/** Takes the empty social icons and links off, so the page can publish. */
async function removeEmptyBlocks(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
}

/** Marks the site bought (#19) in the stand-in Buildbase, without paying. */
async function markPaid(request: APIRequestContext, id: string) {
  const paid = await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id },
  });
  expect(paid.ok()).toBe(true);
}

/** Starts a policy of `kind`, and publishes its first version if asked. */
async function newPolicy(page: Page, id: string, kind: RegExp, publish = true) {
  await page.goto(`/sites/${id}/policies/new`);
  await page.getByRole('radio', { name: kind }).check();
  await page.getByRole('button', { name: 'Start writing' }).click();
  await expect(page).toHaveURL(/\?done=created$/);
  const address = page.url().split('?')[0];
  if (publish) {
    await page.getByRole('button', { name: 'Publish this version' }).click();
    await page
      .getByRole('dialog', { name: 'Publish version 1?' })
      .getByRole('button', { name: 'Publish version 1' })
      .click();
    await expect(page).toHaveURL(/\?done=published$/);
  }
  return address;
}

test('a page publish takes the ticked policies, and one can go on the live page now', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Pinned policies');
  const terms = await newPolicy(page, id, /^Terms/);
  await newPolicy(page, id, /^Refund policy/, false);
  await removeEmptyBlocks(page, id);
  await markPaid(request, id);

  // Publish lists each policy at its newest version, ticked; a draft can't go.
  await page.goto(`/sites/${id}/publish`);
  const pins = page.locator('[data-policy-pins]');
  await expect(
    pins.getByRole('checkbox', { name: /^Terms, version 1/ })
  ).toBeChecked();
  await expect(pins.locator('[data-policy-draft]')).toContainText(
    'Refund policy: not included, publish it first.'
  );
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.waitForURL(/[?&]done=published-1/);

  // With the page live, a new version can go on it now, or wait.
  await page.goto(terms);
  await expect(page.getByText('Your live page shows version 1.')).toBeVisible();
  await page.getByRole('button', { name: 'Start a new version' }).click();
  await expect(page).toHaveURL(/\?done=started$/);
  await page.getByRole('button', { name: 'Publish this version' }).click();
  const dialog = page.getByRole('dialog', { name: 'Publish version 2?' });
  await expect(
    dialog.getByRole('button', { name: 'Put it on my live page now' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await dialog
    .getByRole('button', { name: 'Wait for my next page publish' })
    .click();
  await expect(page).toHaveURL(/\?done=published$/);
  await expect(page.getByText('Your live page shows version 1.')).toBeVisible();
  await page
    .getByRole('button', { name: 'Put it on my live page now' })
    .click();
  await expect(page).toHaveURL(/\?done=on-page-now$/);
  await expect(page.getByText('Your live page shows version 2.')).toBeVisible();

  // Each page version keeps the policies it showed.
  await page.goto(`/sites/${id}/settings?open=versions#versions`);
  await expect(
    page.locator('[data-version="2"] [data-version-policies]')
  ).toHaveText('Policies: Terms, version 2');
  await expect(
    page.locator('[data-version="1"] [data-version-policies]')
  ).toHaveText('Policies: Terms, version 1');

  // Taking it off the live page now leaves the next publish to put it back.
  await page.goto(terms);
  await page
    .getByRole('button', { name: 'Take it off my live page now' })
    .click();
  await expect(page).toHaveURL(/\?done=off-page-now$/);
  await expect(page.getByText('Not on your page yet.')).toBeVisible();
  await page.goto(`/sites/${id}/publish`);
  await expect(
    page.locator('[data-policy-pins]').getByRole('checkbox', {
      name: 'Terms, version 2 (new on your page)',
    })
  ).toBeChecked();
});

test('the private link shows each written policy on its own page, drafts marked', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Rules of the house');

  // A Privacy policy, still a draft, and a link for Terms.
  await page.goto(`/sites/${id}/settings?open=policies`);
  await page.getByRole('link', { name: 'New policy' }).click();
  await page.getByRole('button', { name: 'Start writing' }).click();
  await expect(page).toHaveURL(/\?done=created$/);
  await page.goto(`/sites/${id}/policies`);
  const links = page.getByRole('form', { name: 'Your policy links' });
  await links.getByLabel('Terms').fill('https://house.example/terms');
  await links
    .getByLabel('Privacy policy')
    .fill('https://house.example/privacy');
  await links.getByRole('button', { name: 'Save links' }).click();
  await expect(links.getByRole('status')).toHaveText(/^Saved\./);

  await page.goto(`/sites/${id}/settings?open=private`);
  await page.getByRole('button', { name: 'Turn on a private link' }).click();
  const url =
    (await page
      .getByRole('link', { name: /\/draft\// })
      .getAttribute('href')) ?? '';

  // The written Privacy policy takes the linked one's place in the foot.
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(url);
  const own = visitor
    .locator('[data-block="creator-footer"]')
    .getByRole('navigation', { name: 'Site policies' });
  await expect(own.getByRole('link')).toHaveText(['Privacy policy', 'Terms']);
  const draftPath = new URL(url).pathname;
  await expect(
    own.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', `${draftPath}/privacy`);

  // Its page: the draft note, the title, and the way back.
  await own.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(visitor).toHaveURL(new RegExp(`${draftPath}/privacy$`));
  await expect(visitor.locator('[data-policy-draft-note]')).toBeVisible();
  await expect(
    visitor.getByRole('heading', { name: 'Privacy policy', level: 1 })
  ).toBeVisible();
  await expect(
    visitor.getByRole('heading', { name: 'Who runs this page', level: 2 })
  ).toBeVisible();
  await expectNoA11yViolations(visitor);
  await visitor
    .getByRole('link', { name: 'Back to Rules of the house' })
    .click();
  await expect(visitor).toHaveURL(new RegExp(`${draftPath}$`));

  // An address no policy has is not found.
  const missing = await visitor.goto(`${url}/no-such-policy`);
  expect(missing?.status()).toBe(404);
});
