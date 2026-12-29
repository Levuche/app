/*
 * The order page (#191): what a buyer reads after paying, on the
 * creator's own address. Buildbase's guest order, read by its token, made
 * into the few things the page shows. Plain data and functions, for
 * node's test runner and the sites Worker; no ui, no fetch.
 *
 * The token opens one order without signing in, so it never goes in a log,
 * analytics or a Referer: the page sends no-referrer, and nothing here
 * writes it anywhere.
 */

import { CALL_TYPE } from './calls.ts';
import { type OrderCall, readOrderCall } from './booking.ts';
import { orderCode } from './code-names.ts';

const HEX24 = /^[a-f0-9]{24}$/;
/** Buildbase's order tokens are short hex or base64url strings. */
const TOKEN = /^[A-Za-z0-9_-]{8,200}$/;

/** An order and the token that opens it, from a return or receipt link. */
export interface OrderLink {
  orderId: string;
  token: string;
}

/**
 * The order and token in an address's query (`?order=&token=`), as
 * Buildbase adds them to the return URL and the receipt's link; null when
 * either is missing or isn't one Buildbase could have made.
 */
export function orderLinkOf(url: URL): OrderLink | null {
  const orderId = url.searchParams.get('order') ?? '';
  const token = url.searchParams.get('token') ?? '';
  return HEX24.test(orderId) && TOKEN.test(token) ? { orderId, token } : null;
}

/** A file the buyer may download now, and the grant that gives it. */
export interface OrderFile {
  grantId: string;
  fileId: string;
  name: string;
}

/**
 * Where an order stands, for the buyer: still being paid (`confirming`),
 * `paid`, `part-paid` (a deposit came in, the rest hasn't, #395), refunded in full or in part, disputed with their bank, or never
 * paid (`not-completed`: the checkout ran out or was left).
 */
export type OrderStanding =
  | 'confirming'
  | 'paid'
  | 'part-paid'
  | 'partly-refunded'
  | 'refunded'
  | 'disputed'
  | 'not-completed';

/** One parcel, as the buyer follows it. */
export interface OrderParcel {
  status: 'preparing' | 'shipped' | 'delivered' | 'refunded';
  carrier: string;
  trackingNumber: string;
  /**
   * The carrier's own tracking page; null for one the seller typed that
   * Buildbase doesn't vouch for, which is never made a link.
   */
  trackingHref: string | null;
  /** What's in it, when the order goes out in more than one. */
  items: string[];
}

/** A shipped order (#400): what was bought and how it's getting there. */
export interface OrderShipped {
  items: {
    name: string;
    options: string[];
    quantity: number;
    /** The line without shipping, in minor units. */
    amount: number;
  }[];
  /** The rate the buyer picked, and what it cost; null when not known. */
  method: { name: string; amount: number } | null;
  /**
   * The city and country only. The street, the name and the postal code are
   * in Buildbase's answer and are left there: anyone with the receipt's
   * link can open this page.
   */
  to: { city: string; country: string } | null;
  parcels: OrderParcel[];
  /**
   * The address was somewhere the seller doesn't ship or sell to, so
   * Buildbase gave all the money back and nothing is sent.
   */
  outside: boolean;
}

/** A membership bought with an order, as it stands now. */
export interface OrderMembership {
  /** What each payment is, in minor units, and how often. */
  price: { amount: number; currency: string };
  period: 'month' | 'year';
  /** Free until then; ISO, null without a trial or once it's over. */
  freeUntil: string | null;
  /** The next payment's day; null while none is coming. */
  nextOn: string | null;
  /** Set to end, or over: when. */
  endsOn: string | null;
  over: boolean;
}

