import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, newCreator, newHandle, signInAs } from './live-page';
import { openMore } from './shell';

// The Levuche team's lead dashboard (owner's plan, 10 Dec 2026, phase 1)
// against the stand-in Buildbase server and the local D1. The staff user
// is the session "e2e-staff" (STAFF_USER_IDS in e2e/e2e.env). Skipped on a
// deployed preview. Every handle here is made up.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server and a local database'
);

const STAFF = 'e2e-staff';
const unique = () => `e2e_${Date.now().toString(36)}`;

test('G1, G2: outsiders get nothing from the screens or the API', async ({
  page,
  request,
}) => {
  const signedOut = await request.get(`${APP}/api/staff/leads`);
  expect(signedOut.status()).toBe(401);
  await signInAs(page, newCreator());
  expect((await page.goto(`${APP}/staff/leads`))?.status()).toBe(404);
  expect((await page.goto(`${APP}/staff/leads/new`))?.status()).toBe(404);
  const api = await page.request.get(`${APP}/api/staff/leads`);
  expect(api.status()).toBe(403);
  expect(await api.json()).toEqual({ error: 'Not allowed.' });
  const post = await page.request.post(`${APP}/api/staff/leads`, {
    data: { displayName: 'X', accounts: [{ link: 'https://x.com/x' }] },
  });
  expect(post.status()).toBe(403);
});

test('A1, A3, B1, B3: the team adds a lead, is stopped at a duplicate and moves it along', async ({
  page,
}) => {
  const handle = unique();
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff/leads`);
  // The team's screens are in the menu, under More on a phone (app#839).
  await openMore(page);
  await expect(page.getByRole('link', { name: 'Leads' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('[data-add-lead]').click();
  await expect(page).toHaveURL(/\/staff\/leads\/new$/);

  await page.getByLabel('Name, as the creator shows it').fill('E2E Creator');
  await page.getByLabel('Niche').fill('Finance');
  const row = page.locator('[data-account-row="0"]');
  await row
    .getByLabel('Link or handle')
    .fill(`https://www.instagram.com/${handle}/?igsh=abc`);
  await row.getByLabel('Followers').click();
  await expect(row.getByLabel('Platform')).toHaveValue('instagram');
  await row.getByLabel('Followers').fill('12.4k');
  await page.getByRole('button', { name: 'Add another account' }).click();
  await page
    .locator('[data-account-row="1"]')
    .getByLabel('Link or handle')
    .fill(`https://www.youtube.com/@${handle.replace(/_/g, '')}`);
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Save lead' }).click();

  await expect(page).toHaveURL(/\/staff\/leads\/[0-9a-f-]+\?done=created$/);
  const leadUrl = page.url().replace(/\?.*$/, '');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'E2E Creator'
  );
  await expect(
    page.locator(`[data-account="instagram:${handle}"]`)
  ).toBeVisible();
  await expect(
    page.locator('[data-lead-history] [data-event="created"]')
  ).toBeVisible();
  await expectNoA11yViolations(page);

  // A3, A4: the same account typed another way saves nothing, and keeps
  // what was typed.
  await page.goto(`${APP}/staff/leads/new`);
  await page.getByLabel('Name, as the creator shows it').fill('Copy of them');
  await page
    .locator('[data-account-row="0"]')
    .getByLabel('Link or handle')
    .fill(`instagram.com/@${handle.toUpperCase()}`);
  await page.getByRole('button', { name: 'Save lead' }).click();
  const problem = page.locator('[data-lead-problem="duplicate"]');
  await expect(problem).toContainText('already in the dashboard');
  await expect(page.getByLabel('Name, as the creator shows it')).toHaveValue(
    'Copy of them'
  );
  await problem.getByRole('link', { name: 'Open that lead' }).click();
  await expect(page).toHaveURL(leadUrl);

  // B3: on hold needs a reason; B1: a move is kept in the history.
  const status = page.locator('[data-status-form]');
  await status.getByLabel('Move to').selectOption('qualified');
  await status.getByRole('button', { name: 'Change status' }).click();
  await expect(page.locator('[data-status="qualified"]').first()).toBeVisible();
  await expect(
    page.locator('[data-lead-history] [data-event="status"]')
  ).toContainText('Researched → Qualified');
  await status.getByLabel('Move to').selectOption('on_hold');
  await expect(status.getByLabel('Reason')).toHaveAttribute('required', '');
  await status.getByLabel('Reason').fill('Too small for now');
  // The day to look again is typed in words and saved as a date (app#993).
  const lookAgain = status.getByRole('textbox', { name: /^Look again on/ });
  await lookAgain.fill('1 Jun 2031');
  await lookAgain.press('Tab');
  await expect(lookAgain).toHaveValue('1 Jun 2031');
  await status.getByRole('button', { name: 'Change status' }).click();
  await expect(page.getByText('Why On hold:')).toBeVisible();
  await expect(
    page.getByText('Look again on 2031-06-01').first()
  ).toBeVisible();

  // The table finds it by handle and by status.
  await page.goto(`${APP}/staff/leads?q=%40${handle}`);
  await expect(page.locator('[data-lead-table] [data-lead]')).toHaveCount(1);
  await page.goto(`${APP}/staff/leads?status=on_hold&q=${handle}`);
  await expect(page.locator('[data-lead-table] [data-lead]')).toHaveCount(1);
  await expectNoA11yViolations(page);
});

