// The Preview screen (/sites/<id>/view, src/lib/page-view.ts): the draft,
// the live version and each earlier one, drawn as visitors would see them
// on a phone, tablet or computer, for the page's team only. The last ten
// and the live one can be opened; older ones stay listed, their pictures
// cleared. Go back to this version is there for those who may publish. The
// page is drawn in a sandboxed frame only the app may frame.
import { execFileSync } from 'node:child_process';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  livePage,
  newCreator,
  setRole,
  signInAs,
  SITES,
} from './live-page';

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, the sites Worker and a local database.'
);

/** Runs SQL on the local database the app and the Worker share. */
function sql<T>(command: string): T[] {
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
      command,
    ],
    { env: { ...process.env, CI: '1' }, stdio: 'pipe' }
  ).toString();
  return (JSON.parse(out) as [{ results: T[] }])[0].results;
}

/** Renames the page in its draft: its first section's name. */
function rename(workspaceId: string, name: string) {
  sql(
    `UPDATE blocks SET props = json_set(props, '$.name', '${name}')
     WHERE id = (SELECT b.id FROM blocks b JOIN pages p ON p.id = b.page_id
       JOIN sites s ON s.id = p.site_id
       WHERE s.workspace_id = '${workspaceId}' AND p.path = ''
       ORDER BY b.position LIMIT 1)`
  );
}

/** Picks what to look at: in the list from 1024 px, else the select. */
async function pick(page: Page, value: 'draft' | number) {
  const list = page.locator('[data-view-picker]');
  if (await list.isVisible())
    await list.locator(`[data-view-pick="${value}"]`).click();
  else
    await page.getByLabel('Show', { exact: true }).selectOption(String(value));
  await expect(page.locator('[data-view-shown]')).toHaveAttribute(
    'data-view-shown',
    String(value)
  );
}

const frame = (page: Page) => page.frameLocator('[data-view-frame]');

test('the Preview screen shows the draft and each version, and goes back to one', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'First look');
  rename(id, 'Second look');
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  rename(id, 'Third draft');

  // From Publish: the draft, as visitors would see it once published.
  // Publish's look at the page shows from 1280 px; else go straight there.
  const fromPublish = page.locator('[data-publish-view]');
  if (await fromPublish.isVisible()) await fromPublish.click();
  else await page.goto(`${APP}/sites/${id}/view`);
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/view$`));
  await expect(page.locator('[data-view-shown]')).toHaveAttribute(
    'data-view-shown',
    'draft'
  );
  await expect(
    page.getByRole('heading', { name: 'Your draft', level: 2 })
  ).toBeVisible();
  await expect(
    frame(page).getByRole('heading', { name: 'Third draft' })
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Publish', exact: true })
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // The live version, and an earlier one, each as it went out.
  await pick(page, 2);
  await expect(page.locator('#view-shown')).toHaveText(/^Version 2\s*Live$/);
  await expect(
    frame(page).getByRole('heading', { name: 'Second look' })
  ).toBeVisible();
  await expect(page.locator('[data-view-go-back]')).toHaveCount(0);
  await pick(page, 1);
  await expect(page).toHaveURL(/\?show=1$/);
  await expect(
    frame(page).getByRole('heading', { name: 'First look' })
  ).toBeVisible();
  await expect(page.getByText(/^Published by you,/)).toBeVisible();

  // A computer's width, kept when another version is picked.
  await page.getByRole('button', { name: 'Computer' }).click();
  await expect(page).toHaveURL(/show=1&screen=desktop$/);
  await expect(page.locator('[data-view-frame]')).toHaveCSS('width', '1200px');
  await pick(page, 2);
  await expect(page).toHaveURL(/show=2&screen=desktop$/);
  await pick(page, 1);
  await expectNoA11yViolations(page);
  // Nothing scrolls sideways, whatever the frame's width.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);

  // Go back to this version: it's live again, and the screen stays on it.
  await page.locator('[data-view-go-back]').click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live again.'
  );
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/view\\?show=1&`));
  await expect(page.locator('#view-shown')).toHaveText(/^Version 1\s*Live$/);
  await page.goto(`${SITES}/${handle}`);
  await expect(page.getByRole('heading', { name: 'First look' })).toBeVisible();
});

