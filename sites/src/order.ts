// The order page (#191): /order on a creator's page, where a buyer lands
// after paying (Buildbase adds ?order=&token= to the return address) and
// where the receipt's link sends them. Read fresh each time from
// Buildbase's guest order by its token, never kept. The token opens that
// one order without signing in, so it never goes in a log, analytics or a
// Referer: every line logged here is a status, and serve.ts sends
// no-referrer with no-store.
//
// /order/file is one download: Buildbase gives a five-minute link for a
// file the order delivers now, and the buyer is sent on to it.
//
// levuche.page/order is the address Buildbase's receipt links to for every
// page: it reads the order, finds the page that sold it and sends the
// buyer on to that page's /order. When it can't, a neutral page still
// names the seller.
import type { D1Database } from '@cloudflare/workers-types';
import {
  type OrderLink,
  type OrderView,
  orderFileOf,
  orderLinkOf,
  readOrderView,
} from '../../src/lib/selling/order.ts';
import { type BuyEnv, orgOf } from './buy.ts';
import { withoutQueries } from './log.ts';

const TIMEOUT_MS = 8000;

export type OrderEnv = Pick<
  BuyEnv,
  'DB' | 'BUILDBASE_API_TOKEN' | 'BUILDBASE_SERVER_URL'
>;

/** What serve.ts answers with. */
export type OrderAnswer =
  /** The order page: an order, or none (a wrong or old link). */
  | {
      kind: 'page';
      status: number;
      order: OrderView | null;
      link: OrderLink | null;
      consent: boolean;
    }
  /** Buildbase couldn't be read: try again in a moment. */
  | { kind: 'busy' }
  /** On to a download, or to the page that sold the order. */
  | { kind: 'go'; location: string };

const none = (status = 404): OrderAnswer => ({
  kind: 'page',
  status,
  order: null,
  link: null,
  consent: false,
});

