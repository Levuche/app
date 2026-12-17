import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations, expectTips } from './a11y';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// The editor's Ask an AI agent (ask-agent.tsx): the steps beside the page,
// its prompt naming the page, the steps kept in this browser, and who sees
// it. Against the stand-in Buildbase server, whose build has agents on
// (e2e.env): skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const openButton = (page: Page) =>
  page.locator('[data-ask-agent-open]:visible');
const sheet = (page: Page) => page.locator('dialog#ask-agent');

test('Ask an AI agent walks through the steps and remembers them', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/edit`);

  await openButton(page).click();
  await expect(sheet(page)).toBeVisible();
  await expect(
    sheet(page).getByRole('heading', { name: 'Ask an AI agent' })
  ).toBeVisible();
  // The first step, open: the server's address to copy.
  await expect(sheet(page).locator('[data-ask-agent-mcp]')).toHaveText(
    /\/mcp$/
  );
  await expectNoA11yViolations(page, 'dialog#ask-agent');
  await expectTips(page, 'dialog#ask-agent');

  await sheet(page).locator('[data-ask-agent-done="connect"]').click();
  // The second step: a prompt naming this page by its site_id.
  const prompt = sheet(page).locator('[data-ask-agent-prompt]');
  await expect(prompt).toContainText(`site_id ${id}`);
  await expect(prompt).toContainText('“Team page”');
  await expect(prompt).toContainText('ask me what I’d like changed');
  await sheet(page)
    .getByLabel('What would you like? (optional)')
    .fill('Add my newest videos');
  await expect(prompt).toContainText('Then: Add my newest videos');

  // Closed and opened again after a reload, it's where they left it, and
  // the button says how far they got.
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await page.reload();
  await expect(openButton(page)).toHaveAccessibleName(
    /Ask an AI agent|step 2 of 4/
  );
  await expect(page.locator('[data-ask-agent-count]:visible')).toHaveText(
    /2 of 4/
  );
  await openButton(page).click();
  await expect(
    sheet(page).locator('[data-ask-agent-step="ask"]')
  ).toHaveAttribute('aria-current', 'step');
  await expect(
    sheet(page).locator('[data-ask-agent-step="connect"]')
  ).toHaveAttribute('data-done', 'true');

  // The last step opens the editor's own Publish.
  await sheet(page)
    .getByRole('button', { name: /Check it and publish/ })
    .click();
  await sheet(page).locator('[data-ask-agent-publish]').click();
  await expect(sheet(page)).toBeHidden();
  await expect(page.locator('dialog[data-sheet="publish-page"]')).toBeVisible();
});

test('a viewer gets no Ask an AI agent', async ({ page, request }) => {
  const viewer = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [viewer]: 'viewer',
  });
  await signInAs(page, viewer);
  await page.goto(`${APP}/sites/${id}/edit`);
  await expect(page.locator('[data-save]')).toBeVisible();
  await expect(page.locator('[data-ask-agent-open]')).toHaveCount(0);
});
