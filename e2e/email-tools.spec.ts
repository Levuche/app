import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { findLayoutProblems } from './layout';
import { APP, newCreator, signInAs, teamPage } from './live-page';
import { picture } from './picture';

// Sending newsletter sign-ups to an email tool (src/lib/email-tools.ts): the
// screen where an owner connects one, and that an editor can't. The tools are
// made up (src/test/email-tool-stand-in.mjs, loaded before the app), and how
// one answers goes by its key: "wrong", "busy". What each is asked, and each
// try, is in the unit tests, and that a sign-up on a page reaches it in
// sites/src/serve.test.ts: the sites Worker here has no made-up tools, so no
// test signs up on a page that has one. Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const KEY = 'good-made-up-e2e-key';
const card = (page: Page, tool: string) =>
  page.locator(`[data-tool="${tool}"]`);
const chip = (page: Page, tool: string) =>
  card(page, tool).locator('[data-chip]');
const toast = (page: Page) => page.locator('[data-toast]');

/** Pastes a key in a tool's box and has it checked. */
async function paste(page: Page, tool: string, key: string) {
  const form = card(page, tool).locator('[data-tool-key]');
  await form.getByLabel('Key from').fill(key);
  await form.getByRole('button', { name: 'Check the key' }).click();
}

/** Connects Kit, with its first form. */
async function connectKit(page: Page) {
  await card(page, 'kit').getByRole('button', { name: 'Connect Kit' }).click();
  await paste(page, 'kit', KEY);
  const lists = card(page, 'kit').locator('[data-tool-list]');
  await lists.getByLabel('Which form in Kit').selectOption('Studio news');
  await lists.getByRole('button', { name: 'Start sending' }).click();
  await expect(chip(page, 'kit')).toHaveText('Connected');
}

