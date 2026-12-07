// The email to a creator whose live page Levuche took offline because
// Buildbase took its payment back or the time it was bought for ended
// (#282). The billing webhook (./billing-events.ts) hands each takedown
// here after its D1 batch is written, and the route runs it after the
// answer (Next's `after`), so the webhook answers and the page stays down
// however the email goes. Only the `offline` outcome sends one: never a
// page that wasn't live, a kept or ignored event, or a replay.
//
// The address is the workspace owner's (the person who made the page), or,
// when the owner has none, the first admin's, read with the org API key
// from Buildbase's organization API: GET /api/workspaces/{id}, which needs
// `workspaces` read on the key's API role (docs/DEPLOY.md). The app keeps no
// emails itself. Off when BUILDBASE_API_TOKEN isn't set. Never throws, and
// logs only the step and Buildbase's status, never an address.
//
// No Next.js and relative imports only, so it's tested in plain Node
// (src/lib/billing-email.test.ts).
import type { D1Database } from '@cloudflare/workers-types';
import { holdWords, type Takedown } from './billing-events.ts';
import { siteAddress } from './handle.ts';
import { ROLE } from './permissions.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

/** What became of the email (logged with the event id). */
export type BillingEmailResult =
  /** Buildbase queued it (or answered a repeat of the same key). */
  | 'sent'
  /** No org API key: creator emails are off. */
  | 'off'
  /** The page is back online or has no address: nothing to tell. */
  | 'no-page'
  /** No owner or admin address could be read from Buildbase. */
  | 'no-address'
  /** Buildbase refused the send or couldn't be reached. */
  | 'failed';

export interface BillingEmailSettings {
  /** The org API key and server, or null when emails are off. */
  config: EmailConfig | null;
  /** The app's address, without a trailing slash, for the link to Home. */
  appUrl: string;
  fetchFn?: typeof fetch;
}

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

const addressOf = (value: unknown) =>
  typeof value === 'string' && value.length <= 254 && EMAIL.test(value.trim())
    ? value.trim()
    : null;

/** The person a workspace row names, as an object or a bare id. */
type Person = { _id?: unknown; email?: unknown; role?: unknown } | string;

/**
 * Who to tell, from Buildbase's workspace (GET /api/workspaces/{id}): the
 * owner (`createdBy`), else the first admin with an address. Null when the
 * workspace can't be read or names no address.
 */
export async function creatorAddress(
  config: EmailConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch
): Promise<string | null> {
  let body: { createdBy?: Person | null; users?: Person[] };
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/workspaces/${encodeURIComponent(workspaceId)}`,
      {
        headers: { authorization: `Bearer ${config.token}` },
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) {
      console.error('billing-email-failed', 'lookup', response.status);
      return null;
    }
    body = (await response.json()) as typeof body;
  } catch {
    console.error('billing-email-failed', 'lookup', 'network');
    return null;
  }
  const users = Array.isArray(body?.users) ? body.users : [];
  const owner = body?.createdBy;
  const ownerId = typeof owner === 'string' ? owner : owner?._id;
  const ownerRow =
    typeof owner === 'object' && owner
      ? owner
      : users.find((one) => typeof one === 'object' && one._id === ownerId);
  const fromOwner =
    typeof ownerRow === 'object' && ownerRow ? addressOf(ownerRow.email) : null;
  if (fromOwner) return fromOwner;
  for (const one of users)
    if (typeof one === 'object' && one.role === ROLE.admin) {
      const address = addressOf(one.email);
      if (address) return address;
    }
  return null;
}

/** The email: the page's address, why it's offline, and what to do. */
export function offlineMessage(input: {
  handle: string;
  reason: string;
  appUrl: string;
}) {
  const address = siteAddress(input.handle);
  return {
    subject: `Your page ${address} is offline`,
    text: [
      'Hi,',
      `We’ve taken your page ${address} offline. ${holdWords(input.reason)}`,
      'Visitors see that it isn’t available for now. Your draft, versions and link are all kept, so nothing is lost.',
      `To bring it back at the same link, open your page’s Home in Levuche, choose Buy your page, then Put back online: ${input.appUrl}`,
    ].join('\n\n'),
  };
}

/** Buildbase's idempotency key for this takedown's email. */
export const offlineEmailKey = (eventId: string) =>
  `billing-${eventId}-creator`;

/**
 * Tells the page's creator, once per event: the page must still be offline
 * with its hold (it may have been bought and put back meanwhile), then the
 * address is read from Buildbase and the email sent with the event's key.
 * Never throws.
 */
export async function tellCreatorOffline(
  db: D1Database,
  takedown: Takedown,
  settings: BillingEmailSettings
): Promise<BillingEmailResult> {
  const { config, appUrl, fetchFn = fetch } = settings;
  let result: BillingEmailResult;
  try {
    result = await tell();
  } catch {
    console.error('billing-email-failed', 'unexpected');
    result = 'failed';
  }
  console.log(
    JSON.stringify({
      message: 'Billing email to the creator',
      id: takedown.eventId,
      result,
    })
  );
  return result;

  async function tell(): Promise<BillingEmailResult> {
    if (!config) return 'off';
    const page = await db
      .prepare(
        `SELECT h.handle FROM sites s
         JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.id = ?1 AND s.workspace_id = ?2 AND s.status = 'offline'
         AND s.billing_hold IS NOT NULL`
      )
      .bind(takedown.siteId, takedown.workspaceId)
      .first<{ handle: string }>();
    if (!page) return 'no-page';
    const to = await creatorAddress(config, takedown.workspaceId, fetchFn);
    if (!to) return 'no-address';
    const sent = await sendTransactionalEmail(
      config,
      {
        to,
        ...offlineMessage({
          handle: page.handle,
          reason: takedown.reason,
          appUrl,
        }),
      },
      offlineEmailKey(takedown.eventId),
      'billing-email-failed',
      fetchFn
    );
    return sent ? 'sent' : 'failed';
  }
}
