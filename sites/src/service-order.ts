// Custom work on the order page (#395): how the order is going, the
// buyer's own answers, the file the creator delivered and the rest of a
// deposit. The order itself is read by order.ts with the buyer's token;
// nothing here is reached without it, and neither the token nor an answer
// is ever logged.
import { pageLinkOf } from '../../src/lib/domain-reminders.ts';
import type { FileBucket } from '../../src/lib/files.ts';
import { allowedCheckout, checkoutHosts } from '../../src/lib/selling/buy.ts';
import { sellingDb } from '../../src/lib/selling/db.ts';
import type { OrderLink, OrderView } from '../../src/lib/selling/order.ts';
import {
  type KeptAnswer,
  serviceOrderStore,
} from '../../src/lib/selling/service-orders.ts';
import {
  type MailSettings,
  tellBuyer,
  tellCreator,
} from '../../src/lib/selling/service-mails.ts';
import {
  type DeliveredFile,
  isHeld,
  type ServiceOrder,
  serviceFileKey,
  type ServiceState,
  serviceStateOf,
} from '../../src/lib/selling/service-progress.ts';
import { SERVICE_TYPE } from '../../src/lib/selling/services.ts';
import { type BuyEnv, orgOf } from './buy.ts';

const TIMEOUT_MS = 8000;

export type ServiceEnv = Pick<
  BuyEnv,
  'DB' | 'BUILDBASE_API_TOKEN' | 'BUILDBASE_SERVER_URL' | 'CHECKOUT_HOSTS'
> & {
  /** The delivered files (R2). */
  FILES?: FileBucket;
  APP_URL?: string;
  SITES_PATH_HOST?: string;
};

/** How this Worker sends an order's emails; `config` null when they're off. */
export const serviceMailOf = (env: ServiceEnv): MailSettings => {
  const key = orgOf(env);
  return {
    config: key
      ? { serverUrl: key.server, token: env.BUILDBASE_API_TOKEN!.trim() }
      : null,
    appUrl: env.APP_URL || 'https://app.levuche.com',
    pageAddress: (handle) =>
      pageLinkOf(
        handle,
        env.SITES_PATH_HOST?.trim().toLowerCase() || undefined
      ),
  };
};

/** What the order page adds for custom work. */
export interface ShownService {
  state: ServiceState;
  order: ServiceOrder;
  answers: KeptAnswer[];
}

/**
 * How this page's order of custom work is going; null for any other order,
 * or one Levuche keeps nothing of. The first look at a paid order starts
 * its delivery time, as the webhook and the daily job do.
 */
export async function shownService(
  env: ServiceEnv,
  siteId: string,
  order: OrderView,
  later: (work: Promise<unknown>) => void = () => undefined,
  now = new Date()
): Promise<ShownService | null> {
  if (order.typeKey !== SERVICE_TYPE) return null;
  const store = serviceOrderStore(sellingDb(env));
  try {
    let kept = await store.read(siteId, order.id);
    if (!kept) return null;
    if (!kept.paidAt && isHeld(order.standing)) {
      const fresh = await store.paid(kept, new Date(order.paidAt ?? now));
      kept = (await store.read(siteId, order.id)) ?? kept;
      if (fresh)
        later(tellCreator(env, serviceMailOf(env), siteId, kept, 'new'));
    }
    // A deposit gets no receipt from Buildbase until all of it is paid, so
    // its buyer gets this page's address from Levuche, once.
    if (order.standing === 'part-paid')
      later(
        tellBuyer(env, serviceMailOf(env), siteId, kept, order, {
          kind: 'requested',
        })
      );
    if (order.standing === 'refunded' && !kept.refundedAt)
      await store.refunded(order.id, now);
    const state = serviceStateOf(order.standing, kept, now);
    return (
      state && {
        state,
        order: kept,
        answers: await store.answers(siteId, order.id),
      }
    );
  } catch (error) {
    // The order still shows: its money and receipt are Buildbase's.
    console.error(
      `A service order could not be read (${error instanceof Error ? error.name : 'unknown'})`
    );
    return null;
  }
}

/** The delivered file's bytes; null when there's none to give. */
export async function deliveredFile(
  env: ServiceEnv,
  siteId: string,
  order: OrderView
): Promise<{ file: DeliveredFile; body: ReadableStream; size: number } | null> {
  if (order.typeKey !== SERVICE_TYPE || !isHeld(order.standing)) return null;
  const kept = await serviceOrderStore(sellingDb(env)).read(siteId, order.id);
  if (!kept?.deliveredAt || !kept.file || !env.FILES) return null;
  const found = await env.FILES.get(serviceFileKey(kept.file.id));
  return found && { file: kept.file, body: found.body, size: found.size };
}

/**
 * Where the buyer pays the rest of a deposit when the card they left was
 * refused: Buildbase gives a checkout page for that one part, which the
 * buyer is sent to only at a checkout address the app knows. Null when
 * there's nothing to pay now, 'busy' when Buildbase can't be asked.
 */
export async function payTheRest(
  env: ServiceEnv,
  link: OrderLink,
  order: OrderView,
  ip: string
): Promise<string | null | 'busy'> {
  const part = order.parts?.payNow;
  if (!part || order.standing !== 'part-paid') return null;
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await fetch(
      `${key.server}/api/v1/guest/${encodeURIComponent(key.orgId)}/orders/${link.orderId}/parts/${part.index}/pay`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          'x-order-token': link.token,
          ...(ip ? { 'X-Forwarded-For': ip } : {}),
        },
        body: '{}',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (error) {
    console.error(
      `The rest of an order could not be paid (${error instanceof Error ? error.name : 'unknown'})`
    );
    return 'busy';
  }
  if (!answer.ok) {
    console.error(`The rest of an order could not be paid (${answer.status})`);
    return answer.status >= 500 || answer.status === 429 ? 'busy' : null;
  }
  const body = (await answer.json().catch(() => null)) as {
    url?: unknown;
  } | null;
  return typeof body?.url === 'string'
    ? allowedCheckout(body.url, checkoutHosts(env.CHECKOUT_HOSTS))
    : null;
}