test('an owner connects an email tool: key, list, and what it says', async ({
  page,
  request,
}, info) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/settings?open=email-tools`);
  await page.getByRole('link', { name: 'Connect an email tool' }).click();
  await expect(page).toHaveURL(`${APP}/sites/${id}/email-tools`);
  await expect(page.locator('[data-tool]')).toHaveCount(5);
  await expect(page.locator('[data-chip]')).toHaveCount(0);
  await expect(page.locator('[data-policy-sentences]')).toHaveCount(0);
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);

  // Where the key is, and a wrong one is refused with what was pasted kept.
  const mailchimp = card(page, 'mailchimp');
  await picture(page, info, 'email-1-start');
  await mailchimp.getByRole('button', { name: 'Connect Mailchimp' }).click();
  await expect(mailchimp).toContainText('Create A Key');
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await picture(page, info, 'email-2-key', { at: mailchimp });
  await paste(page, 'mailchimp', 'not a key');
  await expect(mailchimp).toContainText(
    'That doesn’t look like a key from Mailchimp.'
  );
  await paste(page, 'mailchimp', 'wrong0000e2e0madeup-us21');
  await expect(mailchimp).toContainText('Mailchimp doesn’t know this key.');
  // A screen reader hears it too.
  await expect(mailchimp.locator('[data-tool-heard]')).toContainText(
    'Mailchimp doesn’t know this key.'
  );
  await expect(mailchimp.getByLabel('Key from Mailchimp')).toHaveValue(
    'wrong0000e2e0madeup-us21'
  );
  await expect(chip(page, 'mailchimp')).toHaveCount(0);

  await picture(page, info, 'email-3-wrong-key', { at: mailchimp });

  // The right one asks which list, from the account's own.
  const key = 'good0000e2e0madeup-us21';
  await paste(page, 'mailchimp', key);
  const lists = mailchimp.locator('[data-tool-list]');
  await expect(lists.locator('option')).toHaveText([
    'Choose an audience',
    'Studio news',
    'Market days',
  ]);
  await expect(chip(page, 'mailchimp')).toHaveText('Choose a list');
  await picture(page, info, 'email-4-list', { at: mailchimp });
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await lists
    .getByLabel('Which audience in Mailchimp')
    .selectOption('Market days');
  await lists.getByText('Ask people to confirm in Mailchimp').click();
  await lists.getByRole('button', { name: 'Start sending' }).click();
  await expect(
    toast(page).filter({ hasText: 'New sign-ups go to Market days' })
  ).toBeVisible();
  await expect(chip(page, 'mailchimp')).toHaveText('Connected');
  await expect(mailchimp.locator('[data-tool-goes]')).toHaveText(
    'New sign-ups go to the audience Market days, in Clay studio. They’re asked to confirm first.'
  );

  // From now on only its end.
  await expect(mailchimp).toContainText('••••••••us21');
  await page.reload();
  expect(await page.content()).not.toContain(key);
  await expect(mailchimp).toContainText('••••••••us21');

  // Words for the owner's own privacy policy.
  const words = page.locator('[data-policy-sentence="mailchimp"]');
  await expect(words).toContainText('The Rocket Science Group LLC');
  await expect(
    words.getByRole('button', { name: 'Copy the words on Mailchimp' })
  ).toBeVisible();

  await mailchimp.getByRole('button', { name: 'Check the connection' }).click();
  await expect(mailchimp.locator('[data-tools-said="said"]')).toContainText(
    'Mailchimp answers, and your audience is there.'
  );
  await picture(page, info, 'email-5-checked', { at: mailchimp });
  // Trying it before the page is live: their own address.
  await mailchimp
    .getByRole('button', { name: 'Add my email to Mailchimp as a test' })
    .click();
  await expect(mailchimp.locator('[data-tools-said="said"]')).toContainText(
    'It works: Mailchimp has '
  );
  await picture(page, info, 'email-6-my-email', { at: mailchimp });
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
});

test('what went is listed without who, and a refused key asks for a new one', async ({
  page,
  request,
}, info) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/email-tools`);
  await connectKit(page);

  // A sign-up that was given up on, put in by hand.
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  const kit = `(SELECT id FROM email_tools WHERE site_id = ${site})`;
  const [answer, send] = [randomUUID(), randomUUID()];
  const now = new Date().toISOString();
  const answers = JSON.stringify([
    {
      label: 'Newsletter sign-up',
      type: 'email',
      value: 'asha-e2e@example.com',
    },
  ]);
  d1(
    `INSERT INTO form_answers (id, site_id, page_path, block_id, version, answers)
     VALUES ('${answer}', ${site}, '', 'n1', 1, '${answers}')`
  );
  d1(
    `INSERT INTO email_tool_sends (id, connection_id, site_id, answer_id,
       made_at, state, tries, next_at, outcome, done_at)
     VALUES ('${send}', ${kit}, ${site}, '${answer}',
       '${now}', 'failed', 6, '${now}', 'down', '${now}')`
  );
  await page.reload();
  await expect(chip(page, 'kit')).toHaveText('Last one failed');
  const row = page.locator('[data-send]');
  await expect(row).toContainText('Not sent: Kit didn’t answer');
  await picture(page, info, 'email-7-failed', { at: card(page, 'kit') });
  expect(await page.content()).not.toContain('asha-e2e@example.com');
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await row.getByRole('button', { name: 'Send again to Kit' }).click();
  await expect(toast(page).filter({ hasText: 'Sent' })).toBeVisible();
  await expect(row).toContainText('Sent to Kit');
  await picture(page, info, 'email-8-sent-again', { at: row, toast: true });

  // Kit no longer knows the key: a new one, and the form is kept.
  d1(
    `UPDATE email_tools SET stopped_at = '2026-12-30T06:00:00.000Z', stopped_for = 'key' WHERE site_id = ${site}`
  );
  await page.reload();
  await expect(chip(page, 'kit')).toHaveText('Needs connecting again');
  await expect(card(page, 'kit')).toContainText(
    'Kit no longer accepts the key.'
  );
  await picture(page, info, 'email-9-needs-key', { at: card(page, 'kit') });
  await expectNoA11yViolations(page);
  await card(page, 'kit')
    .getByRole('button', { name: 'Connect again to Kit' })
    .click();
  await paste(page, 'kit', `${KEY}-two`);
  await expect(
    toast(page).filter({ hasText: 'connected again' })
  ).toBeVisible();
  await expect(card(page, 'kit').locator('[data-tool-goes]')).toContainText(
    'Studio news'
  );
  await expect(card(page, 'kit')).toContainText('••••••••-two');
});

