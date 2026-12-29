// Reporting a page and pausing a site (#33), against the stand-in Buildbase
// server and a local D1. The staff user is the session "e2e-staff"
// (STAFF_USER_IDS in e2e/e2e.env).
import { randomUUID } from 'node:crypto';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { openMore } from './shell';

const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
const COOKIE = 'bb-session-id-testtest';
const STAFF = 'e2e-staff';

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server and a local database.'
);

const newCreator = () => `e2e-${randomUUID()}`;
const newHandle = () => `t-${randomUUID().slice(0, 8)}`;
// Each test reports as its own visitor.
const newVisitor = () =>
  `198.51.100.${Math.floor(Math.random() * 250) + 1}, 10.0.0.${Math.floor(Math.random() * 250) + 1}`;

async function signInAs(page: Page, session: string) {
  // Leave the app first: a page still open reacts to its session ending
  // (the sign-in check navigates), which aborted the next page.goto now and
  // then ("net::ERR_ABORTED at /staff").
  await page.goto('about:blank');
  await page.context().clearCookies();
  // Start as a new person in this browser. A signed-out visit (the report
  // page) leaves Buildbase's "come back here after sign-in" note in
  // localStorage for 10 minutes, and the next signed-in page followed it
  // back to /report/<handle>, interrupting page.goto('/staff'). The session
  // route is plain JSON, so no Buildbase script runs while it's cleared.
  await page.goto(`${APP}/api/auth/session`);
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  await page.goto('about:blank');
  await page.context().addCookies([{ name: COOKIE, value: session, url: APP }]);
}

/** A live site: made, emptied of blocks still to fill in, bought, published. */
async function liveSite(page: Page, request: APIRequestContext, name: string) {
  const handle = newHandle();
  await page.goto('/new');
  await page.getByLabel('Page name').fill(name);
  await page.getByLabel('Address').fill(handle);
  await page.getByRole('button', { name: 'Make the page' }).click();
  // A new page opens on its design (#18); these tests start from Home.
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit\?tab=design&start=1$/);
  await page.goto(page.url().replace(/\/edit\?tab=design&start=1$/, ''));
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  const id = page.url().split('/sites/')[1];
  await page.goto(`/sites/${id}/edit`);
  for (const block of ['Social icons', 'Links']) {
    await page.getByRole('button', { name: block, exact: true }).click();
    await page.getByRole('button', { name: `Remove ${block}` }).click();
    await expect(page.locator('[data-save]')).toHaveText('Saved');
  }
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Version 1 is live.'
  );
  return { id, handle };
}

async function report(
  page: Page,
  handle: string,
  reason: string,
  details = ''
) {
  await page.goto(`/report/${handle}`);
  await page.getByLabel(reason).check();
  if (details) await page.getByLabel('More details (optional)').fill(details);
  await page.getByRole('button', { name: 'Send report' }).click();
  await page.waitForURL(/done=/);
}

// On the redesign pictures branch, the paused card is kept as pictures too
// (app#949), at a phone and a desktop width.
const PICTURES = (process.env.GITHUB_REF_NAME ?? '').startsWith(
  'docs/redesign'
);
async function pictureOf(
  page: Page,
  what: ReturnType<Page['locator']>,
  name: string
) {
  if (!PICTURES) return;
  const size = page.viewportSize();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await what.screenshot({
      path: `test-results/help-pictures/redesign/${name}-${width}-light.png`,
    });
  }
  if (size) await page.setViewportSize(size);
}