test('the frame has an origin of its own, sends no form, and only the app may frame it', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Framed');
  await page.goto(`${APP}/sites/${id}/view?show=live`);
  await expect(
    frame(page).getByRole('heading', { name: 'Framed' })
  ).toBeVisible();
  const inside = page.frames().find((one) => one.url().includes('/view/'));
  expect(await inside?.evaluate(() => window.origin)).toBe('null');
  for (const path of ['draft', '1', 'live']) {
    const answer = await page.request.get(`${APP}/view/${id}/${path}`);
    expect(answer.status(), path).toBe(200);
    const headers = answer.headers();
    expect(headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(headers['cache-control']).toContain('no-store');
    expect(headers['referrer-policy']).toBe('no-referrer');
    expect(headers['x-robots-tag']).toContain('noindex');
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toContain(
      'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox'
    );
    expect(csp).not.toMatch(/allow-same-origin|allow-forms/);
    expect(csp).toContain("frame-ancestors 'self'");
  }
  // The screen around it is the app's own.
  const screen = await page.request.get(`${APP}/sites/${id}/view`);
  expect(screen.headers()['x-frame-options']).toBe('DENY');
  // Something that isn't a version is not found.
  for (const path of ['v1', '0', '2', 'draft/a/b'])
    expect(
      (await page.request.get(`${APP}/view/${id}/${path}`)).status(),
      path
    ).toBe(404);
});

test('a viewer looks, without going back; someone off the page sees nothing', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const viewer = newCreator();
  const stranger = newCreator();
  await signInAs(page, owner);
  const { id } = await livePage(page, request, 'Team look');
  rename(id, 'Team draft');
  await page.goto(`${APP}/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 2 is live.'
  );
  await setRole(request, id, viewer, 'viewer');

  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/view?show=1`);
  await expect(
    frame(page).getByRole('heading', { name: 'Team look' })
  ).toBeVisible();
  await expect(page.locator('[data-view-go-back]')).toHaveCount(0);
  await pick(page, 'draft');
  await expect(
    page.getByRole('link', { name: 'Edit', exact: true })
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Publish', exact: true })
  ).toHaveCount(0);
  // From Settings: Look at it, on each version that keeps its pictures.
  await page.goto(`${APP}/sites/${id}/settings?open=versions`);
  await page.locator('[data-view-version="1"]').click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/view\\?show=1$`));

  await signInAs(page, stranger);
  expect((await page.goto(`${APP}/sites/${id}/view`))?.status()).toBe(404);
  expect((await page.goto(`${APP}/view/${id}/draft`))?.status()).toBe(404);
  expect((await page.goto(`${APP}/view/${id}/1`))?.status()).toBe(404);
});

test('a version past the last ten stays listed, but its pictures are cleared', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Old look');
  // Eleven more versions after the first, the newest live.
  sql(
    `WITH RECURSIVE n(x) AS (SELECT 2 UNION ALL SELECT x + 1 FROM n WHERE x < 12)
     INSERT INTO versions (site_id, number, snapshot, note, published_by,
       published_at, ui_version)
     SELECT v.site_id, n.x, v.snapshot, 'Again', v.published_by,
       v.published_at, v.ui_version
     FROM versions v JOIN sites s ON s.id = v.site_id, n
     WHERE s.workspace_id = '${id}' AND v.number = 1`
  );
  sql(`UPDATE sites SET live_version = 12 WHERE workspace_id = '${id}'`);

  await page.goto(`${APP}/sites/${id}/view?show=1`);
  await expect(page.locator('[data-view-none]')).toContainText(
    'pictures were cleared'
  );
  await expect(page.locator('[data-view-frame]')).toHaveCount(0);
  await expect(page.locator('[data-view-go-back]')).toHaveCount(0);
  const list = page.locator('[data-view-picker]');
  if (await list.isVisible())
    await expect(
      list.locator('[data-view-pick="1"][data-view-too-old]')
    ).toHaveCount(1);
  else
    await expect(
      page.getByLabel('Show', { exact: true }).locator('option[value="1"]')
    ).toBeDisabled();
  expect((await page.request.get(`${APP}/view/${id}/1`)).status()).toBe(404);
  // The oldest of the last ten still opens.
  await page.goto(`${APP}/sites/${id}/view?show=3`);
  await expect(
    frame(page).getByRole('heading', { name: 'Old look' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
});
