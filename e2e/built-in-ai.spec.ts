import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations, expectTips } from './a11y';
import { d1 } from './database';
import { APP, draftPage, newCreator, signInAs, teamPage } from './live-page';
import { openMore } from './shell';

// The AI built into the editor and its staff screen (docs/BUILT-IN-AI.md).
// A made-up AI answers (src/lib/ai/stand-in.ts, AI_STANDIN in e2e.env): the
// words of a request say what it does. The staff user is the session
// "e2e-staff". Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const STAFF = 'e2e-staff';

// A person's requests a day are counted: runs before this one are not.
test.beforeAll(() => {
  d1(`UPDATE ai_requests SET made_at = '2026-01-01T00:00:00.000Z'
      WHERE made_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-5 minutes')`);
});

const box = (page: Page) => page.locator('[data-ask-ai]');

async function ask(page: Page, words: string) {
  await box(page).getByRole('textbox').fill(words);
  await box(page).getByRole('button', { name: 'Do it' }).click();
}

/**
 * A new page, open in the editor as staff. Someone else's page that they
 * edit: a person may have only a few pages they haven't bought.
 */
async function editor(
  page: Page,
  request: Parameters<typeof teamPage>[1]
): Promise<string> {
  const id = await teamPage(page, request, newCreator(), { [STAFF]: 'editor' });
  await signInAs(page, STAFF);
  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(box(page)).toBeVisible();
  return id;
}

const sections = (id: string) =>
  d1<{ n: number }>(
    `SELECT count(*) AS n FROM blocks b JOIN pages p ON p.id = b.page_id
     JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' AND b.type = 'text-block'`
  )[0].n;

test('asking changes the page, and Undo puts it back', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const id = await editor(page, request);
  await expectNoA11yViolations(page, '[data-ask-ai]');
  const before = sections(id);

  // An idea fills the box in, to finish in their own words.
  await box(page).locator('[data-ask-ai-ideas] button').first().click();
  await expect(box(page).getByRole('textbox')).not.toHaveValue('');

  await ask(page, 'be slow and say Lunch is ninety rupees');
  // Something shows at once, and nothing can be pressed twice.
  await expect(box(page).locator('[data-ask-ai-steps] li')).not.toHaveCount(0);
  await expect(box(page).getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(box(page).getByRole('button', { name: 'Do it' })).toHaveCount(0);

  await expect(box(page).locator('[data-ask-ai-end="done"]')).toContainText(
    'I added what you asked for.'
  );
  await expect(box(page).locator('[data-ask-ai-did]')).toContainText(
    'Added Text'
  );
  expect(sections(id)).toBe(before + 1);
  await expectNoA11yViolations(page, '[data-ask-ai]');
  await expectTips(page, '[data-ask-ai]');

  await box(page).getByRole('button', { name: 'Good', exact: true }).click();
  await expect(
    box(page).getByRole('button', { name: 'Good', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');

  await box(page).getByRole('button', { name: 'Undo this' }).click();
  await expect(box(page)).toContainText('Your page is back as it was.');
  expect(sections(id)).toBe(before);

  // Kept: how it went, in numbers, and not a word of what was typed.
  const [row] = d1(
    `SELECT r.* FROM ai_requests r JOIN sites s ON s.id = r.site_id
     WHERE s.workspace_id = '${id}'`
  );
  expect(row).toMatchObject({ state: 'done', rating: 1, sections_added: 1 });
  expect(row.undone_at).not.toBeNull();
  expect(JSON.stringify(row)).not.toContain('ninety');
});

test('it says what’s true of the page, whatever the AI says', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await editor(page, request);
  const notes = box(page).locator('[data-ask-ai-notes]');
  await ask(page, 'only say so');
  await expect(notes).toHaveText('Nothing on your page changed.');
  await expect(
    box(page).getByRole('button', { name: 'Undo this' })
  ).toHaveCount(0);

  await ask(page, 'leave out the number');
  await expect(notes).toContainText('Visitors won’t see Message button yet.');
  await expectNoA11yViolations(page, '[data-ask-ai]');
  await box(page).getByRole('button', { name: 'Undo this' }).click();
  await expect(box(page)).toContainText('Your page is back as it was.');
  await expect(notes).toHaveCount(0);
});

test('Stop stops it, and a failing AI says what happened', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const id = await editor(page, request);
  const before = sections(id);
  await ask(page, 'take your time');
  // The AI has it, and its first answer is still seconds away.
  await expect(box(page).locator('[data-ask-ai-steps]')).toContainText(
    'Reading what you asked'
  );
  await box(page).getByRole('button', { name: 'Stop' }).click();
  await expect(box(page).locator('[data-ask-ai-problem]')).toContainText(
    'Stopped. Nothing on your page changed.'
  );
  await expect(box(page).getByRole('button', { name: 'Do it' })).toBeVisible();

  // The stopped one changes nothing when its answer comes after all.
  await expect
    .poll(
      () =>
        d1<{ state: string }>(
          `SELECT r.state FROM ai_requests r JOIN sites s ON s.id = r.site_id
           WHERE s.workspace_id = '${id}'`
        )[0].state,
      { timeout: 20_000 }
    )
    .toBe('stopped');
  expect(sections(id)).toBe(before);

  await expect(async () => {
    await ask(page, 'every ai down');
    await expect(box(page).locator('[data-ask-ai-end="failed"]')).toContainText(
      'Nothing on your page changed',
      { timeout: 2000 }
    );
  }).toPass();
  expect(sections(id)).toBe(before);
  // What they typed is still there to send again.
  d1('UPDATE ai_providers SET resting_until = NULL, resting_for = NULL');
});

test('the box stays clear of a section’s settings on a wide screen', async ({
  page,
  request,
  isMobile,
}) => {
  test.skip(isMobile, 'The settings dock beside the page on wide screens.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await editor(page, request);
  const settings = page.locator('[data-editor-settings]');
  await expect(settings).toBeVisible();
  const [mine, docked] = await Promise.all([
    box(page).boundingBox(),
    settings.boundingBox(),
  ]);
  expect(mine!.x + mine!.width).toBeLessThanOrEqual(docked!.x);
});

test('a viewer of a page can’t ask the AI to change it', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator(), { [STAFF]: 'viewer' });
  await signInAs(page, STAFF);
  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(box(page)).toHaveCount(0);
  const [home] = d1<{ id: string }>(
    `SELECT p.id FROM pages p JOIN sites s ON s.id = p.site_id
     WHERE s.workspace_id = '${id}' LIMIT 1`
  );
  const refused = await page.request.post(`${APP}/api/sites/${id}/ask-ai`, {
    data: { ask: 'Add a line', page: home.id },
    headers: { origin: APP },
  });
  expect(refused.status()).toBe(403);
  expect(sections(id)).toBe(0);
});

