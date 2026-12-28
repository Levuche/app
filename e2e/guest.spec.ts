import { randomUUID } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { MOCK, newCreator, newHandle, signInAs } from './live-page';
import { accountButton } from './shell';

// Guests (#1109): someone who tapped Continue as guest on Buildbase's
// sign-in. The stand-in Buildbase server (e2e/mock-buildbase.mjs) answers a
// guest for any session that starts "e2e-guest-": named Guest, with a
// placeholder address that the app must never show.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

const newGuest = () => `e2e-guest-${randomUUID()}`;

test('a guest makes a page, sees the banner and has no Sign out', async ({
  page,
}) => {
  await signInAs(page, newGuest());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();

  // The banner, with Save my page, on every screen of the app.
  const banner = page.locator('[data-guest-banner]');
  // With no page yet there is nothing to save, so no button (#1261).
  await expect(banner).toContainText(
    'Make a page, then add your email to keep it.'
  );
  await expect(page.locator('[data-guest-save]')).toHaveCount(0);
  // Its title shows again in the account menus, so read it in the banner.
  await expect(
    page
      .locator('div[role]', { has: banner })
      .last()
      .getByText('You’re trying Levuche as a guest')
  ).toBeVisible();

  // A guest can make a page like anyone.
  await page.getByLabel('Page name').fill('Guest page');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];

  // Counted once as a page started, for analytics and for the ad tags.
  for (const event of ['created', 'lead'])
    await expect
      .poll(() =>
        page.evaluate(
          (key) => window.sessionStorage.getItem(key),
          `lv-tracked:${id}:${event}`
        )
      )
      .toBe('1');

  // On a page, Save my page opens that page's email step.
  await expect(banner).toContainText(
    'Add your email at Buy to keep this page.'
  );
  await expect(page.locator('[data-guest-save]')).toHaveAttribute(
    'href',
    `/sites/${id}/publish?save=1`
  );

  // The account menu: Guest, no address, Save my page for Sign out.
  await (await accountButton(page, 'Guest')).click();
  await expect(
    page.locator('[data-guest-save-menu]').filter({ visible: true })
  ).toHaveAttribute('href', `/sites/${id}/publish?save=1`);
  await expect(page.getByRole('button', { name: 'Sign out' })).toHaveCount(0);
  await expectNoA11yViolations(page);
  await page.keyboard.press('Escape');

  // Buildbase's placeholder address shows nowhere.
  expect(await page.content()).not.toContain('anonymous.invalid');
});

test('away from a page, Save my page keeps the newest page, and what waits for an email says so', async ({
  page,
}) => {
  await signInAs(page, newGuest());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Guest first');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  const save = `/sites/${id}/publish?save=1`;
  const first = page.locator('[data-guest-first]');

  // Screens that aren't a page's own (#1261).
  for (const path of ['/', '/new', '/agents']) {
    await page.goto(path);
    await expect(page.locator('[data-guest-save]')).toHaveAttribute(
      'href',
      save
    );
  }

  // AI agents (#1264): the reason and the way on, with no choices to make.
  await expect(first).toContainText(
    'Save your page first, then connect an AI assistant.'
  );
  await expect(first.getByRole('link')).toHaveAttribute('href', save);
  await expect(
    page.getByRole('heading', { name: 'What your assistants may do' })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  // The editor's Ask an AI agent says the same, with no address to copy.
  await page.goto(`/sites/${id}/edit`);
  await page.locator('[data-ask-agent-open]:visible').click();
  await expect(page.locator('dialog#ask-agent')).toContainText(
    'Save your page first, then connect an AI assistant.'
  );
  await expect(page.locator('[data-ask-agent-mcp]')).toHaveCount(0);

  // Settings > Team and Payment (#1273, #1274): no button into Buildbase.
  for (const [row, words] of [
    ['team', 'Add your email first, then invite people to help.'],
    ['payment', 'Add your email to buy your page.'],
    // Under More: Google's code waits too (#1620).
    ['search', 'Add your email first, then see your searches on Google.'],
  ]) {
    await page.goto(`/sites/${id}/settings?open=${row}`);
    await expect(first.filter({ visible: true })).toContainText(words);
  }
  await expect(page.locator('[data-site-setting="users"]')).toHaveCount(0);
  await expect(page.locator('[data-site-setting="subscription"]')).toHaveCount(
    0
  );
  await expectNoA11yViolations(page);

  // Buildbase's account window (#1262, #1263): no Members, no Plan &
  // Billing, and no placeholder address.
  await (await accountButton(page, 'Guest')).click();
  await page
    .getByRole('button', { name: 'Account', exact: true })
    .filter({ visible: true })
    .click();
  const account = page.getByRole('dialog').filter({ visible: true });
  await expect(account).toBeVisible();
  await expect(account.getByText('Members', { exact: true })).toHaveCount(0);
  await expect(
    account.getByText('Plan & Billing', { exact: true })
  ).toHaveCount(0);
  expect(await page.content()).not.toContain('anonymous.invalid');
});

test('a signed-in creator sees no guest banner', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();
  await expect(page.locator('[data-guest-banner]')).toHaveCount(0);
  await (await accountButton(page)).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.locator('[data-guest-save-menu]')).toHaveCount(0);
});

