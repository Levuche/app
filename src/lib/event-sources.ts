// Which of Levuche's own happenings are events for a page's other apps
// (event-sends.ts), and what each says: ids and states, never a buyer.
// Relative imports only, for both Workers and node's tests.
import type { EventName } from './event-sends.ts';
import type { SellingEvent } from './selling-events.ts';
import type { TeamNotice } from './team-notices.ts';

const PAGE: Partial<Record<TeamNotice['kind'], EventName>> = {
  published: 'page.published',
  // Visitors see another version, whichever way it came.
  'version-live': 'page.published',
  offline: 'page.offline',
  online: 'page.online',
};

/** The event a step on the page itself is, or null. */
export const pageSend = (notice: TeamNotice): EventName | null =>
  PAGE[notice.kind] ?? null;

const SELLING: Partial<Record<SellingEvent['name'], EventName>> = {
  'order.paid': 'order.paid',
  'order.refunded': 'order.refunded',
  'order.disputed': 'order.disputed',
  'order.fulfilled': 'order.sent',
  'payout.paid': 'payout.paid',
  'payout.failed': 'payout.failed',
};

/** The event one of Buildbase's selling events is, or null. */
export function sellingSend(
  event: SellingEvent
): { event: EventName; data: Record<string, string | null> } | null {
  const name = SELLING[event.name];
  if (!name) return null;
  return {
    event: name,
    data: {
      ...(event.orderId ? { order_id: event.orderId } : {}),
      ...(event.payoutId ? { payout_id: event.payoutId } : {}),
      // "full" or "partial" for a refund; "open", "won" or "lost" for a
      // dispute. The rest say it in their name.
      ...(name === 'order.refunded' || name === 'order.disputed'
        ? { status: event.state }
        : {}),
    },
  };
}
