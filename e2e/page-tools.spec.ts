import { expect, type Page, test } from '@playwright/test';
import { type ToolName, TOOLS } from '../src/lib/page-tools';
import { expectNoA11yViolations } from './a11y';
import { expectCleanLayout, findLayoutProblems } from './layout';
import { APP, newCreator, setRole, signInAs, teamPage } from './live-page';
import { picture } from './picture';

// Tools on a page (docs/SITES.md): the owner's screen and the team's stops.
// What a visitor sees is in page-tools-visitors.spec.ts.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const card = (page: Page, tool: ToolName) =>
  page.locator(`[data-tool="${tool}"]`);
const toast = (page: Page) => page.locator('[data-toast]');

test('an owner turns tools on by their ID, off again and removes one', async ({
  page,
  request,
}, info) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/settings?open=tools`);
  await picture(page, info, 'owner-0-settings', { view: true });
  await page.getByRole('link', { name: 'Choose tools' }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/tools`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Tools for your page' })
  ).toBeVisible();
  await expect(page.locator('[data-tools-domain]')).toContainText(
    'Tools run on your own domain'
  );
  await expectNoA11yViolations(page);
  await expectCleanLayout(page, info, 'tools-none');
  await picture(page, info, 'owner-1-start');

  // The wrong ID says which one is needed, and keeps what was typed.
  const google = card(page, 'google-analytics');
  await google.getByRole('button', { name: 'Set up Google Analytics' }).click();
  const box = google.getByRole('textbox', { name: 'Measurement ID' });
  const title = google.getByRole('heading', { name: 'Google Analytics' });
  // The box is ready to type in, and Cancel leaves the keyboard on the tool.
  await expect(box).toBeFocused();
  await google.getByRole('button', { name: 'Cancel' }).click();
  await expect(title).toBeFocused();
  await google.getByRole('button', { name: 'Set up Google Analytics' }).click();
  await expect(box).toBeFocused();
  await picture(page, info, 'owner-2-set-up', { at: google });
  await box.fill('GTM-ABC123');
  await google.getByRole('button', { name: 'Turn on' }).click();
  await expect(google).toContainText('That’s a Google Tag Manager ID');
  await expect(box).toHaveValue('GTM-ABC123');
  await expectNoA11yViolations(page);
  await picture(page, info, 'owner-3-wrong-id', { at: google });

  // Its whole code works too: only the ID is kept.
  await box.fill(
    `<script async src="https://www.googletagmanager.com/gtag/js?id=G-AB12CD34EF"></script>`
  );
  await google.getByRole('button', { name: 'Turn on' }).click();
  await expect(
    toast(page).filter({ hasText: 'Google Analytics is on' })
  ).toBeVisible();
  // No domain yet, so it never says that it counts already.
  await expect(
    toast(page).filter({ hasText: 'It starts once your own domain is ready.' })
  ).toBeVisible();
  await picture(page, info, 'owner-4-on-toast', { at: google, toast: true });
  await expect(google.locator('[data-tool-id]')).toHaveText('G-AB12CD34EF');
  await expect(google.locator('[data-chip]')).toHaveText(
    'Waiting for your domain'
  );
  await expect(title).toBeFocused();

  // Clarity asks who the page is for first.
  const clarity = card(page, 'clarity');
  await clarity
    .getByRole('button', { name: 'Set up Microsoft Clarity' })
    .click();
  await clarity.getByRole('textbox', { name: 'Project ID' }).fill('ab12cd34ef');
  await clarity.getByRole('button', { name: 'Turn on' }).click();
  await expect(clarity).toContainText('Tick this to turn it on.');
  await picture(page, info, 'owner-5-clarity-tick', { at: clarity });
  await clarity.getByText('My page isn’t for people under 18.').click();
  await clarity.getByRole('button', { name: 'Turn on' }).click();
  await expect(clarity.locator('[data-tool-id]')).toHaveText('ab12cd34ef');

  await google
    .getByRole('button', { name: 'Turn off Google Analytics' })
    .click();
  await expect(google.locator('[data-chip]')).toHaveText('Off');
  await expect(
    toast(page).filter({ hasText: 'Google Analytics is off' })
  ).toBeVisible();
  await picture(page, info, 'owner-6-off', { at: google, toast: true });
  // A new ID leaves it off.
  await google
    .getByRole('button', { name: 'Change ID for Google Analytics' })
    .click();
  await google
    .getByRole('textbox', { name: 'Measurement ID' })
    .fill('G-ZZ12CD34EF');
  await google.getByRole('button', { name: 'Save ID' }).click();
  await expect(toast(page).filter({ hasText: 'ID changed' })).toBeVisible();
  await picture(page, info, 'owner-7-id-changed', { at: google, toast: true });
  await expect(google.locator('[data-tool-id]')).toHaveText('G-ZZ12CD34EF');
  await expect(google.locator('[data-chip]')).toHaveText('Off');
  await expect(page.locator('[data-tool-changes]')).toContainText(
    'Google Analytics got a new ID'
  );
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await picture(page, info, 'owner-8-some-on');

  // Removing asks first.
  await clarity
    .getByRole('button', { name: 'Remove Microsoft Clarity' })
    .click();
  const ask = page.getByRole('dialog', { name: 'Remove Microsoft Clarity?' });
  await expect(ask).toBeVisible();
  await picture(page, info, 'owner-9-remove', { view: true });
  await expectNoA11yViolations(page);
  await ask.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(clarity).toHaveAttribute('data-tool-state', 'none');
  await expect(
    toast(page).filter({ hasText: 'Microsoft Clarity removed' })
  ).toBeVisible();

  // Without a domain it can be asked for, once.
  await page
    .getByRole('button', { name: 'I want this without a domain' })
    .click();
  await expect(
    page.getByText('You’ve told us you’d like tools without a domain.')
  ).toBeVisible();
});

