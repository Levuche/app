// Preview: the draft as visitors would see it, one press from the editor's
// top bar, the Publish sheet and Publish's buy step, never asking for
// payment. It opens a preview link on the sites Worker
// (<sites>/preview/<handle>/<code>), making one for a day when none is
// working. Settings makes them for a day or a week, and ends them; a new
// one ends the one before. A preview is marked "Preview only" in a way the
// page's own style can't hide, and an ended link shows nothing of it.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import {
  APP,
  newCreator,
  newHandle,
  setRole,
  signInAs,
  SITES,
  teamPage,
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

/** The page's preview link working now: its code, or null. */
function previewCode(workspaceId: string): string | null {
  const [row] = sql<{ code: string }>(
    `SELECT l.code FROM preview_links l JOIN sites s ON s.id = l.site_id
     WHERE s.workspace_id = '${workspaceId}'
     AND l.ends_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
  );
  return row?.code ?? null;
}

const PREVIEW = new RegExp(`^${SITES}/preview/t-[0-9a-f]{8}/[0-9a-z]{32}$`);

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

test('Preview beside Publish opens the draft at a preview link, made once for a day', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Preview me');
  expect(previewCode(id)).toBeNull();
  await page.goto(`${APP}/sites/${id}/edit`);
  const preview = page.getByRole('button', {
    name: 'Preview (opens in a new tab)',
  });
  await expect(preview).toBeVisible();
  await expectNoA11yViolations(page);

  const tab = await opened(page, () => preview.click());
  const code = previewCode(id);
  expect(tab.url()).toMatch(PREVIEW);
  expect(tab.url()).toContain(`/${code}`);
  await expect(tab.locator('[data-preview-note]')).toContainText(
    'before it’s published'
  );
  const badge = tab.locator('[data-preview-badge]');
  await expect(badge).toContainText('Preview only');
  await expect(badge).toContainText(/Link ends in 2[34] hours/);
  await expect(tab.getByText('Preview me').first()).toBeVisible();
  await expectNoA11yViolations(tab);
  await tab.close();

  // Again: the same link, so one already shared keeps working.
  const again = await opened(page, () => preview.click());
  expect(again.url()).toBe(tab.url());
  expect(previewCode(id)).toBe(code);
});

test('the app’s security policy lets the Preview button go on to the preview', async ({
  request,
}) => {
  // Only app.levuche.com enforces it, so a missing host shows nowhere else:
  // there, the button's new tab stays blank.
  const headers = (await request.get(APP)).headers();
  const policy =
    headers['content-security-policy'] ??
    headers['content-security-policy-report-only'] ??
    '';
  const allowed = /form-action ([^;]+)/.exec(policy)?.[1].split(' ');
  expect(allowed).toEqual(["'self'", new URL(SITES).origin]);
});

test('a tap that changes the page changes the preview too, with a way to start over', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Tap to change');
  // The name shows until "baker" is on, as a creator sets in the editor.
  sql(
    `UPDATE blocks SET props = json_set(props, '$.showWhen', json('{"state":"baker","show":"before"}'))
     WHERE type = 'creator-header' AND page_id IN (
       SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
       WHERE s.workspace_id = '${id}')`
  );
  await page.goto(`${APP}/sites/${id}/edit`);
  const tab = await opened(page, () =>
    page.getByRole('button', { name: 'Preview (opens in a new tab)' }).click()
  );
  const address = tab.url();
  const header = tab.locator('[data-block="creator-header"]');
  const startOver = tab.getByRole('link', {
    name: 'Start over as a new visitor',
  });
  await expect(header).toBeVisible();
  await expect(startOver).toHaveCount(0);

  await tab.goto(`${address}?state=baker`);
  expect(tab.url()).toBe(address);
  await expect(header).toHaveCount(0);
  await expectNoA11yViolations(tab);
  // Kept while they look around, and gone again with Start over.
  await tab.reload();
  await expect(header).toHaveCount(0);
  await startOver.click();
  await expect(header).toBeVisible();
  await expect(startOver).toHaveCount(0);
  expect(tab.url()).toBe(address);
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
  expect(tab.url()).toMatch(PREVIEW);
  await tab.close();

  await page.goto(`${APP}/sites/${id}/publish`);
  const buy = page.locator('[data-buy]');
  await expect(buy).toContainText('Building and the preview link are free');
  const fromBuy = await opened(page, () =>
    buy.getByRole('button', { name: /^Preview your page first/ }).click()
  );
  expect(fromBuy.url()).toBe(tab.url());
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
  expect(previewCode(id)).toBeNull();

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
  expect(previewCode(id)).toBeNull();
  // In Settings they see no way to make one.
  await page.goto(`${APP}/sites/${id}/settings?open=private`);
  await expect(page.locator('[data-make-preview]')).toHaveCount(0);
  // Settings tidies its address once loaded: let it, before the next one.
  await page.waitForLoadState('networkidle');

  // An editor may, as they may make one in Settings.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/edit`);
  await page.waitForLoadState('networkidle');
  const tab = await opened(page, () =>
    page.getByRole('button', { name: 'Preview (opens in a new tab)' }).click()
  );
  expect(tab.url()).toContain(`/${previewCode(id)}`);

  // A viewer now sees the link working, to copy and send.
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/settings?open=private`);
  await expect(
    page.locator('[data-preview-link]').getByRole('link', { name: PREVIEW })
  ).toBeVisible();
  await page.waitForLoadState('networkidle');

  // Taken off the page, they can't.
  await signInAs(page, editor);
  await setRole(request, id, editor, null);
  const gone = await page.request.post(`${APP}/sites/${id}/preview`, {
    headers: { Origin: APP },
    maxRedirects: 0,
  });
  expect(gone.status()).toBe(404);
});

test('a preview keeps the creator’s arrangement on each screen', async ({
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

test('Settings makes a link for a week, a new one ends it, and ending shows nothing', async ({
  page,
  browser,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Show a client');
  await page.goto(`${APP}/sites/${id}/settings?open=private`);
  const part = page.locator('[data-preview-link]');
  await expect(part).toContainText('No preview link is working now.');
  await expectNoA11yViolations(page);

  await part.getByRole('button', { name: 'Make a link for a week' }).click();
  await expect(
    page.getByText('Your preview link is ready to send.')
  ).toBeVisible();
  const week = (await part.getByRole('link', { name: PREVIEW }).textContent())!;
  expect(week).toMatch(PREVIEW);
  await expect(part.locator('[data-preview-ends]')).toContainText('Ends ');

  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(week);
  await expect(visitor.locator('[data-preview-badge]')).toContainText(
    /Link ends in [67] days/
  );
  await expect(visitor.getByText('Show a client').first()).toBeVisible();

  // A new link for a day ends the week's: its address says so, nothing more.
  await part.getByRole('button', { name: 'New link for a day' }).click();
  await expect(
    page.getByText('Your preview link is ready to send.')
  ).toBeVisible();
  await expect(part.getByRole('link', { name: PREVIEW })).not.toHaveText(week);
  const day = (await part.getByRole('link', { name: PREVIEW }).textContent())!;
  const ended = await visitor.goto(week);
  expect(ended?.status()).toBe(410);
  await expect(
    visitor.getByRole('heading', { name: 'This preview has ended' })
  ).toBeVisible();
  await expect(visitor.getByText('Show a client')).toHaveCount(0);
  await expect(visitor.locator('[data-preview-badge]')).toHaveCount(0);

  // Ended now: the day's link stops too.
  await part.getByRole('button', { name: 'End the link now' }).click();
  await expect(page.getByText('Your preview link has ended.')).toBeVisible();
  await expect(part).toContainText('No preview link is working now.');
  expect((await visitor.goto(day))?.status()).toBe(410);
});

test('the page’s own style can’t hide or cover “Preview only”', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Sneaky style');
  // A custom style that tries everything it may: hide what it can reach,
  // and lift every section over the rest of the screen.
  const css =
    '* { z-index: 2147483647 !important; position: relative !important } #lv-preview-badge, [data-preview-badge] { display: none !important } html, body { overflow: hidden !important; opacity: 0.2 !important }';
  sql(
    `UPDATE sites SET theme = json_set(theme, '$.customCss', '${css}') WHERE workspace_id = '${id}'`
  );
  await page.goto(`${APP}/sites/${id}/edit`);
  const tab = await opened(page, () =>
    page.getByRole('button', { name: 'Preview (opens in a new tab)' }).click()
  );
  const badge = tab.locator('[data-preview-badge]');
  await expect(badge).toBeVisible();
  // It's on top: the topmost element at its middle is the badge itself.
  const onTop = await badge.evaluate((own) => {
    const box = own.getBoundingClientRect();
    const hit = document.elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2
    );
    return !!hit && own.contains(hit);
  });
  expect(onTop).toBe(true);
  expect(await badge.evaluate((own) => getComputedStyle(own).opacity)).toBe(
    '1'
  );
  await expect(tab.locator('[data-preview-note]')).toBeVisible();
});

test('a private link shared before preview links works for its last days, with a notice', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  const id = await makeSite(page, 'Old link');
  // A token of its own each run: tokens are unique across pages.
  const token = randomUUID().replaceAll('-', '').padEnd(64, '0');
  const soon = new Date(Date.now() + 3 * 864e5).toISOString();
  sql(
    `UPDATE sites SET preview_token = '${token}', preview_token_ends_at = '${soon}' WHERE workspace_id = '${id}'`
  );
  const old = await page.request.get(`${APP}/draft/${token}`);
  expect(old.status()).toBe(200);

  await page.goto(`${APP}/sites/${id}/settings?open=private`);
  const notice = page.locator('[data-old-preview-link]');
  await expect(notice).toContainText(`/draft/${token}, stops working on`);
  await expectNoA11yViolations(page);

  // Once it's past its end, it's gone, notice and all.
  sql(
    `UPDATE sites SET preview_token_ends_at = '2020-01-01T00:00:00.000Z' WHERE workspace_id = '${id}'`
  );
  expect((await page.request.get(`${APP}/draft/${token}`)).status()).toBe(404);
  await page.reload();
  await expect(notice).toHaveCount(0);
});
