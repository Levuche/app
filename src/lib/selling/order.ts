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
  /** What the buyer paid, in the order's currency's minor units. */
  total: { amount: number; currency: string };
  /** When it was paid, or its first part was; ISO, null before. */
  paidAt: string | null;
  /** A price in parts (#395): what's paid, what's left; null for others. */
  parts: OrderParts | null;
  /** What was refunded so far, in the same currency. */
  refunded: { amount: number; currency: string };
  /** The seller's name, as Buildbase has it. */
  seller: string;
  /** The workspace that sells it, which names its page; null if not one. */
  workspaceId: string | null;
  /** The buyer's email, for the receipt line; null when not given. */
  email: string | null;
  /** Files to download now: only from grants available now. */
  files: OrderFile[];
  /** Links and messages the order delivers, available now. */
  notes: { kind: 'link' | 'message' | 'manual'; title: string; text: string }[];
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
    ? { ...record(answer.order), holdings: answer.holdings }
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
    total: { amount: count(order.total), currency },
    paidAt: paidAtOf(order),
    parts: orderPartsOf(order),
    refunded: { amount: count(order.refunded), currency },
    seller: text(seller.displayName, 200),
    workspaceId:
      subject.type === 'workspace' && typeof subject.id === 'string'
        ? subject.id
        : null,
    email: text(buyer.email, 254) || null,
    files,
    notes,
  };
}

/**
 * Why a download wasn't given, said on the order page (#357): every
 * download of the file used, the order no longer gives it, or Buildbase
 * gave no invoice; or the rest of a deposit can't be paid now (#395).
 */
export type FileNote = 'used-up' | 'gone' | 'no-invoice' | 'no-payment';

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
 * and isn't refunded in full. Buildbase issues it on the first download.
 */
export const hasInvoice = (order: Pick<OrderView, 'standing'>) =>
  order.standing === 'paid' ||
  order.standing === 'partly-refunded' ||
  order.standing === 'disputed';

/** The grant and file a download address asks for; null if not one. */
export function orderFileOf(url: URL) {
  const grantId = url.searchParams.get('grant') ?? '';
  const fileId = url.searchParams.get('file') ?? '';
  return HEX24.test(grantId) && HEX24.test(fileId) ? { grantId, fileId } : null;
}
