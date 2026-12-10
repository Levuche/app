// The order page (#191): /order on a creator's page, where a buyer lands
// after paying (Buildbase adds ?order=&token= to the return address) and
// where the receipt's link sends them. Read fresh each time from
// Buildbase's guest order by its token, never kept. The token opens that
// one order without signing in, so it never goes in a log, analytics or a
// Referer: every line logged here is a status, and serve.ts sends
// no-referrer with no-store.
//
// /order/file is one download: Buildbase gives a five-minute link for a
// file the order delivers now, and the buyer is sent on to it. It is a
// link on the order page (ui's OrderSummary draws links), so it is
// refused when the browser says another site sent it (Sec-Fetch-Site or
// Origin), and DOWNLOAD_LIMITER counts it per page and visitor before
// Buildbase is asked anything (#357). Buildbase's refusals are said on
// the order page: every download of the file used, or the file gone.
//
// /order/invoice is the order's invoice, a PDF Buildbase issues on its
// first download, passed on as it is. It is guarded and counted as a
// download is, and only a paid order that isn't refunded in full has one.
//
// levuche.page/order is the address Buildbase's receipt links to for every
// page: it reads the order, finds the page that sold it and sends the
// buyer on to that page's /order. When it can't, a neutral page still
// names the seller.
import type { D1Database } from '@cloudflare/workers-types';
import {
  type FileNote,
  hasInvoice,
  type OrderLink,
  type OrderView,
  orderFileOf,
  orderLinkOf,
  readOrderView,
} from '../../src/lib/selling/order.ts';
import { type BuyEnv, orgOf } from './buy.ts';
import type { RateLimit } from './forms.ts';
import { withoutQueries } from './log.ts';

const TIMEOUT_MS = 8000;

export type OrderEnv = Pick<
  BuyEnv,
  'DB' | 'BUILDBASE_API_TOKEN' | 'BUILDBASE_SERVER_URL'
> & {
  /** Downloads from one visitor: missing in local dev and tests. */
  DOWNLOAD_LIMITER?: RateLimit;
};

/** What serve.ts answers with. */
export type OrderAnswer =
  /** The order page: an order, or none (a wrong or old link). */
  | {
      kind: 'page';
      status: number;
      order: OrderView | null;
      link: OrderLink | null;
      consent: boolean;
      /** A download that wasn't given, and why. */
      fileNote?: FileNote;
    }
  /** Buildbase couldn't be read: try again in a moment. */
  | { kind: 'busy' }
  /** Too many downloads from this visitor: try again in a minute. */
  | { kind: 'slow' }
  /** The order's invoice, a PDF. */
  | { kind: 'invoice'; pdf: ArrayBuffer }
  /** Refused before anything was read: a status and nothing drawn. */
  | { kind: 'refused'; status: number }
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
  invoice = false,
}: {
  request: Request;
  url: URL;
  env: OrderEnv;
  siteId: string;
  /** /order/file: one download, not the page. */
  file: boolean;
  /** /order/invoice: the order's invoice, not the page. */
  invoice?: boolean;
}): Promise<OrderAnswer> {
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  if (file || invoice) {
    // Only from the order page itself, or typed or opened from a mail.
    const site = request.headers.get('Sec-Fetch-Site');
    const origin = request.headers.get('Origin');
    if (site === 'cross-site' || (origin !== null && origin !== url.origin))
      return { kind: 'refused', status: 403 };
    if (
      env.DOWNLOAD_LIMITER &&
      !(await env.DOWNLOAD_LIMITER.limit({ key: `${siteId}:${ip}` })).success
    )
      return { kind: 'slow' };
  }
  const link = orderLinkOf(url);
  if (!link) return none();
  const [order, workspaceId] = await Promise.all([
    readOrder(env, link, ip),
    siteWorkspace(env.DB, siteId),
  ]);
  if (order === 'busy') return { kind: 'busy' };
  if (!order || !workspaceId || order.workspaceId !== workspaceId)
    return none();

  if (invoice) {
    const pdf = hasInvoice(order) ? await invoicePdf(env, link, ip) : null;
    if (pdf === 'busy') return { kind: 'busy' };
    if (pdf) return { kind: 'invoice', pdf };
    // Said on the order page, with the order still there.
    return {
      kind: 'page',
      status: 404,
      order,
      link,
      consent: await consented(env.DB, siteId, order.id),
      fileNote: 'no-invoice',
    };
  }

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
    if (location === 'used-up' || location === 'gone')
      return {
        kind: 'page',
        status: location === 'used-up' ? 403 : 410,
        order,
        link,
        consent: await consented(env.DB, siteId, order.id),
        fileNote: location,
      };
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
 * and nowhere else; 'used-up' when every download of it is used,
 * 'gone' when the order no longer gives it, null for anything else.
 */
async function downloadLink(
  env: OrderEnv,
  link: OrderLink,
  file: { grantId: string; fileId: string },
  ip: string
): Promise<string | null | 'busy' | FileNote> {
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
  if (answer.status === 404 || answer.status === 403) {
    const code = (
      (await answer.json().catch(() => null)) as { code?: unknown } | null
    )?.code;
    if (answer.status === 403 && code === 'DOWNLOAD_LIMIT_REACHED')
      return 'used-up';
    if (answer.status === 404 && code === 'FILE_NOT_FOUND') return 'gone';
    return null;
  }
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

/** The largest invoice passed on: a one-page PDF is far smaller. */
const INVOICE_MAX_BYTES = 2 * 1024 * 1024;

/**
 * The order's invoice from Buildbase (storefront.orders.invoicePdf.list),
 * only when it is a PDF of a sensible size; null when Buildbase has none.
 */
async function invoicePdf(
  env: OrderEnv,
  link: OrderLink,
  ip: string
): Promise<ArrayBuffer | null | 'busy'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await fetch(
      `${key.server}/api/v1/guest/${encodeURIComponent(key.orgId)}/orders/${link.orderId}/invoice.pdf`,
      {
        headers: {
          accept: 'application/pdf',
          'x-order-token': link.token,
          ...(ip ? { 'X-Forwarded-For': ip } : {}),
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch (error) {
    console.error(
      'An invoice could not be read',
      withoutQueries(String(error))
    );
    return 'busy';
  }
  // 409 INVOICE_UNAVAILABLE: the seller has no invoice details set up
  // (#798). The order page says the invoice isn't available, not busy.
  if (answer.status === 404 || answer.status === 400 || answer.status === 409)
    return null;
  if (!answer.ok) {
    console.error(`An invoice could not be read (${answer.status})`);
    return 'busy';
  }
  const size = Number(answer.headers.get('Content-Length') ?? 0);
  if (size > INVOICE_MAX_BYTES) return null;
  const pdf = await answer.arrayBuffer().catch(() => null);
  if (!pdf || pdf.byteLength > INVOICE_MAX_BYTES) return null;
  // A PDF opens with %PDF-, whatever its Content-Type says.
  const start = new TextDecoder().decode(new Uint8Array(pdf, 0, 5));
  return start === '%PDF-' ? pdf : null;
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
