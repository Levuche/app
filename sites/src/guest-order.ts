import type { OrderLink } from '../../src/lib/selling/order.ts';
import type { OrgKey } from './buy.ts';

// Asking Buildbase about one order with the link its buyer holds: reading
// it, a download, the invoice, a booking, paying the rest of a deposit.
//
// The Worker asks as this app's server
// (/api/v1/server/commerce/guest/orders), with the org API key, the order's
// token and the visitor's own address, so Buildbase counts each visitor by
// themselves and one busy visitor slows nobody else down. The key's role
// needs `marketplace_order_links`, read and update (docs/DEPLOY.md). Where
// it can't be asked that way yet, or no visitor is asking (the nightly
// look), the browser's own address for the same thing is asked instead
// (/api/v1/guest), which answers the same.

/** How long a refused key is taken as refused before it's tried again. */
const TRY_AGAIN_MS = 30 * 60_000;

/** The key Buildbase won't take here, and until when; one per isolate. */
let refused: { token: string; until: number } | null = null;

/** Forgets it: tests only. */
export const forgetRefusedKey = () => {
  refused = null;
};

export interface OrderAsk {
  /** What of the order, under it: `/downloads`, or nothing for the order. */
  path?: string;
  /** Posted as JSON; without one, it's read. */
  body?: Record<string, unknown>;
  accept?: string;
  timeoutMs: number;
}

/**
 * Whether the answer says this route isn't open to the app, rather than
 * something about the order: Buildbase's own refusals carry a `code`. The
 * press did nothing then, so asking the other way is safe.
 */
async function notOpen(answer: Response, token: string): Promise<boolean> {
  if (![401, 403, 404].includes(answer.status)) return false;
  const text = await answer
    .clone()
    .text()
    .catch(() => '');
  let body: { code?: unknown } | null = null;
  try {
    body = JSON.parse(text) as { code?: unknown } | null;
  } catch {
    // Not JSON: a server without the route.
  }
  if (typeof body?.code === 'string') return false;
  if (answer.status === 401 || body === null)
    refused = { token, until: Date.now() + TRY_AGAIN_MS };
  return true;
}

/** Buildbase's answer; throws when it gives none, as fetch does. */
export async function askOrder(
  key: OrgKey,
  link: OrderLink,
  ip: string,
  { path = '', body, accept = 'application/json', timeoutMs }: OrderAsk
): Promise<Response> {
  const ask = (address: string, headers: Record<string, string>) =>
    fetch(`${key.server}${address}/${link.orderId}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        accept,
        // In a header, never the query string (storefront.orders.get).
        'x-order-token': link.token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(timeoutMs),
    });

  const asServer =
    ip !== '' && !(refused?.token === key.token && refused.until > Date.now());
  if (asServer) {
    const answer = await ask('/api/v1/server/commerce/guest/orders', {
      Authorization: `Bearer ${key.token}`,
      'x-buyer-ip': ip,
    });
    if (!(await notOpen(answer, key.token))) return answer;
  }
  return ask(
    `/api/v1/guest/${encodeURIComponent(key.orgId)}/orders`,
    ip ? { 'X-Forwarded-For': ip } : {}
  );
}