/** The membership in Buildbase's answer; null when it holds none that began. */
export function readOrderMembership(value: unknown): OrderMembership | null {
  const sub = record(value);
  // A move that waits for the next period is what's paid then.
  const amount =
    count(record(record(sub.pendingChange).to).amount) ||
    count(sub.nextPeriodAmount) ||
    count(sub.amount);
  const currency = text(sub.currency, 3).toLowerCase();
  const { interval } = record(sub.recurring);
  const at = (time: unknown) =>
    Number.isNaN(Date.parse(text(time, 40))) ? null : text(time, 40);
  const over = sub.status === 'ended';
  if (
    !amount ||
    !/^[a-z]{3}$/.test(currency) ||
    (interval !== 'month' && interval !== 'year') ||
    !(
      over ||
      sub.status === 'trialing' ||
      sub.status === 'active' ||
      sub.status === 'past_due'
    )
  )
    return null;
  const ending = sub.cancelAtPeriodEnd === true;
  const until = at(sub.currentPeriodEnd);
  return {
    price: { amount, currency },
    period: interval,
    freeUntil:
      sub.status === 'trialing' && !ending ? (at(sub.trialEnd) ?? until) : null,
    nextOn: sub.status === 'active' && !ending ? until : null,
    endsOn: over ? at(sub.endedAt) : ending ? (at(sub.endsAt) ?? until) : null,
    over,
  };
}

/** What the order page shows of one order. */
export interface OrderView {
  id: string;
  standing: OrderStanding;
  /** The first line's item, as it was sold. */
  title: string;
  /** Buildbase's id of that item, which names the page that sold it. */
  itemId: string | null;
  /** That item's type, as "download" or "tip" (#361); '' when not given. */
  typeKey: string;
  /** Its variant, for the free times a call can move to (#371). */
  variantId: string | null;
  /**
   * The time a call booked (#371): from the order's line, then as its buyer
   * reads it (sites/src/order.ts). Null for anything else.
   */
  call: OrderCall | null;
  /** What the buyer paid, in the order's currency's minor units. */
  total: { amount: number; currency: string };
  /** The discount code it was paid with (#263), and what it took off. */
  discount: { code: string; off: number } | null;
  /** When it was paid, or its first part was; ISO, null before. */
  paidAt: string | null;
  /** A price in parts (#395): what's paid, what's left; null for others. */
  parts: OrderParts | null;
  /** What was refunded so far, in the same currency. */
  refunded: { amount: number; currency: string };
  /** The seller's name, as Buildbase has it. */
  seller: string;
  /**
   * Who sold it as they were the day it was paid (#1554, Buildbase's
   * `sellerAtSale`). Absent for an order from before, from an older
   * Buildbase, and while the app doesn't ask sellers for it: the order
   * page then names the seller by `seller` alone.
   */
  soldBy?: SoldBy | null;
  /** The workspace that sells it, which names its page; null if not one. */
  workspaceId: string | null;
  /** The buyer's email, for the receipt line; null when not given. */
  email: string | null;
  /** Files to download now: only from grants available now. */
  files: OrderFile[];
  /** Links and messages the order delivers, available now. */
  notes: { kind: 'link' | 'message' | 'manual'; title: string; text: string }[];
  /** A membership (#382): how it goes on; null for anything else. */
  membership: OrderMembership | null;
  /** Joined with a free trial, and nothing was ever paid. */
  unpaid: boolean;
  /** Something posted (#400); null for an order that ships nothing. */
  shipped: OrderShipped | null;
  /**
   * Paid from a country it isn't sold in, so Buildbase gave all the money
   * back and nothing was sold.
   */
  notSoldThere: boolean;
}

/**
 * Who sold an order on the day it was paid (#1554): the name buyers saw,
 * the legal one when known, and the address when given. Personal data:
 * shown on the order page and never logged.
 */
export interface SoldBy {
  name: string;
  legalName: string | null;
  address: string | null;
}

/**
 * Buildbase's `sellerAtSale` as the order page shows it, or null when the
 * order has none (or no name to show). Only the name, legal name and
 * address are read: nothing else of the seller reaches the page.
 */
export function readSoldBy(value: unknown): SoldBy | null {
  if (!value || typeof value !== 'object') return null;
  const at = value as Record<string, unknown>;
  const name = text(at.displayName, 200);
  if (!name) return null;
  const legalName = text(at.legalName, 200).replace(/\s+/g, ' ') || null;
  const address =
    text(at.address, 300)
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n') || null;
  return { name, legalName, address };
}

