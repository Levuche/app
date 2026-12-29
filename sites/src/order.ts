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
// Where Buildbase shows only part of an order's email a while after paying,
// it gives the invoice by email instead: /order/invoice-email is that press,
// and an old download link goes to the order page.
//
// Custom work (#395, service-order.ts): /order/work is the file its creator
// delivered, kept by Levuche and given only with the order's token, guarded
// and counted as a download is. /order/pay is a press: the buyer whose card
// was refused for the rest of a deposit goes on to pay it.
//
// A call's order (#371) shows its booking, read by the same token, and
// what its buyer may do with it now is Buildbase's to say. /order/cancel
// and /order/move ask first (GET), then a plain form posts back: only from
// this page (Origin), counted per visitor (BUY_LIMITER), with nothing read
// from it but the new time. Money is never in it: Buildbase refunds by the
// creator's rule. A refusal is said on the order page, or brings the times
// back when only the time picked was wrong.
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
import {
  type CallChange,
  type CallNote,
  changeRefusal,
  type ChangeRefusal,
  type OrderCall,
  orderChangePath,
  readOrderCall,
} from '../../src/lib/selling/booking.ts';
import { isZone } from '../../src/lib/selling/calls.ts';
import { sellingDb } from '../../src/lib/selling/db.ts';
import { TIP_TYPE } from '../../src/lib/selling/tips.ts';
import {
  type CallView,
  readSlot,
  SLOT_FIELD,
} from '../../src/lib/selling/times.ts';
import {
  type BuyEnv,
  callPages,
  fromThisSite,
  orgOf,
  readForm,
  readItem,
  readTimes,
} from './buy.ts';
import type { RateLimit } from './forms.ts';
import { askOrder } from './guest-order.ts';
import { withoutQueries } from './log.ts';
import {
  deliveredFile,
  payTheRest,
  type ServiceEnv,
  type ShownService,
  shownService,
} from './service-order.ts';

const TIMEOUT_MS = 8000;

export type OrderEnv = ServiceEnv &
  Pick<BuyEnv, 'BUY_ITEM_CACHE_SECONDS' | 'BUY_LIMITER'> & {
    /** Downloads from one visitor: missing in local dev and tests. */
    DOWNLOAD_LIMITER?: RateLimit;
  };

/** A booking's cancel or move page (#371), drawn in place of the order. */
export type OrderChange =
  | { kind: 'cancel' }
  | {
      kind: 'move';
      /** The free times, or the one picked; null when there are none. */
      times: CallView | null;
      /** The time picked is too close to now for the creator's rules. */
      tooSoon?: true;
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
      /** The product's short line (#1038), when it has one. */
      summary?: string;
      /** Custom work (#395): how it's going. */
      service?: ShownService | null;
      /** A call's zone to show (#371): the link's, else the creator's. */
      zone?: string;
      /** Its cancel or move page. */
      change?: OrderChange;
      /** Why a change wasn't made. */
      callNote?: CallNote;
    }
  /** Buildbase couldn't be read: try again in a moment. */
  | { kind: 'busy' }
  /** Too many downloads from this visitor: try again in a minute. */
  | { kind: 'slow' }
  /** The file a creator delivered (#395). */
  | { kind: 'work'; name: string; size: number; body: ReadableStream }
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
export async function readOrder(
  env: ServiceEnv,
  link: OrderLink,
  ip: string
): Promise<OrderView | null | 'busy'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await askOrder(key, link, ip, { timeoutMs: TIMEOUT_MS });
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