/** The guest order, read by its token; null when there's no such order. */
async function readOrder(
  env: OrderEnv,
  link: OrderLink,
  ip: string
): Promise<OrderView | null | 'busy'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await fetch(
      `${key.server}/api/v1/guest/${encodeURIComponent(key.orgId)}/orders/${link.orderId}`,
      {
        headers: {
          accept: 'application/json',
          // In a header, never the query string (storefront.orders.get).
          'x-order-token': link.token,
          ...(ip ? { 'X-Forwarded-For': ip } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (error) {
    console.error('An order could not be read', withoutQueries(String(error)));
    return 'busy';
  }
  // A wrong token reads as no such order, as Buildbase answers it.
  if (answer.status === 404 || answer.status === 400) return null;
  if (!answer.ok) {
    console.error(`An order could not be read (${answer.status})`);
    return 'busy';
  }
  return readOrderView(await answer.json().catch(() => null)) ?? 'busy';
}

/** Whether the buyer ticked the EU box at /buy for this order. */
async function consented(db: D1Database, siteId: string, orderId: string) {
  const row = await db
    .prepare(
      `SELECT 1 AS yes FROM buyer_consents
       WHERE site_id = ?1 AND order_id = ?2
       AND kind = 'digital-content-waiver' LIMIT 1`
    )
    .bind(siteId, orderId)
    .first<{ yes: 1 }>();
  return row?.yes === 1;
}

/** The workspace a site belongs to: the seller its orders must name. */
async function siteWorkspace(db: D1Database, siteId: string) {
  const row = await db
    .prepare('SELECT workspace_id AS workspaceId FROM sites WHERE id = ?1')
    .bind(siteId)
    .first<{ workspaceId: string | null }>();
  return row?.workspaceId ?? null;
}

/**
 * /order and /order/file on one site, whatever state the site is in: a
 * paused page, or a product taken off sale, still gives a buyer what they
 * paid for. An order another page sold reads as no order here.
 */
export async function serveOrder({
  request,
  url,
  env,
  siteId,
  file,
}: {
  request: Request;
  url: URL;
  env: OrderEnv;
  siteId: string;
  /** /order/file: one download, not the page. */
  file: boolean;
}): Promise<OrderAnswer> {
  const link = orderLinkOf(url);
  if (!link) return none();
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const [order, workspaceId] = await Promise.all([
    readOrder(env, link, ip),
    siteWorkspace(env.DB, siteId),
  ]);
  if (order === 'busy') return { kind: 'busy' };
  if (!order || !workspaceId || order.workspaceId !== workspaceId)
    return none();

  if (file) {
    const wanted = orderFileOf(url);
    const known = wanted
      ? order.files.find(
          (one) =>
            one.grantId === wanted.grantId && one.fileId === wanted.fileId
        )
      : undefined;
    if (!known) return none();
    const location = await downloadLink(env, link, known, ip);
    if (location === 'busy') return { kind: 'busy' };
    return location ? { kind: 'go', location } : none();
  }

  return {
    kind: 'page',
    status: 200,
    order,
    link,
    consent: await consented(env.DB, siteId, order.id),
  };
}

/**
 * A five-minute link to one file of the order, on Buildbase's own address
 * and nowhere else; null when Buildbase won't give it (a file the order no
 * longer delivers, or its downloads used up).
 */
async function downloadLink(
  env: OrderEnv,
  link: OrderLink,
  file: { grantId: string; fileId: string },
  ip: string
): Promise<string | null | 'busy'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await fetch(
      `${key.server}/api/v1/guest/${encodeURIComponent(key.orgId)}/orders/${link.orderId}/downloads`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          accept: 'application/json',
          'x-order-token': link.token,
          ...(ip ? { 'X-Forwarded-For': ip } : {}),
        },
        body: JSON.stringify({ grantId: file.grantId, fileId: file.fileId }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (error) {
    console.error(
      'A download link could not be made',
      withoutQueries(String(error))
    );
    return 'busy';
  }
  if (answer.status === 404 || answer.status === 403) return null;
  if (!answer.ok) {
    console.error(`A download link could not be made (${answer.status})`);
    return 'busy';
  }
  const body = (await answer.json().catch(() => null)) as {
    url?: unknown;
  } | null;
  const href = typeof body?.url === 'string' ? URL.parse(body.url) : null;
  // Only Buildbase's own download address.
  return href &&
    href.origin === new URL(key.server).origin &&
    href.pathname.startsWith(`/api/v1/downloads/`)
    ? href.href
    : null;
}

/**
 * levuche.page/order, the receipt's link for every page: on to the /order
 * of the page that sold the order, or the order on a neutral page when
 * that page can't be found. `base` makes a page's address from its handle.
 */
export async function serveApexOrder({
  request,
  url,
  env,
  base,
}: {
  request: Request;
  url: URL;
  env: OrderEnv;
  base: (handle: string) => string;
}): Promise<OrderAnswer> {
  const link = orderLinkOf(url);
  if (!link) return none();
  const order = await readOrder(
    env,
    link,
    request.headers.get('CF-Connecting-IP') ?? ''
  );
  if (order === 'busy') return { kind: 'busy' };
  if (!order) return none();
  // The page that put this item on sale, in the seller's workspace: a
  // workspace may have more than one page.
  const row =
    order.workspaceId && order.itemId
      ? await env.DB.prepare(
          `SELECT h.handle FROM sale_confirmations c
           JOIN sites s ON s.id = c.site_id
           JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
           WHERE s.workspace_id = ?1 AND c.item_id = ?2
           AND s.status != 'deleted'
           ORDER BY c.confirmed_at DESC LIMIT 1`
        )
          .bind(order.workspaceId, order.itemId)
          .first<{ handle: string }>()
      : null;
  if (row) {
    const next = new URL(`${base(row.handle)}/order`);
    next.searchParams.set('order', link.orderId);
    next.searchParams.set('token', link.token);
    return { kind: 'go', location: next.href };
  }
  return { kind: 'page', status: 200, order, link, consent: false };
}
