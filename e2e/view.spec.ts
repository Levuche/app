// The Preview screen (/sites/<id>/view, src/lib/page-view.ts): the draft,
// the live version and each earlier one, drawn as visitors would see them
// on a phone, tablet or computer, for the page's team only. The last ten
// and the live one can be opened; older ones stay listed, their pictures
// cleared. Go back to this version is there for those who may publish. The
// page is drawn in a sandboxed frame only the app may frame.
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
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

/** Renames the page in its draft: its first section's name. */
function rename(workspaceId: string, name: string) {
  d1(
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

  // Someone else, in the same browser, while the screen above is still
  // loading. Left as it is on purpose: a page left half loaded used to be
  // kept as the place to come back to, and the next page was sent there
  // (src/lib/read-session.ts), which cut the second address below off on
  // a phone. Don't wait for the screen first: this is what catches it.
  await signInAs(page, stranger);
  for (const path of [`sites/${id}/view`, `view/${id}/draft`, `view/${id}/1`]) {
    expect((await page.goto(`${APP}/${path}`))?.status(), path).toBe(404);
    // Leave the app before the next: a page still open can move by itself
    // once Buildbase answers, which aborted the next page.goto, as in
    // report.spec.ts's signInAs.
    await page.goto('about:blank');
  }
});

test('a version past the last ten stays listed, but its pictures are cleared', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Old look');
  // Eleven more versions after the first, the newest live.
  d1(
    `WITH RECURSIVE n(x) AS (SELECT 2 UNION ALL SELECT x + 1 FROM n WHERE x < 12)
     INSERT INTO versions (site_id, number, snapshot, note, published_by,
       published_at, ui_version)
     SELECT v.site_id, n.x, v.snapshot, 'Again', v.published_by,
       v.published_at, v.ui_version
     FROM versions v JOIN sites s ON s.id = v.site_id, n
     WHERE s.workspace_id = '${id}' AND v.number = 1`
  );
  d1(`UPDATE sites SET live_version = 12 WHERE workspace_id = '${id}'`);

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

test('Publish draws both sides again after a discard, an undo and a publish', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'First look');
  rename(id, 'Second look');
  await page.goto(`${APP}/sites/${id}/publish`);
  const look = page.locator('[data-before-after]');
  const shows = async (side: 'before' | 'after', name: string) =>
    expect(
      page
        .frameLocator(`[data-${side}] iframe`)
        .getByRole('heading', { name, includeHidden: true })
    ).toHaveCount(1);
  await shows('before', 'First look');
  await shows('after', 'Second look');

  // Without leaving the screen or reloading it, as a creator does it.
  await page.locator('[data-discard-changes] > button').click();
  await page
    .getByRole('dialog', { name: 'Discard your changes?' })
    .getByRole('button', { name: 'Discard changes' })
    .click();
  await shows('after', 'First look');
  await page.getByRole('button', { name: 'Put the changes back' }).click();
  await shows('after', 'Second look');

  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(look.locator('[data-before] figcaption')).toHaveText(
    'Live now, version 2'
  );
  await shows('before', 'Second look');
});

test('Publish shows the live version beside the draft, scrolling together', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Before look');
  rename(id, 'After look');
  // A Message button asks if the page is running, which only a browser part
  // can: it used to fail the whole page here.
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
     SELECT 'message-${id}', p.id, 'message-card', '{"channel":"email","to":"hello@example.com","name":"Write to me"}', 99
     FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND p.path = ''`
  );
  await page.goto(`${APP}/sites/${id}/publish`);

  const look = page.locator('[data-before-after]');
  await expect(
    look.getByRole('heading', { name: 'Before and after', level: 2 })
  ).toBeVisible();
  await expect(look.locator('[data-before] figcaption')).toHaveText(
    'Live now, version 1'
  );
  const before = page.frameLocator('[data-before] iframe');
  const after = page.frameLocator('[data-after] iframe');
  await expect(
    before.getByRole('heading', { name: 'Before look', includeHidden: true })
  ).toHaveCount(1);
  await expect(after.getByRole('heading', { name: 'After look' })).toHaveCount(
    1
  );
  await expect(after.locator('[data-channel="email"]')).toHaveCount(1);
  await expectNoA11yViolations(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);

  // On a phone one shows at a time, with a switch; else side by side.
  const phone = (page.viewportSize()?.width ?? 0) < 640;
  // The line above says which: side by side, or one at a time.
  await expect(look.locator('[data-side-by-side]')).toBeVisible({
    visible: !phone,
  });
  await expect(look.locator('[data-one-at-a-time]')).toBeVisible({
    visible: phone,
  });
  await expect(
    look.locator(phone ? '[data-one-at-a-time]' : '[data-side-by-side]')
  ).toHaveText(
    phone
      ? 'Switch between what visitors see now, version 1, and your draft.'
      : 'What visitors see now, version 1, beside your draft. They scroll together.'
  );
  const switcher = look.getByRole('group', { name: 'Before or after' });
  await expect(switcher).toBeVisible({ visible: phone });
  await expect(look.locator('[data-before]')).toBeVisible({ visible: !phone });
  await expect(look.locator('[data-after]')).toBeVisible();
  if (phone) {
    await switcher.getByRole('button', { name: 'Before' }).click();
    await expect(look.locator('[data-before]')).toBeVisible();
    await expect(look.locator('[data-after]')).toBeHidden();
    await switcher.getByRole('button', { name: 'After' }).click();
  }

  // Computer size draws both 1200 px wide, scaled to fit.
  await look
    .getByRole('group', { name: 'Screen size' })
    .getByRole('button', { name: 'Computer' })
    .click();
  await expect(look.locator('[data-after] iframe')).toHaveCSS(
    'width',
    '1200px'
  );
  await look
    .getByRole('group', { name: 'Screen size' })
    .getByRole('button', { name: 'Phone' })
    .click();

  // Scroll one half way down: the other goes half way down too. On a
  // phone the other, hidden, keeps up, and is there when switched to.
  const frameOf = async (side: 'before' | 'after') =>
    (await look
      .locator(`[data-${side}] iframe`)
      .elementHandle())!.contentFrame();
  const left = (await frameOf('before'))!;
  const right = (await frameOf('after'))!;
  for (const frame of [left, right])
    await frame.evaluate(() => {
      document.body.style.minHeight = '4000px';
    });
  const share = (frame: typeof left) =>
    frame.evaluate(() => {
      const page = document.scrollingElement!;
      return page.scrollTop / (page.scrollHeight - page.clientHeight);
    });
  await right.evaluate(() => {
    const page = document.scrollingElement!;
    page.scrollTop = (page.scrollHeight - page.clientHeight) / 2;
  });
  if (phone) await switcher.getByRole('button', { name: 'Before' }).click();
  await expect.poll(() => share(left)).toBeCloseTo(0.5, 1);
  // And back the other way.
  await left.evaluate(() => {
    document.scrollingElement!.scrollTop = 0;
  });
  if (phone) await switcher.getByRole('button', { name: 'After' }).click();
  await expect
    .poll(() => right.evaluate(() => document.scrollingElement!.scrollTop))
    .toBe(0);
});

test('a frame on its own, or told by anyone but the app, scrolls for no one', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'On its own');
  await page.goto(`${APP}/view/${id}/live`);
  await expect(page.getByRole('heading', { name: 'On its own' })).toBeVisible();
  await page.evaluate(() => {
    document.body.style.minHeight = '4000px';
    window.postMessage({ type: 'levuche:view-scroll-to', share: 1 }, '*');
  });
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(
    0
  );
});
