import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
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
  await page.getByLabel('Site name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the site' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  return page.url().split('/sites/')[1];
}

const policies = (page: Page) =>
  page.getByRole('region', { name: 'Your policies' });

test('a creator links their policies, and fixes a link that isn’t https', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Fine print');

  await expect(policies(page).locator('[data-policies]')).toContainText(
    'Link to your Privacy policy'
  );
  await policies(page).getByRole('link', { name: 'Add policies' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/policies$`));
  await expect(
    page.getByRole('heading', { name: 'Your policies', level: 1 })
  ).toBeVisible();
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

  // The overview says which policies the page links to.
  await page.goto(`/sites/${id}`);
  await expect(policies(page).locator('[data-policies]')).toHaveText(
    'Your page links to your Privacy policy and Terms.'
  );
  await expect(
    policies(page).getByRole('link', { name: 'Change policies' })
  ).toBeVisible();

  // Emptying a box takes that link off.
  await page.goto(`/sites/${id}/policies`);
  await form.getByLabel('Terms').fill('');
  await form.getByRole('button', { name: 'Save links' }).click();
  await expect(form.getByRole('status')).toHaveText(/^Saved\./);
  await page.goto(`/sites/${id}`);
  await expect(policies(page).locator('[data-policies]')).toHaveText(
    'Your page links to your Privacy policy.'
  );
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

  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Turn on a preview link' }).click();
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
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Turn on a preview link' }).click();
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
  await page.goto(`/sites/${id}`);
  await policies(page).getByRole('link', { name: 'See policies' }).click();
  await expect(
    page.getByText('You can look at this site, but not change it.')
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'https://look.example/terms' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save links' })).toHaveCount(0);
  await expectNoA11yViolations(page);
});