test('the box is the team’s own until they open it, and they set the shares', async ({
  page,
  isMobile,
}) => {
  // The settings are one row for everyone, so one project changes them.
  test.skip(isMobile, 'The desktop run changes the settings.');
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const creator = newCreator();
  await signInAs(page, creator);
  expect((await page.goto(`${APP}/staff/ai`))?.status()).toBe(404);
  const { id } = await draftPage(page, 'No AI yet');
  await expect(box(page)).toHaveCount(0);
  const refused = await page.request.post(`${APP}/api/sites/${id}/ask-ai`, {
    data: { ask: 'Hi', page: 'x' },
    headers: { origin: APP },
  });
  expect(refused.status()).toBeGreaterThanOrEqual(400);

  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff`);
  await openMore(page);
  await page
    .getByRole('navigation', { name: 'Team' })
    .getByRole('link', { name: 'Built-in AI' })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Built-in AI'
  );
  const form = page.locator('[data-ai-settings]');
  try {
    await form.getByLabel('Claude Haiku 5.5').fill('25');
    await form.getByLabel('OpenAI GPT').fill('25');
    await form.getByLabel('Cloudflare’s AI').fill('50');
    await expect(form).toContainText('50% of requests');
    await form.getByText('Everyone who can edit a page').click();
    await form.getByLabel('Most to spend a month').fill('15');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').first()).toContainText('Saved.');
    await expect(form.getByLabel('Cloudflare’s AI')).toHaveValue('50');
    await expect(
      form.getByRole('radio', { name: /^Everyone who can edit/ })
    ).toBeChecked();
    await expect(form.getByLabel('Most to spend a month')).toHaveValue('15.00');
    await expectNoA11yViolations(page);

    await signInAs(page, creator);
    await page.goto(`${APP}/sites/${id}/edit`);
    await expect(box(page)).toBeVisible();

    // What can't be right is refused, in words.
    await signInAs(page, STAFF);
    await page.goto(`${APP}/staff/ai`);
    await form.getByLabel('Most to spend a month').fill('lots');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').first()).toContainText(
      'Nothing was saved'
    );
  } finally {
    await page.goto(`${APP}/staff/ai`);
    await form.getByRole('button', { name: 'A third each' }).click();
    await form.getByText('Only the Levuche team').click();
    await form.getByLabel('Most to spend a month').fill('20');
    await form.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status').first()).toContainText('Saved.');
  }
});

test('staff see the AIs side by side', async ({ page, request }) => {
  test.setTimeout(60_000);
  await editor(page, request);
  await ask(page, 'do nothing');
  await expect(box(page).locator('[data-ask-ai-end="done"]')).toBeVisible();
  await page.goto(`${APP}/staff/ai`);
  const table = page.locator('[data-ai-results]');
  await expect(
    table.getByRole('row', { name: /^Cost a request/ })
  ).toBeVisible();
  await expect(table.getByRole('columnheader')).toHaveCount(4);
  await expect(page.locator('[data-ai-spent]')).toContainText('$');
  await expectNoA11yViolations(page);
});
