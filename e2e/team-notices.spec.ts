import {
  type APIRequestContext,
  type Browser,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { APP, MOCK, newCreator, signInAs, teamPage } from './live-page';

// What a page's team hears about in the bell when a teammate changes what
// visitors see (src/lib/team-notices.ts), against the stand-in Buildbase
// server, where every creator is "Sam Rivera". Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const bell = (page: Page) => page.locator('[data-notification-bell]');
const panel = (page: Page) => page.locator('[data-notification-panel]');

async function asSomeoneElse(browser: Browser, session: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAs(page, session);
  return page;
}

/** Waits for the notices, which go out after the answer, then opens them. */
async function opened(page: Page, id: string, unread: number) {
  await expect(async () => {
    await page.goto(`${APP}/sites/${id}`);
    await expect(bell(page)).toHaveAccessibleName(
      `Notifications, ${unread} unread`,
      { timeout: 2_000 }
    );
  }).toPass();
  await bell(page).click();
  await expect(panel(page)).toBeVisible();
}

const buy = async (request: APIRequestContext, id: string) =>
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);

test('the team hears who published and who took the page offline, but not whoever did it', async ({
  page,
  browser,
  request,
}) => {
  test.slow();
  const owner = newCreator();
  const editor = newCreator();
  const viewer = newCreator();
  const id = await teamPage(page, request, owner, {
    [editor]: 'editor',
    [viewer]: 'viewer',
  });
  await page.goto(`${APP}/sites/${id}/edit`);
  // As draftPage does: empty sections would hold the publish back.
  for (const block of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: block, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${block}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  await buy(request, id);

  // An editor may publish. The owner and the viewer hear about it.
  const theirs = await asSomeoneElse(browser, editor);
  await theirs.goto(`${APP}/sites/${id}/publish`);
  await theirs.getByLabel(/^Note/).fill('New summer menu');
  await theirs.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(theirs.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  await opened(page, id, 1);
  await expect(
    panel(page).getByText('Sam Rivera published Team page', { exact: true })
  ).toBeVisible();
  await expect(panel(page)).toContainText('What changed: New summer menu');

  // The owner takes it offline: the editor and the viewer hear that.
  await page.goto(`${APP}/sites/${id}/settings?open=visibility#visibility`);
  await page.getByRole('button', { name: 'Take your page down' }).click();
  const viewers = await asSomeoneElse(browser, viewer);
  await opened(viewers, id, 2);
  await expect(panel(viewers).getByRole('listitem')).toHaveCount(2);
  const offline = panel(viewers).getByText(
    'Sam Rivera took Team page offline',
    { exact: true }
  );
  await offline.click();
  await expect(viewers).toHaveURL(`${APP}/sites/${id}`);

  // Each heard only what the other did.
  await opened(theirs, id, 1);
  await expect(panel(theirs).getByRole('listitem')).toHaveCount(1);
  await expect(panel(theirs)).toContainText('took Team page offline');
  await opened(page, id, 1);
  await expect(panel(page).getByRole('listitem')).toHaveCount(1);
});
