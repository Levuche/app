import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// The Answers tab: search, a section, pages, Download CSV and deleting,
// and who may do which (docs/ROLES.md: seeing is app:audience:view, the
// CSV and deleting app:audience:manage, owner and admins both). Answers
// are written straight into the local D1, as the sites Worker keeps them.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

/** A page with a Contact form and 30 answers to it, plus one from a section since removed. */
function seedAnswers(workspaceId: string) {
  const { siteId, pageId } = d1<{ siteId: string; pageId: string }>(
    `SELECT s.id AS siteId, p.id AS pageId FROM sites s
     JOIN pages p ON p.site_id = s.id WHERE s.workspace_id = '${workspaceId}' LIMIT 1`
  )[0];
  const block = `b-${workspaceId.slice(-8)}`;
  const rows = Array.from({ length: 30 }, (_, n) => {
    const day = String(1 + (n % 28)).padStart(2, '0');
    const answers = JSON.stringify([
      { label: 'Name', type: 'text', key: 'name', value: `Visitor ${n + 1}` },
      {
        label: 'Email',
        type: 'email',
        key: 'email',
        value: `v${n + 1}@example.com`,
      },
      {
        label: 'Message',
        type: 'textarea',
        key: 'message',
        value: 'Hello there',
      },
    ]).replace(/'/g, "''");
    return `('${block}-${n}', '${siteId}', '', '${block}', 1, '${answers}', '2026-11-${day}T12:00:${String(n).padStart(2, '0')}.000Z')`;
  });
  const gone = JSON.stringify([
    { label: 'Email', type: 'email', value: 'early@example.com' },
  ]);
  d1(
    `INSERT INTO blocks (id, page_id, type, props, position)
       VALUES ('${block}', '${pageId}', 'contact-form', '{}', 99);
     INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers, created_at)
       VALUES ${rows.join(',\n')},
       ('${block}-gone', '${siteId}', 'news', 'gone-section', 1, '${gone}', '2026-10-01T09:00:00.000Z');`
  );
}

test('the owner searches, pages, downloads and deletes answers', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  seedAnswers(id);
  await page.goto(`${APP}/sites/${id}/answers`);
  const main = page.getByRole('main');
  await expect(main.locator('[data-total="all"]')).toHaveText('31');
  await expect(main.locator('[data-answer]')).toHaveCount(20);
  await expect(
    main.locator('[data-answers-showing] [data-table-range]')
  ).toHaveText('Showing 1–20 of 31 answers · page 1 of 2');
  // Visitors' answers stay out of session recordings (Microsoft Clarity).
  await expect(
    main.locator('[data-clarity-mask="true"] [data-answer]')
  ).toHaveCount(20);
  // Newest first, and every one is new the first time.
  await expect(main.locator('[data-answer]').first()).toContainText(
    'v28@example.com'
  );
  await expect(main.locator('[data-answer-new]').first()).toBeVisible();
  await expectNoA11yViolations(page);

  await main.getByRole('link', { name: 'Next' }).first().click();
  await expect(page).toHaveURL(/page=2/);
  await expect(main.locator('[data-answer]')).toHaveCount(11);
  await expect(main.locator('[data-answer]').last()).toContainText(
    'Removed section'
  );

  // Search and a section narrow the list, and Download says so.
  await page.goto(`${APP}/sites/${id}/answers`);
  await main.getByLabel('Search').fill('v7@');
  await main.getByRole('button', { name: 'Search' }).click();
  await expect(main.locator('[data-answer]')).toHaveCount(1);
  await expect(
    main.locator('[data-answers-showing] [data-table-range]')
  ).toHaveText('Showing 1–1 of 1 answers that match');
  await main.getByRole('link', { name: 'Clear search and filters' }).click();
  await expect(page).toHaveURL(/\/answers$/);
  await expect(main.getByLabel('Search')).toHaveValue('');
  // Folded away on a phone, open beside the list on a wide screen.
  const more = main.locator('[data-answer-more]');
  if (!(await more.evaluate((el) => (el as HTMLDetailsElement).open)))
    await more.getByText('Section and days').click();
  await main.getByRole('link', { name: /^Contact form 30$/ }).click();
  await expect(page).toHaveURL(/state=/);
  await expect(
    main.locator('[data-answers-showing] [data-table-range]')
  ).toHaveText('Showing 1–20 of 30 answers that match · page 1 of 2');
  // The pager keeps the section.
  await main.getByRole('link', { name: 'Next' }).first().click();
  await expect(main.locator('[data-answer]')).toHaveCount(10);
  await expect(page).toHaveURL(/state=.*page=2/);
  const download = page.waitForEvent('download');
  await main
    .getByRole('link', { name: 'Download these as a spreadsheet' })
    .click();
  const csv = readFileSync(await (await download).path(), 'utf8');
  const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
  expect(lines[0]).toBe('Sent at (UTC),Section,Page,Name,Email,Message');
  expect(lines).toHaveLength(31);
  expect(lines[1]).toContain(',Contact form,/,Visitor 28,v28@example.com,');

  // Days (app#993): a ready-made range keeps the section and posts from and
  // to as before; an old range shows on the field and finds nothing.
  const days = main.getByRole('button', { name: /^Sent between/ });
  await days.click();
  await page
    .getByRole('dialog', { name: 'Pick days', exact: true })
    .getByRole('button', { name: 'Last 7 days' })
    .click();
  await expect(days).toHaveAccessibleName(/^Sent between \d/);
  await main.getByRole('button', { name: 'Show these days' }).click();
  await expect(page).toHaveURL(/from=\d{4}-\d\d-\d\d/);
  await expect(page).toHaveURL(/to=\d{4}-\d\d-\d\d/);
  await expect(page).toHaveURL(/state=/);
  // The seeded answers were all sent in November 2026, whatever today is.
  await page.goto(`${APP}/sites/${id}/answers?from=2026-11-01&to=2026-11-30`);
  await expect(
    main.getByRole('button', { name: /^Sent between/ })
  ).toHaveAccessibleName('Sent between 1 – 30 Nov 2026');
  await expect(
    main.locator('[data-answers-showing] [data-table-range]')
  ).toContainText('of 30 answers that match');
  await page.goto(`${APP}/sites/${id}/answers?from=2020-01-01&to=2020-01-02`);
  await expect(
    main.getByRole('button', { name: /^Sent between/ })
  ).toHaveAccessibleName('Sent between 1 – 2 Jan 2020');
  await expect(main.locator('[data-answer]')).toHaveCount(0);

  // Delete two after one confirm; the list and the totals follow.
  await page.goto(`${APP}/sites/${id}/answers`);
  await main.locator('[data-answer-tick]').nth(0).check();
  await main.locator('[data-answer-tick]').nth(1).check();
  await main.getByRole('button', { name: 'Delete 2' }).click();
  const confirm = main.getByRole('alertdialog');
  await expect(confirm).toContainText('Delete 2 answers?');
  await confirm.getByRole('button', { name: 'Delete 2' }).click();
  await expect(main.locator('[data-answers-outcome]')).toHaveText(
    'Deleted 2 answers.'
  );
  await expect(main.locator('[data-total="all"]')).toHaveText('29');
  await expect(main.locator('[data-total="new"]')).toHaveText('0');
  await main
    .getByRole('button', { name: 'Delete this answer' })
    .first()
    .click();
  await main
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Keep it' })
    .click();
  await expect(main.getByRole('alertdialog')).toHaveCount(0);
  await expect(main.locator('[data-total="all"]')).toHaveText('29');

  // An editor sees who can, no answers, and the CSV is refused.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/answers`);
  await expect(main).toContainText('Only the owner and admins can see');
  await expect(main.locator('[data-answer]')).toHaveCount(0);
  await expect(main.locator('[data-answers-csv]')).toHaveCount(0);
  const refused = await page.request.get(`${APP}/api/sites/${id}/answers`);
  expect(refused.status()).toBe(403);
  expect((await refused.json()).error).toBe('not_allowed');
});

