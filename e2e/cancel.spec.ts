import { expect, type Page, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { signedEvent } from './billing-event';
import {
  APP,
  livePage,
  MOCK,
  newCreator,
  newHandle,
  setRole,
  signInAs,
  SITES,
} from './live-page';

// Cancelling something bought from Levuche within 14 days (src/lib/cancel.ts)
// against the stand-in Buildbase server: the two buttons the EU rules ask
// for, the emails, the Levuche team's list and the refund that settles it.
// Skipped on a deployed preview.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

/** Opens Settings, Payment afresh: the same address again would only scroll. */
async function openPayment(page: Page, id: string) {
  await page.goto('about:blank');
  await page.goto(`${APP}/sites/${id}/settings?open=payment#payment`);
}
const part = (page: Page) => page.locator('[data-cancel-purchases]');
const PAGE_BUTTON = 'Withdraw from contract here: Your page';

test('a page can be cancelled within 14 days, and the refund then takes it offline', async ({
  page,
  request,
}) => {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Changed my mind');
  const emails = async () =>
    (
      (await (await request.get(`${MOCK}/e2e/emails`)).json()) as {
        to: { email: string };
        subject: string;
        text: string;
      }[]
    ).filter((one) => one.subject.includes(`${handle}.levuche.page`));

  await openPayment(page, id);
  await expect(part(page)).toContainText('within 14 days of paying');
  await expect(part(page)).toContainText('You can cancel until');
  const button = part(page).getByRole('button', { name: PAGE_BUTTON });
  await expect(button).toHaveText('Withdraw from contract here');
  await expectNoA11yViolations(page);

  // Keep it changes nothing.
  await button.click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('Your page goes offline');
  await expect(sheet).toContainText('@example.com');
  await expectNoA11yViolations(page);
  await sheet.getByRole('button', { name: 'Keep it' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(button).toBeVisible();
  expect(await emails()).toHaveLength(0);

  // Confirmed: said on the screen, with one email each to the person and
  // the Levuche team, and the page stays up until it's paid back.
  await button.click();
  await sheet.getByRole('button', { name: 'Confirm withdrawal' }).click();
  await expect(part(page).getByRole('status')).toContainText(
    'We sent a confirmation to'
  );
  await expect(button).toHaveCount(0);
  await expect.poll(async () => (await emails()).length).toBe(2);
  const sent = await emails();
  const toTeam = sent.find((one) => one.to.email === 'team@example.com');
  const toPerson = sent.find((one) => one.to.email !== 'team@example.com');
  expect(toTeam?.subject).toContain('Money to pay back: Your page');
  expect(toPerson?.subject).toContain('You cancelled: Your page');
  expect(toPerson?.text).toMatch(/ at \d\d:\d\d GMT/);
  expect(toPerson?.text).not.toContain(id);
  expect((await request.get(`${SITES}/${handle}`)).status()).toBe(200);

  await openPayment(page, id);
  await expect(part(page)).toContainText('You cancelled this on');
  await expect(button).toHaveCount(0);

  // The Levuche team sees it.
  await signInAs(page, 'e2e-staff');
  await page.goto(`${APP}/staff?q=${handle}`);
  const waiting = page.locator('[data-cancellation="site"]', {
    hasText: handle,
  });
  await expect(waiting).toBeVisible();
  await expectNoA11yViolations(page);

  // Paid back in Buildbase: it leaves the list, and the page goes offline
  // with the reason.
  await request.post(`${MOCK}/e2e/unpaid`, { data: { workspaceId: id } });
  const refund = signedEvent('addon.revoked', {
    workspaceId: id,
    subject: { type: 'workspace', id },
    grantIds: ['grant-levuche-page'],
    reason: 'refunded',
    offerSlug: 'levuche-page',
    offerId: 'offer-site',
  });
  const answer = await request.post(`${APP}/api/webhooks/buildbase`, {
    data: refund.body,
    headers: refund.headers,
  });
  expect(await answer.json()).toMatchObject({ outcome: 'offline' });
  await page.goto(`${APP}/staff?q=${handle}`);
  await expect(waiting).toHaveCount(0);
  await signInAs(page, creator);
  await page.goto(`${APP}/sites/${id}`);
  await expect(page.locator('[data-billing-hold="refunded"]')).toContainText(
    'It was cancelled'
  );
});

test('after 14 days there is nothing to cancel, and an extra has its own button', async ({
  page,
  request,
}) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Two weeks later');
  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, daysAgo: 20 },
  });
  await openPayment(page, id);
  await expect(page.locator('[data-setting-row="payment"]')).toBeVisible();
  await expect(part(page)).toHaveCount(0);

  await request.post(`${MOCK}/e2e/paid`, {
    data: { workspaceId: id, feature: 'pack-media' },
  });
  await openPayment(page, id);
  await expect(part(page).locator('[data-cancel-row]')).toHaveCount(1);
  await expect(
    part(page).getByRole('button', { name: /^Withdraw from contract here: / })
  ).toBeVisible();
  await expect(
    part(page).getByRole('button', { name: PAGE_BUTTON })
  ).toHaveCount(0);
});

test('only the owner and admins see it', async ({ page, request }) => {
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Team cancels');
  const admin = newCreator();
  const editor = newCreator();
  await setRole(request, id, admin, 'admin');
  await setRole(request, id, editor, 'editor');
  await signInAs(page, admin);
  await openPayment(page, id);
  await expect(part(page)).toBeVisible();
  await signInAs(page, editor);
  await openPayment(page, id);
  await expect(page.locator('[data-setting-row="payment"]')).toBeVisible();
  await expect(part(page)).toHaveCount(0);
});

test('the 14 days are said beside the Buy button', async ({ page }) => {
  await signInAs(page, newCreator());
  await page.goto(`${APP}/new`);
  await page.getByLabel('Page name').fill('Not bought yet');
  await page.getByLabel('Address').fill(newHandle());
  await page.getByRole('button', { name: 'Make the page' }).click();
  await expect(page).toHaveURL(/\/sites\/[^/]+\/edit/);
  const id = page.url().split('/sites/')[1].split('/')[0];
  await page.goto(`${APP}/sites/${id}/publish`);
  await expect(page.locator('[data-cancel-line]')).toContainText(
    'You can cancel within 14 days of paying'
  );
});
