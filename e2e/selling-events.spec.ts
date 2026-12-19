import { createHmac, randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { APP, livePage, newCreator, setRole, signInAs } from './live-page';

// Buildbase's selling events (#351): a signed order.disputed (open) and
// payout.failed put their notices on the page's Home for the owner and
// admins, never an editor or a viewer; the dispute's close and a later paid
// payout clear them. Events are signed with BUILDBASE_WEBHOOK_SECRET from
// e2e/e2e.env (made up).
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs a local database and the made-up webhook secret.'
);

const SECRET = 'e2e-webhook-secret-not-a-real-one';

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

const seller = (workspaceId: string) => ({
  id: `seller-${workspaceId}`,
  subject: { type: 'workspace', id: workspaceId },
  displayName: 'Made up seller',
});

const disputed = (workspaceId: string, outcome: 'won' | null) =>
  signedEvent('order.disputed', {
    order: {
      _id: `order-${workspaceId}`,
      paymentStatus: 'paid',
      seller: seller(workspaceId),
      lines: [],
      dispute: { status: outcome ?? 'needs_response', outcome },
    },
  });

const payout = (workspaceId: string, kind: 'failed' | 'paid') =>
  signedEvent(`payout.${kind}`, {
    payout: {
      id: `po_${randomUUID().slice(0, 8)}`,
      sellerId: `seller-${workspaceId}`,
      seller: seller(workspaceId),
      status: kind,
    },
  });

test('a dispute and a failed payout show on Home to the owner and admins, and go when settled', async ({
  page,
  request,
}) => {
  const creator = newCreator();
  const editor = newCreator();
  await signInAs(page, creator);
  const { id } = await livePage(page, request, 'Disputed shop');
  await setRole(request, id, editor, 'editor');

  const deliver = async (event: { body: string; headers: object }) => {
    const answer = await request.post(`${APP}/api/webhooks/buildbase`, {
      data: event.body,
      headers: event.headers as Record<string, string>,
    });
    expect(answer.status()).toBe(200);
    return answer.json();
  };

  // An unsigned delivery is refused and shows nothing.
  const forged = disputed(id, null);
  expect(
    (
      await request.post(`${APP}/api/webhooks/buildbase`, {
        data: forged.body,
        headers: { ...forged.headers, 'x-buildbase-signature': 'sha256=00' },
      })
    ).status()
  ).toBe(401);
  await page.goto(`${APP}/sites/${id}`);
  await expect(page.locator('[data-selling-notice]')).toHaveCount(0);

  const open = disputed(id, null);
  expect(await deliver(open)).toMatchObject({ outcome: 'recorded' });
  // A retry changes nothing.
  expect(await deliver(open)).toMatchObject({ duplicate: true });
  expect(await deliver(payout(id, 'failed'))).toMatchObject({
    outcome: 'recorded',
  });

  await page.goto(`${APP}/sites/${id}`);
  const dispute = page.locator('[data-selling-notice="dispute"]');
  await expect(
    dispute.getByRole('heading', { name: 'A buyer disputed an order' })
  ).toBeVisible();
  await expect(
    dispute.getByRole('link', { name: 'See your orders' })
  ).toHaveAttribute('href', `/sites/${id}/selling/orders`);
  const failed = page.locator('[data-selling-notice="payout-failed"]');
  await expect(
    failed.getByRole('heading', { name: 'Stripe couldn’t pay you out' })
  ).toBeVisible();
  await expect(
    failed.getByRole('link', { name: 'See your payouts' })
  ).toHaveAttribute('href', `/sites/${id}/selling/payouts`);
  await expectNoA11yViolations(page);

  // An editor doesn't see money notices.
  await signInAs(page, editor);
  await page.goto(`${APP}/sites/${id}`);
  await expect(page.locator('[data-status]')).toBeVisible();
  await expect(page.locator('[data-selling-notice]')).toHaveCount(0);

  // The dispute closes, won, and a later payout reaches the bank: both go.
  await deliver(disputed(id, 'won'));
  await deliver(payout(id, 'paid'));
  await signInAs(page, creator);
  await page.goto(`${APP}/sites/${id}`);
  await expect(page.locator('[data-status]')).toBeVisible();
  await expect(page.locator('[data-selling-notice]')).toHaveCount(0);
});
