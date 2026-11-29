import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';

// Sharing and search on the overview (#7), against the stand-in Buildbase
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
  await page.getByLabel('Site name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the site' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

const sharing = (page: Page) =>
  page.getByRole('region', { name: 'Sharing and search' });

test('a creator sets the title, description and link tags, and hides the page from search', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await makeSite(page, 'Share me');
  const card = sharing(page);

  // The picture is drawn from the profile, and the title falls back to it.
  await expect(card.locator('[data-share-preview]')).toContainText('Share me');
  await expect(card.getByLabel('Title')).toHaveAttribute(
    'placeholder',
    'Share me'
  );
  await expect(card.getByLabel('Tag links to other sites')).not.toBeChecked();
  await expectNoA11yViolations(page);

  await card.getByLabel('Title').fill('Share me: packs and guides');
  await card.getByLabel('Description').fill('Prompt packs for makers.');
  await card.getByLabel('Tag links to other sites').check();
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card.locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );

  await page.reload();
  await expect(card.getByLabel('Title')).toHaveValue(
    'Share me: packs and guides'
  );
  await expect(card.getByLabel('Description')).toHaveValue(
    'Prompt packs for makers.'
  );
  await expect(card.getByLabel('Tag links to other sites')).toBeChecked();

  // Hiding from search applies at once, and can be undone.
  await expect(card.locator('[data-search-state]')).toContainText(
    'Search engines can list your page.'
  );
  await card.getByRole('button', { name: 'Hide from search' }).click();
  await expect(card.locator('[data-search-status]')).toHaveText(
    'Your page now asks search engines not to list it.'
  );
  await expect(card.locator('[data-search-state]')).toContainText('Hidden');
  await card.getByRole('button', { name: 'Show in search' }).click();
  await expect(card.locator('[data-search-status]')).toHaveText(
    'Search engines can list your page again.'
  );
  await expect(
    card.getByRole('button', { name: 'Hide from search' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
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
  await page.goto(`/sites/${id}`);
  const card = sharing(page);
  await expect(card.getByLabel('Title')).toBeDisabled();
  await expect(card.getByLabel('Tag links to other sites')).toBeDisabled();
  await expect(card.getByRole('button')).toHaveCount(0);
});