test('sign-ups that were given up on are sent again together', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/email-tools`);
  await connectKit(page);
  const kit = card(page, 'kit');
  const again = kit.getByRole('button', { name: 'Send all again to Kit' });
  await expect(again).toHaveCount(0);
  const site = `(SELECT id FROM sites WHERE workspace_id = '${id}')`;
  for (const n of [1, 2])
    d1(
      `INSERT INTO email_tool_sends (id, connection_id, site_id, answer_id,
         made_at, state, tries, next_at, outcome, done_at)
       VALUES ('${randomUUID()}', (SELECT id FROM email_tools WHERE site_id =
         ${site}), ${site}, 'gave-up-${n}', '2099-01-01T06:00:00.000Z',
         'failed', 6, '2099-01-01T06:00:00.000Z', 'down',
         '2099-01-01T06:00:00.000Z')`
    );
  await page.reload();
  await expect(kit.locator('[data-tool-gave-up]')).toContainText(
    '2 sign-ups didn’t reach Kit.'
  );
  await expectNoA11yViolations(page);
  expect(await findLayoutProblems(page)).toEqual([]);
  await again.click();
  await expect(
    toast(page).filter({ hasText: '2 sign-ups are on their way again' })
  ).toBeVisible();
  await expect(again).toHaveCount(0);
});

test('the form is changed, and disconnecting asks first', async ({
  page,
  request,
}) => {
  const id = await teamPage(page, request, newCreator());
  await page.goto(`${APP}/sites/${id}/email-tools`);
  await connectKit(page);
  const kit = card(page, 'kit');

  await kit.getByRole('button', { name: 'Change form in Kit' }).click();
  const lists = kit.locator('[data-tool-list]');
  await expect(lists.getByLabel('Which form in Kit')).toHaveValue('101');
  await lists.getByLabel('Which form in Kit').selectOption('Market days');
  await lists.getByRole('button', { name: 'Save' }).click();
  await expect(kit.locator('[data-tool-goes]')).toContainText('Market days');
  await expect(lists).toHaveCount(0);

  await kit.getByRole('button', { name: 'Disconnect Kit' }).click();
  const ask = page.getByRole('dialog', { name: 'Disconnect Kit?' });
  await expect(ask).toContainText('Levuche deletes the key at once');
  await expectNoA11yViolations(page);
  await ask.getByRole('button', { name: 'Keep it' }).click();
  await expect(ask).toBeHidden();
  await kit.getByRole('button', { name: 'Disconnect Kit' }).click();
  await ask.getByRole('button', { name: 'Disconnect', exact: true }).click();
  await expect(
    toast(page).filter({ hasText: 'Kit is disconnected' })
  ).toBeVisible();
  await expect(chip(page, 'kit')).toHaveCount(0);
  await expect(kit.getByRole('button', { name: 'Connect Kit' })).toBeVisible();
});

test('an editor is told who can, and sees no tool', async ({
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
  await theirs.goto(`${APP}/sites/${id}/email-tools`);
  await expect(
    theirs.getByText(
      'Only the owner and admins can send this page’s sign-ups to an email tool.'
    )
  ).toBeVisible();
  await expect(theirs.locator('[data-tool]')).toHaveCount(0);
});