/**
 * Who sold it, in one line, as the receipt says it (the SDK's
 * `soldByName`): the shown name, with the legal one beside it when it's
 * another ("Made Up Pottery (Made Up Person)"). An order without
 * `sellerAtSale` is named by the shown name alone.
 */
export function soldByLine(order: Pick<OrderView, 'seller' | 'soldBy'>) {
  const at = order.soldBy;
  if (!at) return order.seller;
  return at.legalName && at.legalName !== at.name
    ? `${at.name} (${at.legalName})`
    : at.name;
}

/** An order paid in parts, as a deposit and the rest. Minor units. */
export interface OrderParts {
  paid: number;
  left: number;
  /** The part whose card was refused, which its buyer can pay now. */
  payNow: { index: number; amount: number } | null;
}

/** The parts of an order Buildbase takes in parts; null for any other. */
export function orderPartsOf(order: { parts?: unknown }): OrderParts | null {
  if (!Array.isArray(order.parts) || !order.parts.length) return null;
  const parts = order.parts.map(record);
  const sum = (statuses: string[]) =>
    parts
      .filter((part) => statuses.includes(String(part.status)))
      .reduce((all, part) => all + count(part.amount), 0);
  const failed = parts.find((part) => part.status === 'failed');
  return {
    paid: sum(['paid']),
    left: sum(['due', 'charging', 'failed']),
    payNow:
      failed && count(failed.index) > 0
        ? { index: count(failed.index), amount: count(failed.amount) }
        : null,
  };
}

const text = (value: unknown, max = 500) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
const count = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : 0;
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

/**
 * Where an order stands, as Buildbase's orderDisplayStatus decides it: an
 * open dispute first, then what the money says. A dispute the seller won
 * reads as paid again; one they lost, as refunded.
 */
export function standingOf(order: {
  checkout?: unknown;
  paymentStatus?: unknown;
  dispute?: unknown;
}): OrderStanding {
  const dispute = order.dispute ? record(order.dispute) : null;
  if (dispute && !dispute.closedAt) return 'disputed';
  if (dispute?.outcome === 'lost') return 'refunded';
  switch (order.paymentStatus) {
    case 'paid':
      return 'paid';
    case 'partially_paid':
      return 'part-paid';
    case 'partially_refunded':
      return 'partly-refunded';
    case 'refunded':
      return 'refunded';
  }
  return order.checkout === 'open' ? 'confirming' : 'not-completed';
}

/** When the order, or the first of its parts, was paid; ISO, or null. */
export function paidAtOf(order: { paidAt?: unknown; parts?: unknown }) {
  const first = Array.isArray(order.parts) ? record(order.parts[0]) : {};
  for (const at of [text(first.paidAt, 40), text(order.paidAt, 40)])
    if (at && !Number.isNaN(Date.parse(at))) return new Date(at).toISOString();
  return null;
}

/** Buildbase's shipment statuses, as the buyer reads them. */
const PARCEL: Record<string, OrderParcel['status']> = {
  label_created: 'preparing',
  in_transit: 'shipped',
  out_for_delivery: 'shipped',
  // The carrier couldn't deliver it yet: it's still on its way.
  failure: 'shipped',
  delivered: 'delivered',
};

