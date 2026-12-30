import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { accountButton, openMore } from './shell';
import { WEBSITE } from './website';

// Sign-in against the stand-in Buildbase server (e2e/mock-buildbase.mjs),
// which only runs with a local build: skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);

// The same values are in e2e/mock-buildbase.mjs and e2e/e2e.env.
const COOKIE = 'bb-session-id-testtest';
const SESSION = 'e2e-session';
const signedIn = { name: COOKIE, value: SESSION, url: 'http://localhost:3100' };

test('a signed-out visitor sees only the sign-in screen', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
  // It says how signing in works before the press (#690), and the logo is
  // a link to levuche.com (#693).
  await expect(page.locator('[data-sign-in-how]')).toContainText(
    'a one-time code or link we send to your email'
  );
  // It says building is free and that paying comes at publish (#691).
  await expect(page.locator('[data-sign-in-lead]')).toContainText(
    'Build your page for free and pay once, when you publish.'
  );
  await expect(page.locator('a[data-levuche-logo]')).toHaveAttribute(
    'href',
    /^https?:\/\//
  );
  await expect(page.getByRole('heading', { name: 'Make a page' })).toHaveCount(
    0
  );
  await expectNoA11yViolations(page);
});

// Signing in creates the account, and the Terms say creating one means
// agreeing to them, so the line and both links show beside the button (#661).
test('the sign-in screen links to the Terms and Privacy policy', async ({
  page,
}) => {
  await page.goto('/');
  const note = page.locator('[data-legal-note="account"]');
  await expect(note).toBeVisible();
  await expect(note).toContainText(
    "By continuing, you confirm you're 18 or over and agree to"
  );
  await expect(note.getByRole('link', { name: 'Terms' })).toHaveAttribute(
    'href',
    /^https:\/\/(dev\.)?levuche\.com\/terms$/
  );
  await expect(
    note.getByRole('link', { name: 'Privacy policy' })
  ).toHaveAttribute('href', /^https:\/\/(dev\.)?levuche\.com\/privacy$/);
});

// The test creator has no sites, so the app sends them on to make one
// (e2e/sites.spec.ts covers sites).
test('signing in comes back to the app', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === COOKIE);
  expect(cookie).toMatchObject({ value: SESSION, httpOnly: true });
});

// Buildbase brings everyone back to the front address; the screen then goes
// on to the page they asked for, and never reloads over it (22 Dec 2026).
test('signing in goes back to the page it started from', async ({ page }) => {
  await page.goto('/agents');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI assistants' })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/agents$/);
});

test('a session shows the app and account menu', async ({ page, context }) => {
  await context.addCookies([signedIn]);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Make a page' })
  ).toBeVisible();

  await (await accountButton(page)).click();
  // Each menu (side and More) has the address; only the open one shows.
  await expect(
    page.getByText('sam@example.com').filter({ visible: true })
  ).toBeVisible();
  // The AI agents screen, with agents on in the e2e build: a place in the
  // menu beside the account (app#839).
  await expect(
    page.getByRole('link', { name: 'AI assistants' })
  ).toHaveAttribute('href', '/agents');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  // Levuche's own Terms and Privacy policy are a tap away in the app (#699).
  for (const [name, path] of [
    ['Terms', '/terms'],
    ['Privacy', '/privacy'],
  ]) {
    await expect(
      page.getByRole('link', { name, exact: true }).filter({ visible: true })
    ).toHaveAttribute('href', `${WEBSITE}${path}`);
  }
  await expectNoA11yViolations(page);

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeHidden();
});

