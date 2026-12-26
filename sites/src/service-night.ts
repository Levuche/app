// The daily job's look at orders of custom work (#395), in the nightly run
// (worker.ts): starts the delivery time of an order whose payment nothing
// noticed, sends each email that hasn't gone yet (New request, Your order
// is ready, Due and Late), forgets checkouts nobody paid, and deletes
// answers 180 days after the work was delivered or refunded.
//
// Every order is read again from Buildbase with its own token before anyone
// is told anything, so a request refunded elsewhere gets no reminder. A few
// orders a night for each email: the rest wait for the next. Never throws,
// and logs counts only.
import { sellingDb } from '../../src/lib/selling/db.ts';
import { tellBuyer, tellCreator } from '../../src/lib/selling/service-mails.ts';
import {
  type NightOrder,
  serviceOrderStore,
  UNPAID_KEPT_DAYS,
} from '../../src/lib/selling/service-orders.ts';
import { isHeld } from '../../src/lib/selling/service-progress.ts';
import { readOrder } from './order.ts';
import { type ServiceEnv, serviceMailOf } from './service-order.ts';

/** Orders looked at for each email in one night. */
const EACH_NIGHT = 25;

export interface ServiceNight {
  off?: 'no-key';
  failed?: string;
  /** Paid orders nothing had noticed. */
  found: number;
  /** Emails that went. */
  sent: number;
  /** Checkouts nobody paid, forgotten. */
  forgotten: number;
  /** Answers deleted, and order tokens emptied. */
  answers: number;
  tokens: number;
}

export async function runServiceNight(
  env: ServiceEnv,
  now = new Date()
): Promise<ServiceNight> {
  const night: ServiceNight = {
    found: 0,
    sent: 0,
    forgotten: 0,
    answers: 0,
    tokens: 0,
  };
  const store = serviceOrderStore(sellingDb(env));
  const mail = serviceMailOf(env);
  try {
    // First, so a night without Buildbase still deletes what it should.
    Object.assign(night, await store.clean(now));
    if (!mail.config) return { ...night, off: 'no-key' };

    /** The order as Buildbase has it now; null when it can't be read. */
    const fresh = async ({ order, token }: NightOrder) => {
      if (!token) return null;
      const read = await readOrder(env, { orderId: order.orderId, token }, '');
      return read === 'busy' ? null : { read };
    };

    for (const one of await store.night('unpaid', now, EACH_NIGHT)) {
      const seen = await fresh(one);
      if (!seen) continue;
      const { read } = seen;
      if (read && isHeld(read.standing)) {
        await store.paid(one.order, new Date(read.paidAt ?? now));
        night.found += 1;
        const paid = await store.read(one.siteId, one.order.orderId);
        // A deposit gets no receipt yet: its buyer needs the page's address.
        if (paid && read.standing === 'part-paid') {
          const told = await tellBuyer(env, mail, one.siteId, paid, read, {
            kind: 'requested',
          });
          if (told === 'sent') night.sent += 1;
        }
      } else if (read?.standing === 'refunded')
        await store.refunded(one.order.orderId, now);
      else if (
        Date.parse(one.order.createdAt) <
        now.getTime() - UNPAID_KEPT_DAYS * 86_400_000
      ) {
        await store.forget(one.order.orderId);
        night.forgotten += 1;
      }
    }

    for (const kind of ['declined', 'new', 'ready', 'due', 'late'] as const)
      for (const one of await store.night(kind, now, EACH_NIGHT)) {
        const seen = await fresh(one);
        // Buildbase can't be read: said tomorrow, when it can.
        if (!seen?.read) continue;
        if (kind !== 'declined' && !isHeld(seen.read.standing)) {
          if (seen.read.standing === 'refunded')
            await store.refunded(one.order.orderId, now);
          continue;
        }
        const result =
          kind === 'ready' || kind === 'declined'
            ? await tellBuyer(env, mail, one.siteId, one.order, seen.read, {
                kind,
              })
            : await tellCreator(env, mail, one.siteId, one.order, kind);
        if (result === 'sent') night.sent += 1;
      }
    return night;
  } catch (error) {
    return {
      ...night,
      failed: error instanceof Error ? error.name : 'unknown',
    };
  }
}
