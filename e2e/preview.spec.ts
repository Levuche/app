// Preview: the draft as visitors would see it, one press from the editor's
// top bar, the Publish sheet and Publish's buy step, turning the private
// preview link on when it's off and never asking for payment. And the
// private link draws the creator's own arrangement on each screen.
import { execFileSync } from 'node:child_process';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  newCreator,
  newHandle,
  setRole,
  signInAs,
  teamPage,
} from './live-page';

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

/** The page's private preview token, or null while the link is off. */
function previewToken(workspaceId: string): string | null {
  const out = execFileSync(
    'npx',
    [
      'wrangler',
      'd1',
      'execute',
      'DB',
      '--local',
      '--json',
      '--command',
      `SELECT preview_token AS token FROM sites WHERE workspace_id = '${workspaceId}'`,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  ).toString();
  const [{ results }] = JSON.parse(out) as [
    { results: { token: string | null }[] },
  ];
  return results[0]?.token ?? null;
}

async function makeSite(page: Page, name: string) {
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/brand\?start=1$/);
  return page.url().split('/sites/')[1].split('/')[0];
}

/** Presses `button` and answers the tab it opens. */
async function opened(page: Page, press: () => Promise<void>) {
  const [tab] = await Promise.all([
    page.context().waitForEvent('page'),
    press(),
  ]);
  await tab.waitForLoadState();
  return tab;
}

test('Preview beside Publish opens the draft in a new tab, turning the link on once', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Preview me');
  expect(previewToken(id)).toBeNull();
  await page.goto(`${APP}/sites/${id}/edit`);
  const preview = page.getByRole('button', {
    name: 'Preview (opens in a new tab)',
  });
  await expect(preview).toBeVisible();
  await expectNoA11yViolations(page);

  const tab = await opened(page, () => preview.click());
  const token = previewToken(id);
  expect(token).toMatch(/\S{20,}/);
  expect(tab.url()).toBe(`${APP}/draft/${token}`);
  await expect(tab.getByRole('note')).toContainText('before it');
  await expect(tab.getByText('Preview me').first()).toBeVisible();
  await tab.close();

  // Again: the same link, so one already shared keeps working.
  const again = await opened(page, () => preview.click());
  expect(again.url()).toBe(`${APP}/draft/${token}`);
  expect(previewToken(id)).toBe(token);
});

test('before paying, Publish offers the free preview first, in the sheet and on its screen', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Not bought yet');
  // Take the empty sections off, so the buy step is what Publish shows.
  await page.goto(`${APP}/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }

  await page.locator('[data-open-publish]').click();
  const sheet = page.locator('dialog[open]');
  await expect(
    sheet.getByRole('link', { name: 'Buy your page' })
  ).toBeVisible();
  const first = sheet.getByRole('button', { name: /^Preview your page first/ });
  const tab = await opened(page, () => first.click());
  expect(tab.url()).toMatch(/\/draft\/\S+$/);
  await tab.close();

  await page.goto(`${APP}/sites/${id}/publish`);
  const buy = page.locator('[data-buy]');
  await expect(buy).toContainText('Building and the preview link are free');
  const fromBuy = await opened(page, () =>
    buy.getByRole('button', { name: /^Preview your page first/ }).click()
  );
  expect(fromBuy.url()).toBe(`${APP}/draft/${previewToken(id)}`);
  await expectNoA11yViolations(page);
});

test('only someone who may publish can turn the preview on, and only from the app', async ({
  page,
  request,
}) => {
  const viewer = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [viewer]: 'viewer',
    [editor]: 'editor',
  });

  // From another site, even for the owner: refused, and nothing turned on.
  const crossSite = await page.request.post(`${APP}/sites/${id}/preview`, {
    headers: { Origin: 'https://elsewhere.example' },
    maxRedirects: 0,
  });
  expect(crossSite.status()).toBe(403);
  expect(previewToken(id)).toBeNull();

  // A viewer sees no Preview, and a post of theirs turns nothing on.
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(page.locator('[data-open-preview]')).toHaveCount(0);
  const refused = await page.request.post(`${APP}/sites/${id}/preview`, {
    headers: { Origin: APP },
    maxRedirects: 0,
  });
  expect(refused.status()).toBe(303);
  expect(refused.headers().location).toMatch(new RegExp(`/sites/${id}/edit$`));
  expect(previewToken(id)).toBeNull();

  // An editor may, as they may turn the link on in Settings.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/edit`);
  const tab = await opened(page, () =>
    page.getByRole('button', { name: 'Preview (opens in a new tab)' }).click()
  );
  expect(tab.url()).toBe(`${APP}/draft/${previewToken(id)}`);

  // Taken off the page, they can't.
  await setRole(request, id, editor, null);
  const gone = await page.request.post(`${APP}/sites/${id}/preview`, {
    headers: { Origin: APP },
    maxRedirects: 0,
  });
  expect(gone.status()).toBe(404);
});

test('the private preview link keeps the creator’s arrangement on each screen', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop', 'arranged on a computer');
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Arranged');
  await page.goto(`${APP}/sites/${id}/edit`);
  await page.getByRole('button', { name: 'Arrange', exact: true }).click();
  await page
    .getByRole('group', { name: 'Arrange for' })
    .getByRole('button', { name: 'Computer' })
    .click();
  const profile = page.locator(
    '[data-arrange-section][data-arrange-place^="Profile:"]'
  );
  const wide = Number(
    /(\d+) columns wide/.exec(
      (await profile.getAttribute('data-arrange-place'))!
    )![1]
  );
  await profile.focus();
  await page.keyboard.press('Shift+ArrowLeft');
  await expect(profile).toHaveAttribute(
    'data-arrange-place',
    new RegExp(`${wide - 1} columns wide`)
  );
  await expect(page.locator('[data-save]')).toHaveText('Saved');

  const tab = await opened(page, () =>
    page.getByRole('button', { name: 'Preview (opens in a new tab)' }).click()
  );
  await expect(
    tab.locator(`[style*="--grid-d-col:1 / span ${wide - 1};"]`)
  ).toHaveCount(1);
});