test('a page with many forms lists them, eight at first, and finds one (#1648)', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  const { siteId } = d1<{ siteId: string }>(
    `SELECT id AS siteId FROM sites WHERE workspace_id = '${id}' LIMIT 1`
  )[0];
  // Twelve sections with one answer each, all since taken off the page.
  const said = JSON.stringify([
    { label: 'Name', type: 'text', key: 'name', value: 'A visitor' },
  ]);
  d1(
    `INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers, created_at)
       VALUES ${Array.from({ length: 12 }, (_, n) => `('many-${id.slice(-8)}-${n}', '${siteId}', '', 'many-${n}', 1, '${said}', '2026-11-${String(n + 1).padStart(2, '0')}T09:00:00.000Z')`).join(',\n')};`
  );
  await page.goto(`${APP}/sites/${id}/answers`);
  const main = page.getByRole('main');
  const more = main.locator('[data-answer-more]');
  if (!(await more.evaluate((el) => (el as HTMLDetailsElement).open)))
    await more.getByText('Section and days').click();
  const sections = main.getByRole('navigation', { name: 'Sections' });
  await expect(sections.getByRole('link')).toHaveCount(9);
  await expect(
    sections.getByRole('link', { name: 'All sections 12' })
  ).toHaveAttribute('aria-current', 'true');
  await main.getByRole('button', { name: 'Show all 12' }).click();
  await expect(sections.getByRole('link')).toHaveCount(13);
  const find = main.getByRole('searchbox', { name: 'Find a section' });
  await find.fill('(12)');
  await expect(sections.getByRole('link')).toHaveCount(1);
  await expectNoA11yViolations(page);
  await sections.getByRole('link').click();
  await expect(page).toHaveURL(/state=many-/);
  await expect(main.locator('[data-answer]')).toHaveCount(1);
});