test('A3, A7, G5: the API answers 409, 422, and refuses another site’s post', async ({
  page,
}) => {
  const handle = unique();
  await signInAs(page, STAFF);
  const make = (link: string, platform?: string) =>
    page.request.post(`${APP}/api/staff/leads`, {
      data: { displayName: 'API Creator', accounts: [{ link, platform }] },
    });
  const made = await make(`https://x.com/${handle}`);
  expect(made.status()).toBe(201);
  const { id } = await made.json();
  const again = await make(`@${handle.toUpperCase()}`, 'x');
  expect(again.status()).toBe(409);
  expect((await again.json()).leadId).toBe(id);
  expect(
    (await make('https://www.youtube.com/@someone', 'instagram')).status()
  ).toBe(422);
  const crossSite = await page.request.post(`${APP}/api/staff/leads`, {
    headers: {
      Origin: 'https://evil.example',
      'Content-Type': 'application/json',
    },
    data: {
      displayName: 'X',
      accounts: [{ link: `https://x.com/${handle}2` }],
    },
  });
  expect(crossSite.status()).toBe(403);
  const claimed = await page.request.post(
    `${APP}/api/staff/leads/${id}/status`,
    {
      data: { status: 'claimed' },
    }
  );
  expect(claimed.status()).toBe(422);

  // A DELETE has no body: it's taken from the app, refused from elsewhere.
  const added = await page.request.post(
    `${APP}/api/staff/leads/${id}/accounts`,
    { data: { link: `https://www.tiktok.com/@${handle}` } }
  );
  expect(added.status()).toBe(201);
  const detail = await (
    await page.request.get(`${APP}/api/staff/leads/${id}`)
  ).json();
  const tiktok = detail.accounts.find(
    (account: { platform: string }) => account.platform === 'tiktok'
  );
  const path = `${APP}/api/staff/leads/${id}/accounts/${tiktok.id}`;
  const elsewhere = await page.request.delete(path, {
    headers: { Origin: 'https://evil.example' },
  });
  expect(elsewhere.status()).toBe(403);
  const removed = await page.request.delete(path, {
    headers: { Origin: APP },
  });
  expect(removed.status()).toBe(200);
});