test('the AI agents screen keeps what agents may do without asking', async ({
  page,
  context,
}) => {
  await context.addCookies([signedIn]);
  await page.goto('/');
  await openMore(page);
  await page.getByRole('link', { name: 'AI assistants' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'AI assistants' })
  ).toBeVisible();
  // Every group asks until the creator chooses; buying always asks.
  const live = page.getByRole('group', { name: 'Your live page' });
  await expect(
    live.getByRole('radio', { name: 'Ask me each time' })
  ).toBeChecked();
  await expect(page.locator('[data-group="billing"]')).toContainText(
    'Always asks'
  );
  await expect(page.locator('[data-agent-requests-empty]')).toBeVisible();
  await expectNoA11yViolations(page);

  await live.getByRole('radio', { name: 'Allow without asking' }).check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-agent-settings-status]')).toHaveText(
    /Saved/
  );
  await page.reload();
  await expect(
    page
      .getByRole('group', { name: 'Your live page' })
      .getByRole('radio', { name: 'Allow without asking' })
  ).toBeChecked();
  await expect(
    page
      .getByRole('group', { name: 'Deleting' })
      .getByRole('radio', { name: 'Ask me each time' })
  ).toBeChecked();
  // Back as it was, for the other tests.
  await page
    .getByRole('group', { name: 'Your live page' })
    .getByRole('radio', { name: 'Ask me each time' })
    .check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-agent-settings-status]')).toHaveText(
    /Saved/
  );
});

test('an ended session shows the sign-in screen', async ({ page, context }) => {
  await context.addCookies([{ ...signedIn, value: 'ended-session' }]);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();
});

test('signing out ends the session', async ({ page, context }) => {
  await context.addCookies([signedIn]);
  await page.goto('/');
  await (await accountButton(page)).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();
  expect((await context.cookies()).some((c) => c.name === COOKIE)).toBe(false);
});

// levuche.com reads the same session, so ending it at Buildbase is what
// signs the creator out there too: even a copy of the old cookie that a
// browser kept no longer signs anyone in.
test('signing out ends the session on levuche.com too', async ({
  page,
  context,
}) => {
  const session = `e2e-signout-${Date.now()}-${Math.random()}`;
  const theirs = { ...signedIn, value: session };
  await context.addCookies([theirs]);
  await page.goto('/');
  await (await accountButton(page)).click();
  const signedOut = page.waitForResponse('**/api/auth/signout');
  await page.getByRole('button', { name: 'Sign out' }).click();
  // allHeaders: headers() leaves out Set-Cookie.
  const cleared = (await (await signedOut).allHeaders())['set-cookie'] ?? '';
  expect(cleared).toContain(`${COOKIE}=;`);
  expect(cleared).toMatch(/Max-Age=0/i);
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();

  await context.addCookies([theirs]);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();
});

// The browser's own call that ends the session can fail (a dropped
// connection), and the SDK signs out locally all the same. The sign-out route
// ends the session at Buildbase itself, so it can't outlive signing out on
// levuche.com or in a copy of the cookie.
test('the sign-out route ends the session at Buildbase', async ({
  page,
  context,
}) => {
  const session = `e2e-route-signout-${Date.now()}-${Math.random()}`;
  const theirs = { ...signedIn, value: session };
  await context.addCookies([theirs]);
  // context.request sends the context's cookies, as the browser's call does.
  const response = await context.request.post('/api/auth/signout', {
    headers: { Origin: 'http://localhost:3100' },
    data: {},
  });
  expect(response.status()).toBe(200);
  const cleared = response
    .headersArray()
    .filter((h) => h.name.toLowerCase() === 'set-cookie')
    .map((h) => h.value)
    .join('\n');
  expect(cleared).toContain(`${COOKIE}=;`);

  await context.addCookies([theirs]);
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Sign in to Levuche' })
  ).toBeVisible();
});

test('another site cannot post to the sign-in routes', async ({ request }) => {
  for (const route of ['token', 'signout']) {
    const response = await request.post(`/api/auth/${route}`, {
      headers: {
        Origin: 'https://evil.example',
        'Sec-Fetch-Site': 'cross-site',
      },
      data: { code: 'anything' },
    });
    expect(response.status(), route).toBe(403);
  }
});

test('a wrong code is refused', async ({ request }) => {
  const response = await request.post('/api/auth/token', {
    headers: { Origin: 'http://localhost:3100' },
    data: { code: 'not-the-code' },
  });
  expect(response.status()).toBe(400);
  expect(response.headers()['set-cookie']).toBeUndefined();
});