/** The shipped part of a guest order; null when no line ships. */
function readShipped(
  order: Record<string, unknown>,
  lines: Record<string, unknown>[],
  standing: OrderStanding
): OrderShipped | null {
  const goods = lines.filter((one) => one.ships === true);
  if (!goods.length) return null;
  const nameOf = (line: Record<string, unknown>) =>
    [text(line.itemTitle, 200), text(line.variantLabel, 100)]
      .filter(Boolean)
      .join(', ');
  const refunded = standing === 'refunded';
  const sent = (Array.isArray(order.shipments) ? order.shipments : [])
    .map(record)
    // A return's way back, a cancelled label and a parcel sent back aren't
    // on their way to the buyer.
    .filter(
      (one) =>
        one.direction !== 'return' && Object.hasOwn(PARCEL, text(one.status))
    );
  const parcels: OrderParcel[] = sent.map((one) => {
    const url = text(one.trackingUrl, 2000);
    return {
      status: PARCEL[text(one.status)],
      carrier: text(one.carrier, 60),
      trackingNumber: text(one.trackingNumber, 60),
      trackingHref:
        one.trackingLinkable === true && /^https:\/\//.test(url) ? url : null,
      items:
        sent.length > 1
          ? (Array.isArray(one.lines) ? one.lines : [])
              .map(record)
              .flatMap((part) => {
                const line = goods.find(
                  (each) => each.lineKey === part.lineKey
                );
                return line
                  ? [`${nameOf(line)} × ${count(part.quantity) || 1}`]
                  : [];
              })
          : [],
    };
  });
  const rate = record(order.shippingRate);
  const address = record(order.shippingAddress);
  const country = text(address.country, 2).toUpperCase();
  return {
    items: goods.map((line) => ({
      name: text(line.itemTitle, 200),
      options: Array.isArray(line.options)
        ? line.options
            .map(record)
            .map((one) =>
              [text(one.axisName, 60), text(one.valueLabel, 60)]
                .filter(Boolean)
                .join(': ')
            )
            .filter(Boolean)
        : text(line.variantLabel, 100)
          ? [text(line.variantLabel, 100)]
          : [],
      quantity: count(line.quantity) || 1,
      amount: count(line.subtotal),
    })),
    method: text(rate.name, 100)
      ? { name: text(rate.name, 100), amount: count(order.shipping) }
      : null,
    to: /^[A-Z]{2}$/.test(country)
      ? { city: text(address.city, 100), country }
      : null,
    parcels: parcels.length
      ? parcels
      : [
          {
            status: refunded ? 'refunded' : 'preparing',
            carrier: '',
            trackingNumber: '',
            trackingHref: null,
            items: [],
          },
        ],
    outside:
      order.shippingRefused === true || order.buyerCountryRefused === true,
  };
}

/**
 * Buildbase's guest order (storefront.orders.get: `{ order, holdings,
 * subscription }`, the order as its buyer reads it) as the order page
 * shows it; null when it isn't an order at all. Only what a grant
 * delivers now is offered: a refunded download is revoked, so it goes; a
 * disputed one stays until the dispute is lost.
 */
export function readOrderView(body: unknown): OrderView | null {
  // Buildbase answers { order, holdings, subscription } (#794); the flat
  // order with its holdings beside its own keys is still read the same.
  const answer = record(body);
  const wrapped = answer.order && typeof answer.order === 'object';
  const order = wrapped
    ? {
        ...record(answer.order),
        holdings: answer.holdings,
        subscription: answer.subscription,
      }
    : answer;
  if (typeof order._id !== 'string' || !HEX24.test(order._id)) return null;
  const currency = text(order.currency, 3).toLowerCase();
  if (!/^[a-z]{3}$/.test(currency)) return null;
  const lines = Array.isArray(order.lines) ? order.lines.map(record) : [];
  const seller = record(order.seller);
  const subject = record(seller.subject);
  const buyer = record(order.buyer);
  const standing = standingOf(order);
  const holdings = Array.isArray(order.holdings)
    ? order.holdings.map(record)
    : [];
  const files: OrderFile[] = [];
  const notes: OrderView['notes'] = [];
  // Nothing is delivered before payment, or once it's all refunded.
  const delivers = standing !== 'confirming' && standing !== 'not-completed';
  for (const holding of delivers ? holdings : []) {
    if (holding.state !== 'available' || typeof holding._id !== 'string')
      continue;
    const content = record(holding.content);
    const title = text(holding.title, 200) || text(holding.itemTitle, 200);
    if (holding.kind === 'file' && HEX24.test(holding._id)) {
      const releases = Array.isArray(content.releases)
        ? content.releases.map(record)
        : [];
      // The newest release the buyer may have: a fix is a new release.
      const newest = releases.reduce<Record<string, unknown> | undefined>(
        (best, one) =>
          !best || text(one.publishedAt) > text(best.publishedAt) ? one : best,
        undefined
      );
      for (const file of Array.isArray(newest?.files)
        ? newest.files.map(record)
        : []) {
        const name = text(file.name, 200);
        if (typeof file._id === 'string' && HEX24.test(file._id) && name)
          files.push({ grantId: holding._id, fileId: file._id, name });
      }
    } else if (holding.kind === 'link' && text(content.url, 2000))
      notes.push({ kind: 'link', title, text: text(content.url, 2000) });
    else if (holding.kind === 'message' && text(content.text, 2000))
      notes.push({ kind: 'message', title, text: text(content.text, 2000) });
    else if (holding.kind === 'manual' && text(content.instructions, 2000))
      notes.push({
        kind: 'manual',
        title,
        text: text(content.instructions, 2000),
      });
  }
  return {
    id: order._id,
    standing,
    title: text(lines[0]?.itemTitle, 200),
    itemId: text(lines[0]?.itemId, 64) || null,
    typeKey: text(lines[0]?.typeKey, 100),
    variantId: text(lines[0]?.variantId, 64) || null,
    call:
      lines[0]?.typeKey === CALL_TYPE ? readOrderCall(lines[0].booking) : null,
    total: { amount: count(order.total), currency },
    discount: orderCode(order),
    paidAt: paidAtOf(order),
    parts: orderPartsOf(order),
    refunded: { amount: count(order.refunded), currency },
    seller: text(seller.displayName, 200),
    soldBy: readSoldBy(order.sellerAtSale),
    workspaceId:
      subject.type === 'workspace' && typeof subject.id === 'string'
        ? subject.id
        : null,
    email: text(buyer.email, 254) || null,
    files,
    notes,
    membership: readOrderMembership(order.subscription),
    unpaid:
      !!order.subscription &&
      Array.isArray(order.payments) &&
      order.payments.length === 0,
    shipped: readShipped(order, lines, standing),
    notSoldThere: order.buyerCountryRefused === true,
  };
}