/** One call to an order's booking, with the order's token. */
async function askBooking(
  env: OrderEnv,
  link: OrderLink,
  ip: string,
  change?: { path: 'cancel' | 'reschedule'; body: Record<string, string> }
): Promise<Response | null> {
  const key = orgOf(env);
  if (!key) return null;
  try {
    return await askOrder(key, link, ip, {
      path: `/booking${change ? `/${change.path}` : ''}`,
      body: change?.body,
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error) {
    console.error('A booking was not reached', withoutQueries(String(error)));
    return null;
  }
}

/**
 * The booking as its buyer reads it, with what they may do now; null when
 * Buildbase has none to show yet (still being paid), 'busy' when it can't
 * be read.
 */
async function readBooking(
  env: OrderEnv,
  link: OrderLink,
  ip: string
): Promise<OrderCall | null | 'busy'> {
  const answer = await askBooking(env, link, ip);
  if (answer?.status === 404) return null;
  if (!answer?.ok) {
    if (answer) console.error(`A booking was not read (${answer.status})`);
    return 'busy';
  }
  return readOrderCall(await answer.json().catch(() => null)) ?? 'busy';
}

/** Moves or cancels the booking; what Buildbase refused, or how it went. */
async function changeBooking(
  env: OrderEnv,
  link: OrderLink,
  ip: string,
  slotStart: string | null
): Promise<'done' | ChangeRefusal> {
  const answer = await askBooking(
    env,
    link,
    ip,
    slotStart
      ? { path: 'reschedule', body: { slotStart } }
      : { path: 'cancel', body: {} }
  );
  if (!answer) return 'failed';
  const body = (await answer.json().catch(() => null)) as {
    code?: unknown;
    problems?: unknown;
    refundFailed?: unknown;
  } | null;
  if (answer.ok) return body?.refundFailed === true ? 'refund-failed' : 'done';
  // Never the order or its token: the status and Buildbase's code only.
  console.error(
    `A booking was not changed (${answer.status} ${String(body?.code ?? '')})`
  );
  return changeRefusal(
    typeof body?.code === 'string' ? body.code : null,
    Array.isArray(body?.problems) ? (body.problems as { code?: string }[]) : []
  );
}

/**
 * The summary of what was bought (#1038), as the seller has it now: an
 * order's line holds the title alone. Kept a minute, as the buy page's read
 * is. Undefined when there is none, the product is gone, or it can't be
 * read: the order shows without it. Not asked while the payment confirms
 * (the page reloads itself), nor for a tip, whose page is a thank-you.
 */
async function summaryOfOrder(
  env: OrderEnv,
  order: OrderView
): Promise<string | undefined> {
  const key = orgOf(env);
  if (
    !key ||
    !order.itemId ||
    order.standing === 'confirming' ||
    order.standing === 'not-completed' ||
    order.typeKey === TIP_TYPE
  )
    return undefined;
  try {
    const read = await readItem(env, key, {
      itemId: order.itemId,
      variantId: order.variantId ?? '',
    });
    return read?.buy.summary || undefined;
  } catch (error) {
    console.error(
      'A product’s summary could not be read',
      withoutQueries(String(error))
    );
    return undefined;
  }
}

/** Whether the buyer ticked the EU box at /buy for this order. */
async function consented(selling: D1Database, siteId: string, orderId: string) {
  const row = await selling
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
  work = false,
  pay = false,
  invoiceEmail = false,
  later,
  change = null,
  orderPath = '/order',
}: {
  request: Request;
  url: URL;
  env: OrderEnv;
  siteId: string;
  /** /order/file: one download, not the page. */
  file: boolean;
  /** /order/invoice: the order's invoice, not the page. */
  invoice?: boolean;
  /** /order/work: the file delivered for custom work (#395). */
  work?: boolean;
  /** /order/pay: the rest of a deposit, a POST with the order's link. */
  pay?: boolean;
  /** /order/invoice-email: the invoice by email, a POST with the link. */
  invoiceEmail?: boolean;
  /** Work to finish after the answer: telling the creator (#395). */
  later?: (work: Promise<unknown>) => void;
  /** /order/cancel or /order/move (#371): a booking's change. */
  change?: CallChange | null;
  /** The order page's own path on this address. */
  orderPath?: string;
}): Promise<OrderAnswer> {
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const post = request.method === 'POST';
  // A press on the order page: its link is in the form, not the address.
  const press = pay || invoiceEmail;
  if (press && !post) return { kind: 'refused', status: 405 };
  if (post && !press) {
    if (!change || !fromThisSite(request, url))
      return { kind: 'refused', status: 403 };
    if (
      env.BUY_LIMITER &&
      !(await env.BUY_LIMITER.limit({ key: `change:${siteId}:${ip}` })).success
    )
      return { kind: 'slow' };
  }
  if (file || invoice || work || press) {
    // Only from the order page itself, or typed or opened from a mail.
    const site = request.headers.get('Sec-Fetch-Site');
    const origin = request.headers.get('Origin');
    // The order page sends no referrer, so its own form says Origin: null.
    if (
      site === 'cross-site' ||
      (origin !== null &&
        origin !== url.origin &&
        !(press && origin === 'null'))
    )
      return { kind: 'refused', status: 403 };
    if (
      env.DOWNLOAD_LIMITER &&
      !(await env.DOWNLOAD_LIMITER.limit({ key: `${siteId}:${ip}` })).success
    )
      return { kind: 'slow' };
  }
  const link = press ? await postedLink(request) : orderLinkOf(url);
  if (!link) return none();
  const [order, workspaceId] = await Promise.all([
    readOrder(env, link, ip),
    siteWorkspace(env.DB, siteId),
  ]);
  if (order === 'busy') return { kind: 'busy' };
  if (!order || !workspaceId || order.workspaceId !== workspaceId)
    return none();

  if (work) {
    const found = await deliveredFile(env, siteId, order);
    return found
      ? {
          kind: 'work',
          name: found.file.name,
          size: found.size,
          body: found.body,
        }
      : {
          kind: 'page',
          status: 404,
          order,
          link,
          consent: false,
          fileNote: 'gone',
          service: await shownService(env, siteId, order, later),
        };
  }

  if (pay) {
    const location = await payTheRest(env, link, order, ip);
    if (location === 'busy') return { kind: 'busy' };
    return location
      ? { kind: 'go', location }
      : {
          kind: 'page',
          status: 409,
          order,
          link,
          consent: false,
          fileNote: 'no-payment',
          service: await shownService(env, siteId, order, later),
        };
  }

  if (invoiceEmail) {
    const sent = hasInvoice(order)
      ? await emailInvoice(env, link, ip)
      : 'no-invoice';
    if (sent === 'busy') return { kind: 'busy' };
    // Back to the order, so a reload never sends it again.
    if (sent === 'sent')
      return {
        kind: 'go',
        location: `${orderPath}?${new URLSearchParams({ order: link.orderId, token: link.token, done: INVOICE_SENT })}`,
      };
    return {
      kind: 'page',
      status: sent === 'invoice-limit' ? 429 : 404,
      order,
      link,
      consent: await consented(sellingDb(env), siteId, order.id),
      fileNote: sent,
      service: await shownService(env, siteId, order, later),
    };
  }

  // A call's booking, with what its buyer may do now. The order still
  // shows its time, from its line, when the booking can't be read.
  if (order.call) {
    const booking = await readBooking(env, link, ip);
    if (booking === 'busy' && change) return { kind: 'busy' };
    if (booking && booking !== 'busy') order.call = booking;
  }
  if (change)
    return serveChange({
      request,
      url,
      env,
      ip,
      link,
      order,
      change,
      orderPath,
    });

  if (invoice) {
    const pdf = hasInvoice(order) ? await invoicePdf(env, link, ip) : null;
    if (pdf === 'busy') return { kind: 'busy' };
    // An old link to it: the order, where it can be asked for by email.
    if (pdf === 'by-email')
      return {
        kind: 'go',
        location: `${orderPath}?${new URLSearchParams({ order: link.orderId, token: link.token })}`,
      };
    if (pdf) return { kind: 'invoice', pdf };
    // Said on the order page, with the order still there.
    return {
      kind: 'page',
      status: 404,
      order,
      link,
      consent: await consented(sellingDb(env), siteId, order.id),
      fileNote: 'no-invoice',
      service: await shownService(env, siteId, order, later),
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
        consent: await consented(sellingDb(env), siteId, order.id),
        fileNote: location,
      };
    return location ? { kind: 'go', location } : none();
  }

  const [consent, service, summary] = await Promise.all([
    consented(sellingDb(env), siteId, order.id),
    shownService(env, siteId, order, later),
    summaryOfOrder(env, order),
  ]);
  return {
    kind: 'page',
    status: 200,
    order,
    link,
    consent,
    service,
    ...(url.searchParams.get('done') === INVOICE_SENT && hasInvoice(order)
      ? { fileNote: 'invoice-sent' as const }
      : {}),
    ...(summary ? { summary } : {}),
    ...(order.call ? { zone: zoneOf(url, order.call) } : {}),
  };
}

/** `?done=` on the order page once its invoice went by email. */
const INVOICE_SENT = 'invoice';

/** The most a posted link takes: an order id and its token. */
const PAY_FORM_BYTES = 2048;

/** The order and token a Pay the rest press posts; null when it has none. */
export async function postedLink(request: Request): Promise<OrderLink | null> {
  const length = Number(request.headers.get('Content-Length') ?? 0);
  const type = request.headers.get('Content-Type') ?? '';
  if (
    length > PAY_FORM_BYTES ||
    !type.startsWith('application/x-www-form-urlencoded')
  )
    return null;
  const text = await request.text().catch(() => '');
  if (text.length > PAY_FORM_BYTES) return null;
  // Read as the page's own address gives them, with the same checks.
  return orderLinkOf(new URL(`https://levuche.page/order?${text}`));
}

/** The zone a booking shows in: the link's, else the creator's. */
const zoneOf = (url: URL, call: OrderCall) => {
  const asked = url.searchParams.get('tz');
  return isZone(asked) ? asked : call.timeZone;
};

/** /order/cancel and /order/move on a call's order (#371). */
async function serveChange({
  request,
  url,
  env,
  ip,
  link,
  order,
  change,
  orderPath,
}: {
  request: Request;
  url: URL;
  env: OrderEnv;
  ip: string;
  link: OrderLink;
  order: OrderView;
  change: CallChange;
  orderPath: string;
}): Promise<OrderAnswer> {
  const { call } = order;
  if (!call) return none();
  const post = request.method === 'POST';
  const zone = zoneOf(url, call);
  const page = (
    status: number,
    more: { change?: OrderChange; callNote?: CallNote }
  ): OrderAnswer => ({
    kind: 'page',
    status,
    order,
    link,
    consent: false,
    zone,
    ...more,
  });
  /** The order page as it is now, saying why nothing (more) was done. */
  const said = async (note: CallNote, status: number) => {
    const [fresh, booking] = await Promise.all([
      readOrder(env, link, ip),
      readBooking(env, link, ip),
    ]);
    if (fresh && fresh !== 'busy') order = fresh;
    if (booking && booking !== 'busy') order.call = booking;
    return page(status, { callNote: note });
  };
  const refused = (refusal: ChangeRefusal) =>
    refusal === 'failed' || refusal === 'slot-taken' || refusal === 'too-soon'
      ? ({ kind: 'busy' } as const)
      : said(refusal, 409);
  const done: OrderAnswer = {
    kind: 'go',
    location: `${url.origin}${orderChangePath(orderPath, link, null, zone)}`,
  };

  if (!(change === 'cancel' ? call.canCancel : call.canMove))
    return page(post ? 409 : 200, {
      callNote:
        call.status !== 'confirmed'
          ? 'not-active'
          : Date.parse(call.start) <= Date.now()
            ? 'started'
            : `${change}-closed`,
    });

  if (change === 'cancel') {
    if (!post) return page(200, { change: { kind: 'cancel' } });
    const answer = await changeBooking(env, link, ip, null);
    if (answer === 'done') return done;
    // Cancelled all the same: only the refund is left to the creator.
    return answer === 'refund-failed' ? said(answer, 200) : refused(answer);
  }

  const key = orgOf(env);
  const sale =
    order.itemId && order.variantId
      ? { itemId: order.itemId, variantId: order.variantId }
      : null;
  if (!key || !sale) return { kind: 'busy' };
  try {
    // The creator's times as they are now: none when it's off sale.
    const item = await readItem(env, key, sale, false);
    const times = item?.live.call;
    if (!times) return page(200, { change: { kind: 'move', times: null } });
    const pages = callPages({
      call: times,
      minutes: Math.round(
        (Date.parse(call.end) - Date.parse(call.start)) / 60_000
      ),
      zone,
      action: orderChangePath(orderPath, link, 'move'),
      // Room for everyone, and never a time Buildbase would refuse as past
      // the point where the buyer could still cancel.
      read: async (at, fresh) => {
        const soonest =
          Date.now() + (times.cancel?.minutesBefore ?? 0) * 60_000;
        return (await readTimes(env, key, sale, at, fresh)).filter(
          (one) =>
            one.remaining >= call.places && Date.parse(one.start) >= soonest
        );
      },
    });
    const pick = async (
      status: number,
      slot: string | null,
      more: { taken?: boolean; tooSoon?: true } = {}
    ) =>
      page(status, {
        change: {
          kind: 'move',
          times: await pages.pick({
            slot,
            taken: more.taken,
            from: url.searchParams.get('from'),
            day: url.searchParams.get('day'),
          }),
          ...(more.tooSoon ? { tooSoon: true } : {}),
        },
      });

    if (!post) {
      const asked = url.searchParams.get('slot');
      const slot = readSlot(asked);
      const free = slot ? await pages.find(slot) : null;
      return free
        ? page(200, { change: { kind: 'move', times: pages.picked(free) } })
        : pick(200, slot, { taken: asked !== null });
    }
    const slot = readSlot((await readForm(request))?.get(SLOT_FIELD));
    if (!slot) return pick(422, null);
    const answer = await changeBooking(env, link, ip, slot);
    if (answer === 'done') return done;
    if (answer === 'slot-taken') return pick(409, slot, { taken: true });
    if (answer === 'too-soon') return pick(409, slot, { tooSoon: true });
    return refused(answer);
  } catch (error) {
    console.error('Times to move to not read', withoutQueries(String(error)));
    return { kind: 'busy' };
  }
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
    answer = await askOrder(key, link, ip, {
      path: '/downloads',
      body: { grantId: file.grantId, fileId: file.fileId },
      timeoutMs: TIMEOUT_MS,
    });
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
): Promise<ArrayBuffer | null | 'busy' | 'by-email'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await askOrder(key, link, ip, {
      path: '/invoice.pdf',
      accept: 'application/pdf',
      timeoutMs: TIMEOUT_MS,
    });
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
  if (answer.status === 403) {
    const body = (await answer.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    if (body?.code === 'INVOICE_BY_EMAIL') return 'by-email';
  }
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
 * Asks Buildbase to email the invoice to the order's own address, and never
 * another (storefront.orders.invoice.send.create). It sends it a few times
 * a day at most.
 */
async function emailInvoice(
  env: OrderEnv,
  link: OrderLink,
  ip: string
): Promise<'sent' | 'invoice-limit' | 'no-invoice' | 'busy'> {
  const key = orgOf(env);
  if (!key) return 'busy';
  let answer: Response;
  try {
    answer = await askOrder(key, link, ip, {
      path: '/invoice/send',
      body: {},
      timeoutMs: TIMEOUT_MS,
    });
  } catch (error) {
    console.error('An invoice was not sent', withoutQueries(String(error)));
    return 'busy';
  }
  const body = (await answer.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  if (answer.ok) return 'sent';
  if (answer.status === 429 && body?.code === 'RECEIPT_LIMITED')
    return 'invoice-limit';
  if ([400, 404, 409].includes(answer.status)) return 'no-invoice';
  console.error(`An invoice was not sent (${answer.status})`);
  return 'busy';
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
