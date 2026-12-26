/**
 * Buildbase's order.paid for an order of custom work (#395): its delivery
 * time starts and the owner and admins hear of it, each once. Any other
 * order isn't kept in `service_orders`, so nothing happens for it. A deposit
 * fires order.part_paid instead, which the webhook doesn't take: the order
 * page the buyer lands on, the Requests screen and the daily job start
 * those. Never throws. Relative imports only.
 */
import { sellingDb, type SellingEnv } from './db.ts';
import { type MailSettings, tellCreator } from './service-mails.ts';
import { serviceOrderStore } from './service-orders.ts';

export async function servicePaid(
  env: SellingEnv,
  mail: MailSettings,
  orderId: string,
  at: Date
): Promise<void> {
  try {
    const store = serviceOrderStore(sellingDb(env));
    const found = await store.find(orderId);
    if (!found) return;
    // A deposit's order.paid is its last part: its time started long ago.
    if (await store.paid(found.order, at))
      found.order = (await store.read(found.siteId, orderId)) ?? found.order;
    if (!found.order.deliveredAt && !found.order.refundedAt)
      await tellCreator(env, mail, found.siteId, found.order, 'new');
  } catch (error) {
    console.error(
      'service-paid-failed',
      error instanceof Error ? error.name : 'unknown'
    );
  }
}
