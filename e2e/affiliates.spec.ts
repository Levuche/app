import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { APP, livePage, MOCK, newCreator, signInAs } from './live-page';

// /affiliates, where levuche.com's "Join free" leads (#571). The stand-in
// Buildbase server has no affiliate program, so the screen says the program
// isn't open and offers nothing to join. Joining itself is Buildbase's own
// card, checked on dev. A page owner's own program (app#1018) runs from
// start to finish against e2e/stand-in-affiliates.mjs. Skipped on a
// deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server.'
);

test('with no program open, /affiliates says so and offers no join', async ({
  page,
}) => {
  await signInAs(page, newCreator());
  await page.goto(`${APP}/affiliates`);
  await expect(
    page.getByRole('heading', { name: 'Affiliate program' })
  ).toBeVisible();
  await expect(page.locator('[data-affiliate-closed]')).toBeVisible();
  await expect(page.locator('[data-affiliate-join]')).toHaveCount(0);
});

test('signed out, /affiliates asks to sign in first', async ({ page }) => {
  const answer = await page.goto(`${APP}/affiliates`);
  expect(answer?.status()).toBe(401);
  await expect(page.locator('[data-affiliate-closed]')).toHaveCount(0);
});

test('a link to a program nobody runs says it isn’t open, signed in or out', async ({
  page,
}) => {
  const link = `${APP}/affiliates/join/${'a'.repeat(24)}`;
  await page.goto(link);
  await expect(page.locator('[data-join-closed]')).toBeVisible();
  await expect(page.locator('[data-join-form]')).toHaveCount(0);
  await signInAs(page, newCreator());
  await page.goto(link);
  await expect(page.locator('[data-join-closed]')).toBeVisible();
  expect((await page.goto(`${APP}/affiliates/join/nope`))?.status()).toBe(404);
});

/** The stand-in's user behind a session (mock-buildbase.mjs). */
const userIdOf = (session: string) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

/** e2e-1's text hash in e2e.env, as seller-terms.spec.ts has it. */
const E2E_1_TEXT =
  'bd4cd930be4831ecf7249cb6475f53639e06f0ce947d72b0405d84f90e35ae4f';

