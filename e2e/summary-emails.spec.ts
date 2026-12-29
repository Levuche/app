import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// Each person's own choice of summary emails about a page
// (src/lib/team-summaries.ts), in Settings. What the emails say, and to whom,
// is in team-summaries.test.ts. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const row = (page: Page) => page.locator('[data-setting-row="emails"]');

test('a viewer turns one of their own emails off, and the owner keeps theirs', async ({
  page,
  request,
  browser,
}) => {
  const viewer = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [viewer]: 'viewer',
  });
  const settings = `${APP}/sites/${id}/settings?open=emails`;
  const theirs = await (await browser.newContext()).newPage();
  await signInAs(theirs, viewer);
  await theirs.goto(settings);
  const week = row(theirs).getByLabel('Your page’s week, on Mondays');
  await expect(week).toBeChecked();
  await week.uncheck();
  await row(theirs).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(theirs).locator('[data-summary-status]')).toHaveText(
    'Saved.'
  );
  await expectNoA11yViolations(theirs, '[data-setting-row="emails"]');
  await theirs.reload();
  await expect(week).not.toBeChecked();
  await expect(
    row(theirs).getByLabel('What teammates changed, once a day')
  ).toBeChecked();

  await page.goto(settings);
  await expect(
    row(page).getByLabel('Your page’s week, on Mondays')
  ).toBeChecked();
});