test('an editor sees what’s on and can’t change it', async ({
  page,
  request,
}, info) => {
  const owner = newCreator();
  const editor = newCreator();
  const id = await teamPage(page, request, owner, { [editor]: 'editor' });
  await page.goto(`${APP}/sites/${id}/tools`);
  const crisp = card(page, 'crisp');
  await crisp.getByRole('button', { name: 'Set up Crisp chat' }).click();
  await crisp
    .getByRole('textbox', { name: 'Website ID' })
    .fill(TOOLS.crisp.example);
  await crisp.getByRole('button', { name: 'Turn on' }).click();
  await expect(crisp.locator('[data-tool-id]')).toHaveText(TOOLS.crisp.example);

  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}/tools`);
  await expect(crisp).toContainText('Waiting for your domain');
  await expect(page.locator('[data-tools] button')).toHaveCount(0);
  await expect(
    page.getByText('Only the owner and admins can change this page’s tools.')
  ).toBeVisible();

  await picture(page, info, 'team-2-editor');

  // An admin can.
  await setRole(request, id, editor, 'admin');
  await page.reload();
  await expect(
    crisp.getByRole('button', { name: 'Turn off Crisp chat' })
  ).toBeVisible();
});

test('the team stops a tool everywhere and starts it again', async ({
  page,
}, info) => {
  await signInAs(page, newCreator());
  expect((await page.goto(`${APP}/staff/tools`))?.status()).toBe(404);

  await signInAs(page, 'e2e-staff');
  await page.goto(`${APP}/staff/tools`);
  await expectNoA11yViolations(page);
  // Pinterest, which no other test here turns on.
  await page
    .getByLabel('What to stop')
    .selectOption({ label: 'Pinterest tag, on every page' });
  await page.getByLabel('Why').fill('A test');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('status').first()).toContainText('Stopped.');
  const stopped = page.locator('[data-tool-stop="tool:pinterest-tag"]');
  await expect(stopped).toContainText('Pinterest tag, on every page');
  await expectCleanLayout(page, info, 'staff-tools');
  await picture(page, info, 'team-1-stopped');
  await stopped
    .getByRole('button', { name: 'Start again: Pinterest tag, on every page' })
    .click();
  await expect(page.getByRole('status').first()).toHaveText('Started again.');
  await expect(stopped).toHaveCount(0);
});