test('a page with no answers says how to get some', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/answers`);
  await expect(page.locator('[data-no-answers]')).toContainText(
    'No answers yet'
  );
  await expect(page.locator('[data-answers-csv]')).toHaveCount(0);
});

test('the owner chooses how long answers are kept; an editor can’t (#663)', async ({
  page,
  request,
}) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  seedAnswers(id);
  // One of them is far older than any length offered.
  d1(
    `UPDATE form_answers SET created_at = '2020-01-01T09:00:00.000Z'
     WHERE block_id = 'gone-section' AND site_id =
       (SELECT id FROM sites WHERE workspace_id = '${id}')`
  );
  const kept = () =>
    d1<{ days: number | null }>(
      `SELECT answers_keep_days AS days FROM sites WHERE workspace_id = '${id}'`
    )[0].days;
  await page.goto(`${APP}/sites/${id}/answers`);
  const keep = page.locator('[data-answers-keep]');
  // Off unless chosen, with nothing to save.
  await expect(keep).toHaveAttribute('data-answers-keep', 'never');
  await expect(keep.getByRole('button', { name: 'Save' })).toBeDisabled();

  await keep.getByLabel('Delete answers').selectOption('730');
  await keep.getByRole('button', { name: 'Save' }).click();
  const ask = keep.locator('[data-answers-keep-ask]');
  await expect(ask).toContainText(
    '1 answer is older than 2 years and will be deleted tonight.'
  );
  await expectNoA11yViolations(page);
  expect(kept()).toBeNull();
  // Keep them: nothing was saved.
  await ask.getByRole('button', { name: 'Keep them' }).click();
  await expect(ask).toHaveCount(0);
  await expect(keep.getByLabel('Delete answers')).toHaveValue('never');

  await keep.getByLabel('Delete answers').selectOption('730');
  await ask.getByRole('button', { name: 'Delete after 2 years' }).click();
  await expect(keep.locator('[data-answers-keep-said]')).toHaveText(
    'Saved. Answers are deleted after 2 years.'
  );
  await expect(keep).toHaveAttribute('data-answers-keep', '730');
  expect(kept()).toBe(730);
  // Going back to never asks nothing.
  await keep.getByLabel('Delete answers').selectOption('never');
  await keep.getByRole('button', { name: 'Save' }).click();
  await expect(keep.locator('[data-answers-keep-said]')).toHaveText(
    'Saved. Answers stay until you delete them.'
  );
  expect(kept()).toBeNull();

  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/answers`);
  await expect(page.locator('[data-answers-keep]')).toHaveCount(0);
});