test('anyone can report a live page, once a day', async ({ page, request }) => {
  await signInAs(page, newCreator());
  const { handle } = await liveSite(page, request, 'Reported shop');

  // A visitor with no account.
  await page.context().clearCookies();
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': newVisitor() });
  await page.goto(`/report/${handle}?page=`);
  await expect(
    page.getByRole('heading', { name: 'Report a page', level: 1 })
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await report(page, handle, 'Spam or a scam', 'It asks for card numbers.');
  await expect(page.getByRole('status')).toHaveText(
    'Thanks. Your report reached the Levuche team, and we’ll look at it.'
  );
  await report(page, handle, 'Something else');
  await expect(page.getByRole('status')).toHaveText(
    'You’ve already reported this page today. The Levuche team has it.'
  );

  // A page that isn't live has nothing to report.
  await page.goto(`/report/${newHandle()}`);
  await expect(page.getByText('so there’s nothing to report')).toBeVisible();
});

test('the team pauses a reported site, the creator appeals, the team unpauses', async ({
  page,
  request,
}) => {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await liveSite(page, request, 'Paused shop');

  await page.context().clearCookies();
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': newVisitor() });
  await report(
    page,
    handle,
    'Pretending to be someone else',
    'Not their name.'
  );

  // Someone who isn't staff can't open the team's screen.
  await signInAs(page, creator);
  expect((await page.goto('/staff'))?.status()).toBe(404);

  await signInAs(page, STAFF);
  await page.goto('/staff');
  const reported = page.locator(`[data-reported="${handle}"]`);
  await expect(reported).toContainText('Pretending to be someone else');
  await expect(reported).toContainText('Not their name.');
  await expectNoA11yViolations(page);

  // The copy as reported.
  await reported
    .getByRole('link', { name: 'See version 1 as reported' })
    .click();
  await expect(page.locator('[data-block="creator-header"]')).toContainText(
    'Paused shop'
  );
  await page.goBack();

  await reported
    .getByLabel('Note to the creator (optional)')
    .fill('Use your own name.');
  await reported.getByRole('button', { name: `Pause ${handle}` }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'The site is paused. Its creator sees why.'
  );
  await expect(page.locator(`[data-paused="${handle}"]`)).toBeVisible();
  await expect(page.locator(`[data-reported="${handle}"]`)).toHaveCount(0);

  // The creator sees why, and asks the team to look again.
  await signInAs(page, creator);
  await page.goto(`/sites/${id}`);
  const notice = page.locator('[data-paused-notice]');
  await expect(notice).toContainText('pretending to be someone else');
  await expect(notice).toContainText('Use your own name.');
  await expect(page.locator('[data-status]')).toHaveText('Paused by Levuche');
  await expectNoA11yViolations(page);
  await pictureOf(page, notice, 'paused-card');
  await notice
    .getByLabel(
      'If you think this is a mistake, tell us why and we’ll look again.'
    )
    .fill('It is my stage name.');
  await notice.getByRole('button', { name: 'Ask us to look again' }).click();
  await expect(notice).toContainText('We got your request on');
  await pictureOf(page, notice, 'paused-card-sent');

  await signInAs(page, STAFF);
  await page.goto('/staff');
  const paused = page.locator(`[data-paused="${handle}"]`);
  await expect(paused.locator('[data-appeal]')).toContainText(
    'It is my stage name.'
  );
  await paused.getByRole('button', { name: `Unpause ${handle}` }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'The site is back as it was before the pause.'
  );
  const log = page.locator('[data-log]');
  await expect(log.filter({ hasText: handle }).first()).toContainText(
    'Unpaused'
  );
  // hasText ignores case, so anchor it: "Unpaused" holds "paused" too.
  await expect(
    log
      .filter({ hasText: handle })
      .filter({ has: page.locator('[data-log-what]', { hasText: /^Paused$/ }) })
  ).toHaveCount(1);

  await signInAs(page, creator);
  await page.goto(`/sites/${id}`);
  await expect(page.locator('[data-status]')).toHaveText('Live');
});

test('unpausing a page that sells says its seller is still paused', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id, handle } = await liveSite(page, request, 'Paused seller');
  expect(
    (
      await request.post(`${MOCK}/e2e/seller`, {
        data: { workspaceId: id, state: 'ready' },
      })
    ).ok()
  ).toBe(true);
  await page.context().clearCookies();
  await page.setExtraHTTPHeaders({ 'X-Forwarded-For': newVisitor() });
  await report(page, handle, 'Something else');

  await signInAs(page, STAFF);
  await page.goto('/staff');
  await page.getByRole('button', { name: `Pause ${handle}` }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'The site is paused. Its creator sees why.'
  );
  await page.getByRole('button', { name: `Unpause ${handle}` }).click();
  // Only Buildbase's console lifts a seller's pause.
  await expect(page.getByRole('status').first()).toContainText(
    'its seller is still paused in Buildbase'
  );
});

test('the team sends a test alert', async ({ page }) => {
  // Nobody else sees the button or its answer.
  await signInAs(page, newCreator());
  expect((await page.goto('/staff?done=alert-sent'))?.status()).toBe(404);

  await signInAs(page, STAFF);
  await page.goto('/staff');
  await expect(
    page.getByText(
      'It writes one made-up error, so an alert email should come.'
    )
  ).toBeVisible();
  await page.getByRole('button', { name: 'Send a test alert' }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    'Test alert sent. The email can take a few minutes.'
  );
  await expect(page).toHaveURL(/\/staff\?done=alert-sent$/);
  await expectNoA11yViolations(page);

  await page.goto('/staff?done=alert-failed');
  await expect(page.getByRole('status').first()).toHaveText(
    'That didn’t send. Try again.'
  );
});

test('the team gets one email per reported site a day, and staff see the count', async ({
  page,
  request,
}) => {
  const creator = newCreator();
  await signInAs(page, creator);
  const { handle } = await liveSite(page, request, 'Alerted shop');

  // Two visitors report the same site, each with an address of its own.
  for (const reason of ['Spam or a scam', 'Adult content']) {
    await page.context().clearCookies();
    await page.setExtraHTTPHeaders({ 'X-Forwarded-For': randomUUID() });
    await report(page, handle, reason, 'Private words from the visitor.');
    await expect(page.getByRole('status')).toContainText(
      'reached the Levuche team'
    );
  }

  // The email goes out after the visitor's answer, so wait for it.
  const sent = async () =>
    (
      (await (await request.get(`${MOCK}/e2e/emails`)).json()) as {
        to: { email: string };
        subject: string;
        text: string;
      }[]
    ).filter((one) => one.subject.includes(`${handle}.levuche.page`));
  await expect.poll(async () => (await sent()).length).toBe(1);
  const [email] = await sent();
  expect(email.to.email).toBe('team@example.com');
  expect(email.text).toContain('Spam or a scam');
  expect(email.text).toContain('/staff');
  // Nothing the visitor wrote leaves the app.
  expect(email.text).not.toContain('Private words');

  // Only the team sees the team's places in the menu (app#839), which lead
  // to the reports screen, with the open count.
  await page.setExtraHTTPHeaders({});
  await signInAs(page, creator);
  await page.goto('/');
  await expect(page.locator('[data-team-places]')).toHaveCount(0);
  await signInAs(page, STAFF);
  await page.goto('/');
  await openMore(page);
  await expect(page.getByRole('link', { name: 'Showcases' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Growth' })).toBeVisible();
  const link = page.getByRole('link', {
    name: /^Reports and pauses\s*,\s*\d+\s*open$/,
  });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/staff$/);
  await expect(page.locator(`[data-reported="${handle}"]`)).toBeVisible();
});
