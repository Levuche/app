import { type Browser, expect, type Page, test } from '@playwright/test';
import { newCreator, signInAs, teamPage } from './live-page';

// Two teammates changing the same draft at once (#437), against the
// stand-in Buildbase server (every e2e creator there is "Sam Rivera"). A
// save over a part someone else saved since the screen was drawn is
// refused and names them; the Publish screen notes who changed the draft
// in the last few minutes, without blocking. Skipped on a deployed
// preview, which has no stand-in server.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const NAMED =
  /^Sam Rivera changed the sharing settings just now, so your last change wasn’t saved\./;

/** A second person in their own browser window. */
async function asSomeoneElse(browser: Browser, session: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAs(page, session);
  return page;
}

const sharing = (page: Page) => page.locator('[data-setting-row="sharing"]');

test('a save over a teammate’s newer change is refused and names them', async ({
  page,
  browser,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  const other = await asSomeoneElse(browser, editor);

  // Both open the sharing settings.
  await page.goto(`/sites/${id}/settings?open=sharing#sharing`);
  await other.goto(`/sites/${id}/settings?open=sharing#sharing`);

  // The editor saves first.
  await sharing(other).getByLabel('Title').fill('The editor’s title');
  await sharing(other)
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(sharing(other).locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );

  // The owner's screen still shows the old title, so their save is refused.
  await sharing(page).getByLabel('Title').fill('The owner’s title');
  await sharing(page)
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(sharing(page).locator('[data-sharing-status]')).toHaveText(
    NAMED
  );
  // What they typed stays, to copy.
  await expect(sharing(page).getByLabel('Title')).toHaveValue(
    'The owner’s title'
  );

  // After a reload they see the editor's, and can save over it.
  await page.reload();
  await expect(sharing(page).getByLabel('Title')).toHaveValue(
    'The editor’s title'
  );
  await sharing(page).getByLabel('Title').fill('The owner’s title');
  await sharing(page)
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(sharing(page).locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );
  // And saving twice in a row from one screen is no clash with itself.
  await sharing(page).getByLabel('Description').fill('Made by a team.');
  await sharing(page)
    .getByRole('button', { name: 'Save', exact: true })
    .click();
  await expect(sharing(page).locator('[data-sharing-status]')).toHaveText(
    'Saved. Visitors see it once you publish.'
  );
  await other.context().close();
});

test('the footer and link tagging refuse a stale save too', async ({
  page,
  browser,
  request,
}) => {
  const owner = newCreator();
  const admin = newCreator();
  const id = await teamPage(page, request, owner, { [admin]: 'admin' });
  const other = await asSomeoneElse(browser, admin);

  await page.goto(`/sites/${id}/settings?open=footer#footer`);
  await other.goto(`/sites/${id}/settings?open=footer#footer`);
  const mine = page.locator('[data-footer-settings]');
  const theirs = other.locator('[data-footer-settings]');
  await theirs.getByLabel('Credits').fill('Photos by Ana');
  await theirs.getByRole('button', { name: 'Save footer' }).click();
  await expect(theirs.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );
  await mine.getByLabel('Credits').fill('Photos by Lee');
  await mine.getByRole('button', { name: 'Save footer' }).click();
  await expect(mine.locator('[data-footer-status]')).toHaveText(
    /^Sam Rivera changed the footer just now, so your last change wasn’t saved\./
  );

  await page.goto(`/sites/${id}/settings?open=more#more`);
  await other.goto(`/sites/${id}/settings?open=more#more`);
  const tag = 'Tell the sites you link to that people came from your page';
  for (const one of [other, page]) {
    const tags = one.locator('[data-tag-links]');
    await tags.getByLabel(tag).setChecked(one === page);
    await tags.getByRole('button', { name: 'Save', exact: true }).click();
  }
  await expect(
    other.locator('[data-tag-links] [data-tag-links-status]')
  ).toHaveText('Saved. Visitors see it once you publish.');
  await expect(
    page.locator('[data-tag-links] [data-tag-links-status]')
  ).toHaveText(/^Sam Rivera changed link tagging just now,/);
  await other.context().close();
});

test('Publish notes a teammate who just changed the draft, without blocking', async ({
  page,
  browser,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });

  // Nobody else has changed it yet.
  await page.goto(`/sites/${id}/publish`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.locator('[data-teammates-note]')).toHaveCount(0);

  const other = await asSomeoneElse(browser, editor);
  await other.goto(`/sites/${id}/settings?open=footer#footer`);
  const footer = other.locator('[data-footer-settings]');
  await footer.getByLabel('Credits').fill('Photos by Ana');
  await footer.getByRole('button', { name: 'Save footer' }).click();
  await expect(footer.locator('[data-footer-status]')).toHaveText(
    'Saved. Every page shows it once you publish.'
  );
  await other.context().close();

  await page.reload();
  await expect(page.locator('[data-teammates-note]')).toHaveText(
    'Sam Rivera changed this draft just now. They may still be working on it: publishing puts what they’ve saved live too.'
  );
});