/**
 * Why a download wasn't given, said on the order page (#357): every
 * download of the file used, the order no longer gives it, or Buildbase
 * gave no invoice; or the rest of a deposit can't be paid now (#395).
 */
export type FileNote =
  | 'used-up'
  | 'gone'
  | 'no-invoice'
  | 'invoice-sent'
  | 'invoice-limit'
  | 'no-payment';

/**
 * Whether Buildbase shows only part of an order's email: a while after
 * paying, an order opened by its link can show `s•••@example.com`. Such an
 * order's invoice goes by email instead of a download, and nothing is ever
 * sent to the address as shown.
 */
export const isMaskedEmail = (email: string | null | undefined) =>
  !!email?.includes('•');

/** The address of one file's download on the order page, a path. */
export function orderFilePath(
  orderPath: string,
  link: OrderLink,
  file: Pick<OrderFile, 'grantId' | 'fileId'>
) {
  const query = new URLSearchParams({
    order: link.orderId,
    token: link.token,
    grant: file.grantId,
    file: file.fileId,
  });
  return `${orderPath}/file?${query}`;
}

/** The address of what a creator delivered (#395), a path. */
export function orderWorkPath(orderPath: string, link: OrderLink) {
  const query = new URLSearchParams({ order: link.orderId, token: link.token });
  return `${orderPath}/work?${query}`;
}

/** The address of the order's invoice on the order page, a path. */
export function orderInvoicePath(orderPath: string, link: OrderLink) {
  const query = new URLSearchParams({ order: link.orderId, token: link.token });
  return `${orderPath}/invoice?${query}`;
}

/**
 * Whether the order page offers the invoice (#357): an order that was paid
 * and isn't refunded in full. Not a free trial (#382), which paid nothing. Buildbase issues it on the first download.
 */
export const hasInvoice = (
  order: Pick<OrderView, 'standing'> & Partial<Pick<OrderView, 'unpaid'>>
) =>
  !order.unpaid &&
  (order.standing === 'paid' ||
    order.standing === 'partly-refunded' ||
    order.standing === 'disputed');

/** The grant and file a download address asks for; null if not one. */
export function orderFileOf(url: URL) {
  const grantId = url.searchParams.get('grant') ?? '';
  const fileId = url.searchParams.get('file') ?? '';
  return HEX24.test(grantId) && HEX24.test(fileId) ? { grantId, fileId } : null;
}
