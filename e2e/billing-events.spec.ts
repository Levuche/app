import { createHash, createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, MOCK, newCreator, signInAs, SITES } from './live-page';

// Buildbase's billing events (#282): a signed addon.revoked for a page's
// own add-on takes the live page offline, its creator sees why on Home, the
// team sees the event on /staff, and buying again puts it back. Events are
// signed with BUILDBASE_WEBHOOK_SECRET from e2e/e2e.env (made up); the
// stand-in Buildbase answers the public add-on catalog the webhook reads,
// and the workspace read and email send behind the creator's email.
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs the stand-in Buildbase server, a local database and the sites Worker.'
);

const SECRET = 'e2e-webhook-secret-not-a-real-one';
const STAFF = 'e2e-staff';

function signedEvent(event: string, data: Record<string, unknown>) {
  const id = `evt_e2e${randomUUID().replaceAll('-', '')}`;
  const body = JSON.stringify({
    id,
    event,
    timestamp: Math.floor(Date.now() / 1000),
    data,
  });
  const at = String(Math.floor(Date.now() / 1000));
  return {
    id,
    body,
    headers: {
      'content-type': 'application/json',
      'x-buildbase-event': event,
      'x-buildbase-event-id': id,
      'x-buildbase-timestamp': at,
      'x-buildbase-signature': `sha256=${createHmac('sha256', SECRET)
        .update(`${at}.${body}`)
        .digest('hex')}`,
    },
  };
}

test('a refunded page payment takes the page offline, and buying again brings it back', async ({
  page,
  request,
}) => {
  const creator = newCreator();
  await signInAs(page, creator);
  const { id, handle } = await livePage(page, request, 'Refunded shop');
  expect((await request.get(`${SITES}/${handle}`)).status()).toBe(200);

  // An unsigned delivery is refused and changes nothing.
  const forged = signedEvent('addon.revoked', { workspaceId: id });
  expect(
    (
      await request.post(`${APP}/api/webhooks/buildbase`, {
        data: forged.body,
        headers: { ...forged.headers, 'x-buildbase-signature': 'sha256=00' },
      })
    ).status()
  ).toBe(401);

  // Buildbase refunds the $9 page payment: the add-on is taken back.
  expect(
    (
      await request.post(`${MOCK}/e2e/unpaid`, { data: { workspaceId: id } })
    ).ok()
  ).toBe(true);
  const refund = signedEvent('addon.revoked', {
    workspaceId: id,
    subject: { type: 'workspace', id },
    grantIds: ['grant-levuche-page'],
    reason: 'refunded',
    offerSlug: 'levuche-page',
    offerId: 'offer-site',
  });
  const delivered = await request.post(`${APP}/api/webhooks/buildbase`, {
    data: refund.body,
    headers: refund.headers,
  });
  expect(delivered.status()).toBe(200);
  expect(await delivered.json()).toMatchObject({ outcome: 'offline' });
  // A retry of the same event is answered and does nothing more.
  const again = await request.post(`${APP}/api/webhooks/buildbase`, {
    data: refund.body,
    headers: refund.headers,
  });
  expect(await again.json()).toMatchObject({ duplicate: true });

  // The creator gets one email, after the answer, even with the retry.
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
  // The stand-in's address for this creator (e2e/mock-buildbase.mjs).
  const owner = createHash('sha256').update(creator).digest('hex').slice(0, 24);
  expect(email.to.email).toBe(`${owner}@example.com`);
  expect(email.subject).toBe(`Your page ${handle}.levuche.page is offline`);
  expect(email.text).toContain('refunded or disputed');
  expect(email.text).toContain('Put back online');
  expect(email.text).not.toContain(id);

  // Visitors see that it isn't available.
  expect((await request.get(`${SITES}/${handle}`)).status()).toBe(404);

  // The creator sees why on Home, with a way to buy it again.
  await page.goto(`${APP}/sites/${id}`);
  const notice = page.locator('[data-billing-hold="refunded"]');
  await expect(
    notice.getByRole('heading', { name: 'Your page was taken offline' })
  ).toBeVisible();
  await expect(notice).toContainText('refunded or disputed');
  await expect(
    notice.getByRole('link', { name: 'Buy your page' })
  ).toHaveAttribute('href', `/sites/${id}/publish#buy`);
  await expectNoA11yViolations(page);

  // The team sees the event and what it did.
  await signInAs(page, STAFF);
  await page.goto(`${APP}/staff`);
  await expect(
    page.locator('[data-billing-event="offline"]', { hasText: handle })
  ).toBeVisible();

  // Bought again: the creator (its admin) puts it back online, and the
  // notice goes.
  await signInAs(page, creator);
  expect(
    (await request.post(`${MOCK}/e2e/paid`, { data: { workspaceId: id } })).ok()
  ).toBe(true);
  await page.goto(`${APP}/sites/${id}`);
  await notice.getByRole('button', { name: 'Put back online' }).click();
  await expect(page.locator('[data-billing-hold]')).toHaveCount(0);
  await expect(page.locator('[data-status="live"]')).toBeVisible();
  expect((await request.get(`${SITES}/${handle}`)).status()).toBe(200);
});