/** A guest's page, ready to buy: the empty social icons and links taken off. */
async function guestPage(page: Page) {
  await signInAs(page, newGuest());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Guest buys');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`/sites/${id}/edit`);
  for (const name of ['Social icons', 'Links']) {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${name}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  return id;
}

test('a guest adds an email and a code at Buy, then pays', async ({ page }) => {
  const id = await guestPage(page);
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Buy for $9' }).click();

  // The email step takes the button's place.
  const step = page.locator('[data-guest-buy]');
  await expect(step).toContainText(
    'Where should we send your receipt and sign-in?'
  );
  await expect(page.getByRole('button', { name: 'Buy for $9' })).toBeHidden();
  await expectNoA11yViolations(page);

  // Refusals, each in its own words.
  await page.getByLabel('Email').fill('someone@throwaway.example');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(step).toContainText('Please use an email you’ll keep.');
  await page.getByLabel('Email').fill('taken@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(step).toContainText(
    'You already have a Levuche account with this email.'
  );

  await page.getByLabel('Email').fill('guest-buys@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(step).toContainText('We sent it to guest-buys@example.com');
  // Send again waits 30 seconds.
  await expect(page.locator('[data-guest-resend]')).toBeDisabled();
  await expect(page.locator('[data-guest-resend]')).toContainText(/in \d+s/);

  await page.getByLabel('6-digit code').fill('111111');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(step).toContainText('That code isn’t right.');
  await expect(page.getByLabel('6-digit code')).toHaveAttribute(
    'aria-invalid',
    'true'
  );

  // The right code: an account now, and the checkout opens for the page.
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $9.00' })).toBeVisible();
  await page.getByRole('button', { name: 'Pay', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?done=paid`));
  await expect(page.locator('[data-guest-banner]')).toHaveCount(0);
});

test('Save my page opens the email step, and an old code has expired', async ({
  page,
}) => {
  const id = await guestPage(page);
  await page.goto(`/sites/${id}/publish?save=1`);
  await expect(page.locator('[data-guest-buy]')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeFocused();
  await page.getByLabel('Email').fill('saves-later@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').fill('000000');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.locator('[data-guest-buy]')).toContainText(
    'That code has expired.'
  );
});

test('Save my page asks for the email while the page still needs a fix', async ({
  page,
}) => {
  await signInAs(page, newGuest());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Not finished');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];

  // Its empty sections still need a fix, so it can't be bought yet.
  await page.goto(`/sites/${id}/publish?save=1`);
  const fixes = page.getByRole('heading', { name: 'Needs a fix' });
  await expect(fixes).toBeVisible();
  await expect(page.getByRole('button', { name: /^Buy for/ })).toHaveCount(0);
  const keep = page.locator('[data-guest-keep-page]');
  await expect(keep).toContainText('Where should we send your sign-in?');
  await expect(page.getByLabel('Email')).toBeFocused();
  await expectNoA11yViolations(page);

  await page.getByLabel('Email').fill('not-finished@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').fill('123456');
  await keep.getByRole('button', { name: 'Save my page' }).click();

  // An account now, on the same page, with no checkout and the same fixes.
  await expect(keep).toContainText('Your page is saved to your email.');
  await expect(page.locator('[data-guest-banner]')).toHaveCount(0);
  await expect(fixes).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?save=1$`));
});

test('a creator’s Buy has no email step', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/new');
  await page.getByLabel('Page name').fill('Creator buys');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`/sites/${id}/publish?save=1`);
  await expect(page.locator('[data-guest-buy]')).toHaveCount(0);
});

