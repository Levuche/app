import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { findLayoutProblems } from './layout';
import { APP, newCreator, signInAs, teamPage } from './live-page';

// Sending a page's events to other apps (src/lib/event-sends.ts): the screen
// where an owner adds an address, and that an editor can't. What's sent, and
// each try, is in event-sends.test.ts, since a test here may reach no other
// app. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const app = (page: Page) => page.locator('[data-app]');
const toast = (page: Page) => page.locator('[data-toast]');
const once = (page: Page) =>
  page.getByRole('dialog', { name: 'Copy this secret now' });

/** Adds an address, and gives the secret its dialog shows, still open. */
async function add(page: Page, url: string) {
  const form = page.locator('[data-add-app]');
  await form.getByLabel('Address from the other app').fill(url);
  await form.getByRole('button', { name: 'Add address' }).click();
  await expect(once(page)).toBeVisible();
  return (await once(page).getByLabel('Secret').innerText()).trim();
}

test('an owner adds an address, copies its secret once and tries it', async ({
  page,
  request,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/settings?open=apps`);
  await page.getByRole('link', { name: 'Choose apps and events' }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/other-apps`);

  // A refusal says what to fix, and keeps everything that was filled in.
  const form = page.locator('[data-add-app]');
  const address = form.getByLabel('Address from the other app');
  await address.fill('https://127.0.0.1/catch');
  await form.getByText('Something is sold').click();
  await form.getByRole('button', { name: 'Add address' }).click();
  await expect(form.getByText('That address can’t be used.')).toBeVisible();
  await expect(address).toHaveValue('https://127.0.0.1/catch');
  await expect(form.getByLabel('Something is sold')).toBeChecked();

  // The secret, the one time it's shown, with where it goes.
  const secret = await add(page, 'https://maya.app.n8n.cloud/e2e-app-200');
  expect(secret).toMatch(/^whsec_/);
  await expect(once(page)).toContainText('x-levuche-secret');
  await expect(once(page)).toContainText('Header Auth');
  await expect(
    once(page).getByRole('button', { name: 'Close without copying' })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await once(page).getByRole('button', { name: 'Copy secret' }).click();
  await expect(once(page).getByText('Copied')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    secret
  );
  await once(page).getByRole('button', { name: 'Done' }).click();
  await expect(toast(page)).toContainText('maya.app.n8n.cloud is added');

  // From now on only its end, to compare.
  await expect(app(page)).toContainText('Something is sold');
  await expect(app(page)).toContainText('Not tested yet');
  await expect(app(page).locator('[data-app-secret]')).toContainText(
    `••••••••${secret.slice(-4)}`
  );
  // One address for now: the box gives way to how to use another.
  await expect(page.locator('[data-add-app]')).toHaveCount(0);
  await expect(
    page.getByText('A page can send events to one address for now.')
  ).toBeVisible();
  await expect(page.getByText('whsec_')).toHaveCount(0);
  await page.reload();
  expect(await page.content()).not.toContain(secret);

  await app(page).getByRole('button', { name: 'Send a test to' }).click();
  await expect(app(page)).toContainText(
    'It works: maya.app.n8n.cloud took the test.'
  );
  await expect(app(page).locator('[data-chip]')).toHaveText('Working');
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
});

test('each step that can’t be undone asks first and says what it did', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/other-apps`);
  const secret = await add(page, 'https://hook.eu1.make.com/e2e-app-401');
  await expect(once(page)).toContainText('x-make-apikey');
  await once(page)
    .getByRole('button', { name: 'Close without copying' })
    .click();
  await expect(toast(page)).toHaveCount(1);
  await expect(toast(page)).toContainText('You didn’t copy the secret.');

  // Refused: what to compare, and the way out.
  await app(page).getByRole('button', { name: 'Send a test to' }).click();
  await expect(app(page).locator('[data-apps-said="failed"]')).toContainText(
    `hook.eu1.make.com refused it (401). Check that the secret there ends in ${secret.slice(-4)}.`
  );
  await expect(app(page).locator('[data-chip]')).toHaveText('Last one failed');

  // A new secret: asked, shown once, and the end on the card changes.
  await app(page)
    .getByRole('button', { name: 'Make a new secret for' })
    .click();
  const ask = page.getByRole('dialog', { name: 'Make a new secret?' });
  await expect(ask).toContainText(secret.slice(-4));
  await expectNoA11yViolations(page);
  await ask.getByRole('button', { name: 'Keep this one' }).click();
  await expect(ask).toBeHidden();
  await app(page)
    .getByRole('button', { name: 'Make a new secret for' })
    .click();
  await ask.getByText('A signature on each event').click();
  await ask.getByRole('button', { name: 'Make a new secret' }).click();
  await expect(once(page)).toContainText('webhook-signature');
  const next = (await once(page).getByLabel('Secret').innerText()).trim();
  expect(next).not.toBe(secret);
  await page.keyboard.press('Escape');
  await expect(once(page)).toHaveCount(0);
  await expect(app(page).locator('[data-app-secret]')).toContainText(
    next.slice(-4)
  );
  await expect(app(page)).toContainText('never sent');
  // What the old secret's test said is about the old secret.
  await expect(app(page).locator('[data-chip]')).toHaveText('Not tested yet');
  await expect(app(page).locator('[data-apps-said="failed"]')).toHaveCount(0);

  const change = app(page).getByRole('button', { name: 'Change what it gets' });
  await change.click();
  await app(page).getByText('Someone answers a form').last().click();
  await app(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(app(page)).toContainText('Choose at least one event');
  await app(page).getByLabel('Something is sold').check({ force: true });
  await app(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(toast(page).filter({ hasText: 'Saved' })).toBeVisible();
  await expect(change).toHaveAttribute('aria-expanded', 'false');
  await expect(change).toBeFocused();
  await expect(app(page).locator('ul')).toHaveText('Something is sold');

  // Stopped after too many failures: starting again says so, though its
  // button goes.
  d1(
    `UPDATE event_addresses SET paused_at = '2026-12-29T06:00:00.000Z' WHERE site_id IN (SELECT id FROM sites WHERE workspace_id = '${id}')`
  );
  await page.reload();
  await expect(app(page).locator('[data-chip]')).toHaveText('Stopped');
  await app(page).getByRole('button', { name: 'Start again with' }).click();
  await expect(toast(page)).toContainText('Started again');
  await expect(app(page).locator('[data-chip]')).toHaveText('Not tested yet');

  await app(page).getByRole('button', { name: 'Remove hook' }).click();
  const gone = page.getByRole('dialog', {
    name: 'Stop sending and remove it?',
  });
  await expect(gone).toBeVisible();
  await gone.getByRole('button', { name: 'Stop and remove' }).click();
  await expect(app(page)).toHaveCount(0);
  await expect(page.locator('[data-add-app]')).toBeVisible();
  await expect(
    toast(page).filter({ hasText: 'Address removed' })
  ).toBeVisible();
});

test('an editor is told who can, and sees no address', async ({
  page,
  request,
  browser,
}) => {
  const editor = newCreator();
  const id = await teamPage(page, request, newCreator(), {
    [editor]: 'editor',
  });
  const theirs = await (await browser.newContext()).newPage();
  await signInAs(theirs, editor);
  await theirs.goto(`${APP}/sites/${id}/other-apps`);
  await expect(
    theirs.getByText(
      'Only the owner and admins can send this page’s events to other apps.'
    )
  ).toBeVisible();
  await expect(theirs.locator('[data-add-app]')).toHaveCount(0);
});