test('C1, C4 to C7, B9: a lead’s page, its showcase for TikTok, the check and the share link', async ({
  page,
}) => {
  const handle = unique();
  const address = `e2e-l${Date.now().toString(36)}`;
  // A team member of its own (an address at the team's domain): the shared
  // staff session already has a page named Page Creator from the other
  // screen sizes, and its share links count towards the ten-minute limit
  // the showcase tests also meet.
  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  const made = await page.request.post(`${APP}/api/staff/leads`, {
    data: {
      displayName: 'Page Creator',
      accounts: [{ link: `https://www.tiktok.com/@${handle}` }],
    },
  });
  expect(made.status()).toBe(201);
  const { id } = await made.json();
  // A page for them, made the usual way.
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Page Creator');
  await page.getByLabel('Address').fill(address);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);

  await page.goto(`${APP}/staff/leads/${id}`);
  const panel = page.locator('[data-lead-page]');
  await panel.getByLabel('The page’s address').fill(`${address}.levuche.page`);
  await panel.getByRole('button', { name: 'Link page' }).click();
  await expect(page.getByRole('status')).toHaveText('Page linked.');
  await expect(page.locator('[data-lead-page-site]')).toContainText(address);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // Empty account: the showcase is for the lead's TikTok.
  await panel.getByRole('button', { name: 'Make showcase' }).click();
  await expect(page.getByRole('status')).toHaveText('Showcase made.');
  await expect(page.locator('[data-lead-showcase]')).toContainText(
    `@${handle} on TikTok`
  );
  await page
    .locator('[data-lead-test]')
    .getByLabel(/What you saw/)
    .fill('Email card hidden');
  await page.getByRole('button', { name: 'Record the check' }).click();
  await expect(page.locator('[data-lead-test]')).toContainText(
    'Email card hidden'
  );
  await page.getByRole('button', { name: 'Make share link' }).click();
  await expect(page.getByRole('status')).toHaveText('Share link made.');
  const link = await page.locator('[data-share-link]').inputValue();
  expect(link).toMatch(/\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/);
  // The token is never in the history.
  await expect(page.locator('[data-lead-history]')).not.toContainText(
    link.split('/').pop()!
  );
  await expect(
    page.locator('[data-lead-history] [data-event="share_link_made"]')
  ).toHaveCount(1);
  await expectNoA11yViolations(page);

  // The API gives the same working link, and a fresh one on asking.
  const kept = await page.request.post(
    `${APP}/api/staff/leads/${id}/share-links`,
    { data: {} }
  );
  expect((await kept.json()).link).toBe(link);
  const fresh = await page.request.post(
    `${APP}/api/staff/leads/${id}/share-links`,
    { data: { fresh: true } }
  );
  const freshLink = await fresh.json();
  expect(freshLink.madeNow).toBe(true);
  expect(freshLink.link).toMatch(
    /\/showcase\/[a-z0-9-]+\/[2-9a-hjkmnp-z]{12}$/
  );

  // Do not contact: nothing more is made for them.
  const quiet = await page.request.post(`${APP}/api/staff/leads/${id}/status`, {
    data: { status: 'do_not_contact', reason: 'Asked not to be contacted' },
  });
  expect(quiet.status()).toBe(200);
  const refused = await page.request.post(
    `${APP}/api/staff/leads/${id}/share-links`,
    { data: { fresh: true } }
  );
  expect(refused.status()).toBe(423);
  await page.goto(`${APP}/staff/leads/${id}`);
  await expect(
    page.locator('[data-lead-page]').getByRole('button')
  ).toHaveCount(0);
});

test('a creator’s page can’t be linked to a lead by a team member who isn’t on it', async ({
  page,
}) => {
  const address = newHandle();
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Not the team’s');
  await page.getByLabel('Address').fill(address);
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);

  await signInAs(page, `e2e-domain-ok-${randomUUID()}`);
  const made = await page.request.post(`${APP}/api/staff/leads`, {
    data: {
      displayName: 'Page Creator',
      accounts: [{ link: `https://www.tiktok.com/@${unique()}` }],
    },
  });
  const { id } = await made.json();
  const linked = await page.request.post(`${APP}/api/staff/leads/${id}/site`, {
    data: { address },
  });
  expect(linked.status()).toBe(403);

  await page.goto(`${APP}/staff/leads/${id}`);
  const panel = page.locator('[data-lead-page]');
  await panel.getByLabel('The page’s address').fill(`${address}.levuche.page`);
  await panel.getByRole('button', { name: 'Link page' }).click();
  await expect(page.getByRole('status')).toContainText(
    'You can’t edit that page'
  );
  await expect(page.locator('[data-lead-page-site]')).toHaveCount(0);
});