test('a guest whose email has an account signs in and keeps the page', async ({
  page,
  context,
}) => {
  const id = await guestPage(page);
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Buy for $9' }).click();
  await page.getByLabel('Email').fill('taken@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  const step = page.locator('[data-guest-buy]');
  await expect(step).toContainText(
    'You already have a Levuche account with this email. Sign in and we’ll bring this page with you.'
  );
  await expectNoA11yViolations(page);

  // The guest session ends and signing in starts; the ticket waits in a
  // cookie the page's scripts can't read. The stand-in's sign-in page would
  // send the browser straight back signed in as someone else, racing the
  // sign-in below, so it waits here as a person would.
  await page.route(`${MOCK}/hosted**`, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Sign in</title>' })
  );
  const signedOut = page.waitForResponse('**/api/auth/signout');
  const asked = page.waitForRequest(
    (one) =>
      one.method() === 'POST' && one.url().endsWith('/api/v1/auth/request')
  );
  await page
    .getByRole('button', { name: 'Sign in and keep this page' })
    .click();
  await signedOut;
  // Buildbase is told the address they typed, so its page starts with it
  // (#1126); the address is in the request's body, never in a link.
  expect((await asked).postDataJSON()).toMatchObject({
    loginHint: 'taken@example.com',
  });
  await page.waitForURL(`${MOCK}/hosted**`);
  expect(page.url()).not.toContain('taken');
  const ticket = (await context.cookies()).find(
    (one) => one.name === 'lv-move'
  );
  expect(ticket?.httpOnly).toBe(true);

  // Signing in asks Buildbase to come back to /move: the SDK keeps that in
  // the browser's storage and goes there once it sees the new session.
  // Coming back from the hosted page uses it up; the test signs in another
  // way, so it reads it and clears it here, or the SDK would go to /move a
  // second time, with the ticket gone, while Publish is still loading.
  // A page of the app's own origin with no SDK on it, so nothing uses it
  // up first.
  await page.goto('/robots.txt');
  const intents = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('saas-auth-intent'))
      .map((key) => {
        const { returnUrl } = JSON.parse(localStorage.getItem(key) ?? '{}');
        localStorage.removeItem(key);
        return new URL(returnUrl, location.href).pathname;
      })
  );
  expect(intents).toEqual(['/move']);

  // Signed in as the account they already had, wherever Buildbase lands
  // them, the page comes along into a new page of theirs.
  await signInAs(page, newCreator());
  await context.addCookies([ticket!]);
  await page.goto('/');
  await expect(page).toHaveURL(/\/sites\/[^/]+\/publish\?done=moved$/);
  const moved = page.url().split('/sites/')[1].split('/')[0];
  expect(moved).not.toBe(id);
  await expect(
    page.getByText('Your page is in your account now.')
  ).toBeVisible();
  await expect(page.locator('[data-guest-banner]')).toHaveCount(0);

  // The ticket works once.
  await context.addCookies([ticket!]);
  await page.goto('/move');
  await expect(page).toHaveURL(/\/\?moved=used$/);
  await expect(page.locator('[data-moved-note]')).toContainText(
    'That guest page has already moved into an account.'
  );
  // The note doesn't send them anywhere else, and the cookie is gone.
  expect((await context.cookies()).some((one) => one.name === 'lv-move')).toBe(
    false
  );
});

test('no move ticket lands on Your pages with the note', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto('/move');
  await expect(page).toHaveURL(/\/\?moved=missing$/);
  await expect(page.locator('[data-moved-note]')).toContainText(
    'We couldn’t find that guest page.'
  );
});

test('a guest’s Seller details wait for their email, then open (#1275)', async ({
  page,
}) => {
  const id = await guestPage(page);
  await page.goto(`/sites/${id}/selling/details`);
  const form = page.locator('form[data-seller-contact]');
  const first = form.locator('[data-seller-contact-email-first]');
  await expect(first).toContainText(
    'Add your email first, then set up selling.'
  );
  await expect(
    form.getByLabel('Email buyers write to', { exact: true })
  ).toBeDisabled();
  await expect(form.getByLabel(/^Address buyers see/)).toBeDisabled();
  await expect(
    form.getByRole('button', { name: 'Save contact details' })
  ).toHaveCount(0);
  await expectNoA11yViolations(page);

  // Save my page is the page's own email step.
  await first.getByRole('link', { name: 'Save my page' }).click();
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/publish\\?save=1$`));
  await page.getByLabel('Email').fill('sells-later@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByLabel('6-digit code').fill('123456');
  await page.getByRole('button', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Pay $9.00' })).toBeVisible();

  // An account now: the same form saves.
  await page.goto(`/sites/${id}/selling/details`);
  await expect(first).toHaveCount(0);
  await form
    .getByLabel('Email buyers write to', { exact: true })
    .fill('shop@example.com');
  await form.getByRole('button', { name: 'Save contact details' }).click();
  await expect(form.locator('[data-seller-contact-status]')).toHaveText(
    'Saved. Buyers see them once you publish.'
  );
});

test('a guest’s Put on sale is refused on the server (#1275)', async ({
  page,
}) => {
  const id = await guestPage(page);
  const answer = await page.request.post(`/api/sites/${id}/sale-card`, {
    headers: { origin: new URL(page.url()).origin },
    data: { confirmed: true, blockId: 'any' },
  });
  expect(answer.status()).toBe(403);
  expect(await answer.json()).toMatchObject({
    error: 'email_needed',
    message: 'Add your email first, then set up selling.',
  });
});

test('Hide the badge asks a guest for their email, never a checkout (#1272)', async ({
  page,
}) => {
  const id = await guestPage(page);
  await page.goto(`/sites/${id}/settings?open=footer#footer`);
  const badge = page.locator('[data-badge-setting]');
  await expect(badge).toContainText('You add your email first, then pay');
  await badge.getByRole('button', { name: /^Hide the badge for / }).click();
  await expect(badge.locator('[data-guest-buy]')).toContainText(
    'Where should we send your receipt and sign-in?'
  );
  await expect(page).toHaveURL(new RegExp(`/sites/${id}/settings`));
  await expectNoA11yViolations(page);
});