test('a creator starts a program, a fan asks to join, and the creator says yes (app#1018)', async ({
  page,
  request,
}, info) => {
  // Three people's worth of screens, each checked for accessibility.
  test.setTimeout(180_000);
  // A step that can't be pressed says so, instead of using up all of it.
  page.setDefaultTimeout(20_000);
  const creator = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Maya draws');
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  d1(`UPDATE ops_flags SET value = 1 WHERE name = 'selling'`);
  d1(
    `INSERT INTO consents (id, site_id, user_id, kind, doc_slug, version,
       text_hash, via)
     SELECT '${randomUUID()}', id, '${userIdOf(creator)}', 'seller-terms',
       'seller-terms', 'e2e-1', '${E2E_1_TEXT}', 'dashboard'
     FROM sites WHERE workspace_id = '${id}'`
  );
  const screen = `${APP}/sites/${id}/selling/affiliates`;
  /** Someone else's browser, off the page first so nothing signs back in. */
  const comeBackAs = async (
    cookies: Awaited<ReturnType<ReturnType<typeof page.context>['cookies']>>
  ) => {
    await page.goto('about:blank');
    await page.context().clearCookies();
    await page.context().addCookies(cookies);
  };
  // Kept with the help guides' pictures (ci.yml), to look at each screen at
  // the sizes a review wants, in light and dark. Once, on the desktop run.
  const shot = async (name: string) => {
    if (info.project.name !== 'desktop') return;
    const was = page.viewportSize();
    for (const [width, colorScheme] of [
      [320, 'light'],
      [390, 'light'],
      [390, 'dark'],
      [1024, 'light'],
      [1440, 'light'],
      [1440, 'dark'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      // Nothing runs off the side of the screen.
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${name} at ${width} px`
        )
        .toBeLessThanOrEqual(width);
      await page.screenshot({
        path: join(
          'test-results/help-pictures/affiliates',
          `${name}-${width}-${colorScheme}.png`
        ),
        fullPage: true,
      });
    }
    await page.emulateMedia({ colorScheme: null });
    if (was) await page.setViewportSize(was);
  };

  // Nothing yet: one thing to do.
  await page.goto(screen);
  await expect(page.locator('[data-owner-affiliates-first]')).toBeVisible();
  // On a phone too, where the menu is a row that scrolls sideways.
  await expect(
    page.locator('[data-sub-menu-item="affiliates"]:visible')
  ).toBeInViewport({ ratio: 1 });
  await expectNoA11yViolations(page, '[data-selling-screen]');
  await shot('first');
  await page.getByRole('button', { name: 'New program' }).click();
  const form = page.getByRole('dialog', { name: 'New affiliate program' });
  await expect(form).toContainText('On a $20 sale, the fan gets $4.');

  // Past what Levuche allows: said at the field, before anything is sent.
  await form.getByLabel('Name', { exact: true }).fill('Friends of the page');
  await form.getByLabel('Share of each sale').fill('60');
  await form.getByRole('button', { name: 'Start program' }).click();
  await expect(form).toContainText('Choose a share from 1% to 50%.');
  await expect(form.getByLabel('Share of each sale')).toBeFocused();
  await form.getByLabel('Share of each sale').fill('25');
  await form.getByText('People I say yes to').click();
  await expect(
    form.getByRole('radio', { name: /People I say yes to/ })
  ).toBeChecked();
  await expectNoA11yViolations(page, '#affiliate-program');
  await shot('form');
  await form.getByRole('button', { name: 'Start program' }).click();
  await expect(form).toBeHidden();
  const program = page.locator('[data-owner-program]');
  await expect(program).toContainText('25% of each sale, held for 30 days');
  await expect(program).toContainText('you say yes to each person');
  const programId = await program.getAttribute('data-owner-program');
  await expect(page.locator('[data-owner-affiliates-fans]')).toContainText(
    'No fans yet'
  );

  // Its link to join opens once the page knows the program.
  const isOpen = () =>
    JSON.stringify(
      d1(`SELECT is_open FROM owner_programs WHERE program_id = '${programId}'`)
    );
  await expect.poll(isOpen).toContain('"is_open":1');

  // The owner can't join their own, and is told why.
  const joinLink = `${APP}/affiliates/join/${programId}`;
  await page.goto(joinLink);
  await page.getByLabel(/I’m 18 or older/).check();
  await page.getByRole('button', { name: 'Agree and join' }).click();
  await expect(page.locator('[data-join-problem]')).toHaveText(
    'You help run this page, so you can’t join its program.'
  );

  // Signed out, anyone reads what it pays.
  await comeBackAs([]);
  await page.goto(joinLink);
  await expect(page.locator('[data-join-program]')).toContainText(
    '25% of each sale'
  );
  await expect(page.locator('[data-join-program]')).toContainText(
    'You’re paid through PayPal.'
  );
  await expect(
    page.getByRole('button', { name: 'Join with your email' })
  ).toBeVisible();
  await expectNoA11yViolations(page, '[data-join-program]');
  await shot('join-signed-out');

  // A fan agrees, picks a code and waits.
  const code = `FAN${randomUUID().slice(0, 6)}`.toUpperCase();
  await signInAs(page, newCreator());
  await page.goto(joinLink);
  await page.getByLabel(/I’m 18 or older/).check();
  await page.getByText('Choose your own code (optional)').click();
  await page.getByRole('textbox').fill(code);
  await page.getByRole('button', { name: 'Agree and join' }).click();
  await expect(page.locator('[data-join-status="pending"]')).toBeVisible();
  await expect(page.locator('[data-join-link]')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-join-program]');
  await shot('join-waiting');
  const fanCookies = await page.context().cookies();

  // The creator sees who waits, in the menu too, and says yes.
  await signInAs(page, creator);
  await page.goto(screen);
  await expect(
    page.locator('[data-sub-menu-item="affiliates"]:visible [data-count]')
  ).toContainText('1');
  const row = page.locator('[data-fan]');
  await expect(row).toContainText(`Code ${code}`);
  await expect(row).toContainText('Waiting for you');
  await expect(row.locator('[data-fan-paypal]')).toHaveText(
    'No PayPal address yet'
  );
  await expectNoA11yViolations(page, '[data-selling-screen]');
  await shot('fan-waiting');
  await row.locator('[data-fan-move="approve"]').click();
  await expect(row).toContainText('Active');
  await expect(
    page.locator('[data-sub-menu-item="affiliates"]:visible [data-count]')
  ).toHaveCount(0);

  // Now the fan has a link, with their code on it.
  await comeBackAs(fanCookies);
  await page.goto(joinLink);
  await expect(page.locator('[data-join-link]')).toContainText(`ref=${code}`);
  // They're paid through PayPal, once they say where.
  const paid = page.locator('[data-join-payout]');
  await expect(paid).toContainText('Your share waits here until you add');
  // The page is light, so its box is too, even on a device set to dark.
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(paid).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: null });
  await expectNoA11yViolations(page, '[data-join-program]');
  await shot('join-active');
  await paid.getByLabel('PayPal email', { exact: true }).fill('fan@e2e.test');
  await paid.getByLabel('PayPal email again').fill('fan@e2e.tes');
  await paid.getByRole('button', { name: 'Save' }).click();
  await expect(paid).toContainText('The two emails don’t match.');
  await expectNoA11yViolations(page, '[data-join-payout]');
  await shot('join-paypal');
  await paid.getByLabel('PayPal email again').fill('fan@e2e.test');
  await paid.getByRole('button', { name: 'Save' }).click();
  const goesTo = 'Your share goes to fan@e2e.test on PayPal.';
  await expect(paid).toContainText(goesTo);
  await page.reload();
  await expect(paid).toContainText(goesTo);

  // Paused: nobody new can join, and the page's own link to it closes.
  await signInAs(page, creator);
  await page.goto(screen);
  await page
    .getByRole('button', { name: 'More for Friends of the page' })
    .click();
  await page.getByRole('menuitem', { name: 'Pause program' }).click();
  await expect(program).toContainText('Paused');
  // That there's an address shows, and the address itself never does.
  await expect(row.locator('[data-fan-paypal]')).toHaveText('PayPal added');
  await expect(page.locator('body')).not.toContainText('fan@e2e.test');
  await expect(page.locator('[data-owner-program-page]')).toHaveCount(0);
  await expect.poll(isOpen).toContain('"is_open":0');

  // Whoever is in it is told, and still sees what they earned, with the
  // page itself offline too.
  const creatorCookies = await page.context().cookies();
  await comeBackAs(fanCookies);
  await page.goto(joinLink);
  await expect(page.locator('[data-join-not-open]')).toContainText(
    'This program isn’t open right now'
  );
  await expect(page.locator('[data-join-earned]')).toBeVisible();
  await shot('join-closed');
  d1(`UPDATE sites SET status = 'offline' WHERE workspace_id = '${id}'`);
  await page.goto(joinLink);
  await expect(page.locator('[data-join-not-open]')).toContainText(
    'This page isn’t live right now'
  );
  await expect(page.locator('[data-join-earned]')).toBeVisible();
  await expect(page.locator('[data-join-link]')).toHaveCount(0);
  await expectNoA11yViolations(page, '[data-join-status]');
  await shot('join-offline');
  d1(`UPDATE sites SET status = 'live' WHERE workspace_id = '${id}'`);
  await comeBackAs(creatorCookies);
  await page.goto(screen);

  // Removing a fan asks first.
  await row.getByText('More actions').click();
  await row.locator('[data-fan-move="ban"]').click();
  const sure = page.getByRole('dialog', { name: /^Remove / });
  await expect(sure).toContainText('Levuche checks');
  await sure.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(row).toContainText('Removed');
});
