/*
 * The Sales screen's rows (#438): the page's orders as Buildbase's
 * workspaces.sales.list answers them (SaleView: the order as its seller
 * reads it), made into what the screen shows: when, what, who bought it,
 * what they paid and where the order stands. Plain data and functions, for
 * node's test runner; no ui, no fetch.
 *
 * Buyers' names and emails are personal data: they're read here only for
 * the screen of an owner or admin (`seeSales`), and never logged or kept.
 */
import { countryName } from '../stats-words.ts';
import { orderCode } from './code-names.ts';
import { orderPartsOf, type OrderStanding, standingOf } from './order.ts';

const HEX24 = /^[a-f0-9]{24}$/;

/** One sale, as the Sales screen lists it. */
export interface SaleRow {
  id: string;
  /** When it was paid, or made when it was never paid; ISO. */
  at: string;
  standing: OrderStanding;
  /** The first line's item, as it was sold, and how many lines more. */
  title: string;
  more: number;
  buyer: { name: string | null; email: string | null };
  /** What the buyer paid, and what was refunded, in minor units. */
  total: number;
  refunded: number;
  currency: string;
}

/** A page of sales, and whether there's another after it. */
export interface SalesPage {
  rows: SaleRow[];
  page: number;
  hasNextPage: boolean;
  /** Every order Buildbase has for the page, paid or not. */
  totalDocs: number;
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
 * A sale is a checkout the buyer finished: paid, refunded or disputed.
 * One still open, or left, is no sale: its buyer never paid, so the
 * screen doesn't list who they are.
 */
const SOLD: ReadonlySet<OrderStanding> = new Set([
  'paid',
  'part-paid',
  'partly-refunded',
  'refunded',
  'disputed',
]);

/** One SaleView as a row; null when it isn't one, or was never paid. */
export function readSale(body: unknown): SaleRow | null {
  const order = record(body);
  if (typeof order._id !== 'string' || !HEX24.test(order._id)) return null;
  const currency = text(order.currency).toLowerCase();
  if (!/^[a-z]{3}$/.test(currency)) return null;
  const standing = standingOf(order);
  if (!SOLD.has(standing)) return null;
  const lines = Array.isArray(order.lines) ? order.lines.map(record) : [];
  const buyer = record(order.buyer);
  const at = text(order.paidAt, 40) || text(order.createdAt, 40);
  if (Number.isNaN(Date.parse(at))) return null;
  return {
    id: order._id,
    at,
    standing,
    title: text(lines[0]?.itemTitle, 200),
    more: Math.max(lines.length - 1, 0),
    buyer: {
      name: text(buyer.name, 100) || null,
      email: text(buyer.email, 254) || null,
    },
    total: count(order.total),
    refunded: count(order.refunded),
    currency,
  };
}

/**
 * workspaces.sales.list's page as the screen's; null when the answer isn't
 * a page at all. Orders never paid are left out of the rows (see SOLD).
 */
export function readSalesPage(body: unknown): SalesPage | null {
  const page = record(body);
  if (!Array.isArray(page.docs)) return null;
  return {
    rows: page.docs.map(readSale).filter((row): row is SaleRow => row !== null),
    page: count(page.page) || 1,
    hasNextPage: page.hasNextPage === true,
    totalDocs: count(page.totalDocs),
  };
}

/** The page of sales a `?page=` asks for: 1 to 10,000, else 1. */
export function salesPageOf(value: string | string[] | undefined) {
  const asked = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(asked) && asked >= 1 && asked <= 10_000 ? asked : 1;
}

/** One line of an order, as its sheet shows it (#1036). */
export interface SaleLine {
  key: string;
  title: string;
  /** The variant's label, when the item has more than one. */
  variant: string | null;
  typeKey: string;
  quantity: number;
  /**
   * The line's price, and what was refunded of it. A discount code (#263)
   * isn't off it yet: the sheet takes it off under Money. A line that ships
   * leaves out its shipping, which the sheet names on its own and Buildbase
   * counts in the line's total (#349).
   */
  total: number;
  refunded: number;
  /** Whether it goes out in a parcel (#401), and the options picked. */
  ships: boolean;
  options: string[];
}

/**
 * Where an order that ships stands (#401), from Buildbase's list of sales,
 * which carries each line's fulfilment but no parcels: nothing sent yet,
 * something on its way, everything arrived. `closed` ships nothing more:
 * refunded in full, disputed, sent back, or to an address it can't go to.
 */
export type ShipStanding = 'to-ship' | 'shipped' | 'delivered' | 'closed';

/** What the seller needs to send an order (#401); null when none ships. */
export interface SaleShip {
  standing: ShipStanding;
  /** The rate the buyer picked and what they paid for it. */
  method: { name: string; amount: number } | null;
  /** The buyer collects it, so there's no parcel. */
  pickup: boolean;
  /**
   * The address as lines, the country's name last. Personal data: drawn
   * for the owner and admins, never logged, kept or put in the CSV.
   */
  address: string[];
  /** Paid from, or sent to, somewhere it can't go; Buildbase refunds it. */
  refused: boolean;
  /** Buildbase holds it until the seller confirms the address. */
  held: boolean;
}

/** One payment of an order: what it took and what went back of it. */
export interface SalePayment {
  id: string;
  /** `full`, a membership's `renewal` or `change` of tier, or a part's. */
  kind: string;
  /** When it was paid, ISO; empty when not given. */
  at: string;
  amount: number;
  refunded: number;
}

/** An order's payments, oldest first; one with no id of Buildbase's is left out. */
function readPayments(order: Record<string, unknown>): SalePayment[] {
  return (Array.isArray(order.payments) ? order.payments : [])
    .map(record)
    .filter((one) => typeof one.id === 'string' && HEX24.test(one.id))
    .map((one) => ({
      id: one.id as string,
      kind: text(one.kind, 40),
      at: text(one.paidAt, 40),
      amount: count(one.amount),
      refunded: count(one.refunded),
    }));
}

/**
 * A membership's latest month or year paid for (#346): what Refund gives
 * back, and the one that keeps access open. Null when nothing was paid yet,
 * as in a free trial. The price of a move to another tier is no period.
 */
export const latestPeriod = (payments: readonly SalePayment[]) =>
  payments
    .filter(({ kind }) => kind === 'full' || kind === 'renewal')
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .at(-1) ?? null;

/**
 * All a membership's member paid for its latest month or year: that payment
 * last, after the price of each move to another tier made since. The month's
 * own refund ends the membership, so it goes back once the rest has.
 */
export function latestPaid(payments: readonly SalePayment[]): SalePayment[] {
  const latest = latestPeriod(payments);
  if (!latest) return [];
  return [
    ...payments.filter(({ kind, at }) => kind === 'change' && at >= latest.at),
    latest,
  ];
}

const leftOf = (payments: readonly SalePayment[]) =>
  payments.reduce(
    (sum, one) => sum + Math.max(one.amount - one.refunded, 0),
    0
  );

/**
 * The refunds that give back all that is left of an order, in the order to
 * ask Buildbase for them. An order paid at once is one refund that names
 * nothing. An order in parts (#395) goes back one payment at a time:
 * Buildbase refuses a refund that names no payment there, so each payment
 * with something left is its own step, oldest first. None when its
 * payments aren't known (the list leaves them out): read the order on its
 * own first, and never ask for a refund that names no payment. A
 * membership's are its latest month or year and the moves made in it, each by
 * name: without one, Buildbase gives back the first ever made and shuts the
 * member out, and goes on charging.
 */
export function refundSteps(
  sale: Pick<SaleDetail, 'inParts' | 'payments' | 'renews'>
): { paymentId?: string }[] {
  if (!sale.renews && !sale.inParts) return [{}];
  return (sale.renews ? latestPaid(sale.payments) : sale.payments)
    .filter((one) => one.amount > one.refunded)
    .map((one) => ({ paymentId: one.id }));
}

/** One payment of a membership that can go back on its own. */
export interface PaymentRefund {
  id: string;
  /** What is left of it. */
  left: number;
  /**
   * What it does to the membership: nothing; ends it, as the payment that
   * keeps it open; or ends it as the one they joined with, which Buildbase
   * takes the access back with (#386).
   */
  ends: 'no' | 'latest' | 'first';
}

/**
 * The payments of a membership a creator can give back one at a time (#386):
 * an older month, or the price of a move, without ending it. None when
 * Refund would give back exactly the only one left.
 */
export function paymentRefunds(
  sale: Pick<SaleDetail, 'inParts' | 'payments' | 'renews'>
): PaymentRefund[] {
  if (!sale.renews) return [];
  const some = sale.payments.filter((one) => one.amount > one.refunded);
  const all = refundSteps(sale);
  if (some.length === 1 && all.length === 1 && all[0].paymentId === some[0].id)
    return [];
  const latest = latestPeriod(sale.payments)?.id;
  return some.map((one) => ({
    id: one.id,
    left: one.amount - one.refunded,
    ends: one.kind === 'full' ? 'first' : one.id === latest ? 'latest' : 'no',
  }));
}

/** An order as its sheet shows it (#1036): the row, then the money. */
export interface SaleDetail extends SaleRow {
  /** The seller's name as the buyer saw it; null when not given. */
  seller: string | null;
  /** What was bought: each line's item id, and its title as sold. */
  items: { id: string; title: string }[];
  lines: SaleLine[];
  /**
   * The app's fee and what the seller keeps, before Stripe's fees: of what
   * came in, not of a price whose rest was never paid (#1482), and less
   * what refunds took back. `paid - refunded` is the two together.
   */
  appFee: number;
  sellerAmount: number;
  /**
   * What came in: less than `total` while a deposit's rest is unpaid, and
   * for good when the request was declined before it was.
   */
  paid: number;
  /** What is left to refund; of a membership, of its latest month or year. */
  refundable: number;
  /**
   * A membership (#346): `total`, `paid`, `appFee` and `sellerAmount` are
   * then of the first payment, and every payment is in `payments`: a move to
   * another tier or a renewal can cost something else.
   */
  renews: boolean;
  /** Whether `payments` was read: the list leaves it out. */
  paymentsRead: boolean;
  /** Whether Buildbase takes the order in parts (#395): a deposit, then the rest. */
  inParts: boolean;
  /**
   * What each payment took and gave back, oldest first. Empty in the list,
   * which leaves payments out: only an order read on its own has them.
   */
  payments: SalePayment[];
  /**
   * Each refund made, newest last. `failed` when the money never reached
   * the buyer: a bank can send a refund back minutes or weeks later.
   */
  refunds: { at: string; amount: number; failed: boolean }[];
  /** The discount code it was paid with (#263), and what it took off. */
  discount: { code: string; off: number } | null;
  /** Buildbase's shape of the sale; a seller refunds only a storefront's. */
  shape: string;
  ship: SaleShip | null;
}

/** The shipped part of a sale (#401). */
function readShip(
  order: Record<string, unknown>,
  lines: Record<string, unknown>[],
  standing: OrderStanding
): SaleShip | null {
  const goods = lines.filter((line) => line.ships === true);
  if (!goods.length) return null;
  const refused =
    order.shippingRefused === true || order.buyerCountryRefused === true;
  // A line refunded in full isn't sent, whatever its fulfilment says.
  const live = goods.filter(
    (line) =>
      count(line.total) === 0 || count(line.refunded) < count(line.total)
  );
  const some = (status: string) =>
    live.some((line) => line.fulfilment === status);
  const open = standing === 'paid' || standing === 'partly-refunded';
  const rate = record(order.shippingRate);
  const name = text(rate.name, 100);
  const to = record(order.shippingAddress);
  return {
    standing:
      !open || refused
        ? 'closed'
        : some('due')
          ? 'to-ship'
          : some('in_progress')
            ? 'shipped'
            : some('fulfilled')
              ? 'delivered'
              : 'closed',
    method: name ? { name, amount: count(order.shipping) } : null,
    pickup: rate.pickup === true,
    address: [
      text(to.name, 200),
      text(to.line1, 200),
      text(to.line2, 200),
      [text(to.city, 100), text(to.state, 100), text(to.postalCode, 20)]
        .filter(Boolean)
        .join(', '),
      text(to.country, 2) && countryName(text(to.country, 2)),
    ].filter(Boolean),
    refused,
    held: order.shippingAddressHeld === true,
  };
}

/**
 * The app's fee and the seller's part of what came in (#1482). Buildbase
 * gives both for the whole price, and takes its fee from each payment in
 * proportion. The seller's part is worked out from the rest, so the two
 * never add up to a cent more than was paid.
 */
function sharesOf(order: Record<string, unknown>, paid: number, total: number) {
  const appFee = count(order.appFee);
  const sellerAmount = count(order.sellerAmount);
  if (paid >= total) return { appFee, sellerAmount };
  // Rounded down, as Buildbase splits a fee between payments: a cent more
  // would stay behind once the payment is refunded.
  const share = (amount: number) => Math.floor((amount * paid) / total);
  const fee = share(appFee);
  // Anything that is neither's, such as tax the app hands on.
  const other = share(Math.max(total - appFee - sellerAmount, 0));
  return { appFee: fee, sellerAmount: Math.max(paid - fee - other, 0) };
}

/** A refund whose money came back: the buyer is still owed it. */
const refundFailed = (refund: Record<string, unknown>) =>
  ['failed', 'canceled'].includes(text(refund.status));

/**
 * The same two after refunds. Buildbase leaves both as they were sold, and
 * says on each refund how much of the app's fee went back with it. The
 * seller pays the rest of the refund, so with the fee given back a full
 * refund leaves both at 0, and with the fee kept the seller is out by it:
 * that amount is below 0, as their Stripe balance is.
 */
function keptOf(
  order: Record<string, unknown>,
  shares: { appFee: number; sellerAmount: number },
  refunded?: number
) {
  const refunds = (Array.isArray(order.refunds) ? order.refunds : [])
    .map(record)
    .filter((refund) => !refundFailed(refund));
  const withRefunds = refunds.reduce(
    (all, refund) => all + count(refund.appFeeReturned),
    0
  );
  const back =
    refunded ?? refunds.reduce((all, refund) => all + count(refund.amount), 0);
  // `appFeeRefunded` is Stripe's own running total, which also has a fee
  // given back in Stripe's dashboard; it can come a moment later.
  const feeBack = Math.min(
    Math.max(withRefunds, count(order.appFeeRefunded)),
    shares.appFee
  );
  return {
    appFee: shares.appFee - feeBack,
    sellerAmount: shares.sellerAmount - back + feeBack,
  };
}

/**
 * A membership's order with only the refunds of its first payment, which name
 * no payment: a later one's are of money the order's own amounts leave out.
 */
const firstPaymentOf = (order: Record<string, unknown>) => ({
  ...order,
  appFeeRefunded: 0,
  refunds: (Array.isArray(order.refunds) ? order.refunds : []).filter(
    (refund) => !text(record(refund).paymentId, 40)
  ),
});

/** One SaleView as its sheet; null when it isn't one, or was never paid. */
export function readSaleDetail(body: unknown): SaleDetail | null {
  const row = readSale(body);
  if (!row) return null;
  const order = record(body);
  const sold = (Array.isArray(order.lines) ? order.lines : []).map(record);
  const lines = sold.map((line, index) => ({
    key: text(line.lineKey, 100) || String(index),
    title: text(line.itemTitle, 200),
    variant: text(line.variantLabel, 200) || null,
    typeKey: text(line.typeKey, 100),
    quantity: count(line.quantity) || 1,
    total:
      line.ships === true && count(line.subtotal)
        ? count(line.subtotal)
        : count(line.total) + count(line.discount),
    refunded: count(line.refunded),
    ships: line.ships === true,
    options: (Array.isArray(line.options) ? line.options : [])
      .map(record)
      .map((one) =>
        [text(one.axisName, 60), text(one.valueLabel, 60)]
          .filter(Boolean)
          .join(': ')
      )
      .filter(Boolean),
  }));
  const refunds = (Array.isArray(order.refunds) ? order.refunds : [])
    .map(record)
    .map((refund) => ({
      at: text(refund.createdAt, 40),
      amount: count(refund.amount),
      failed: refundFailed(refund),
    }))
    .filter((refund) => refund.amount > 0);
  const parts = orderPartsOf(order);
  const paid = parts?.paid ?? row.total;
  const renews =
    typeof order.subscriptionId === 'string' &&
    HEX24.test(order.subscriptionId);
  const payments = readPayments(order);
  const shares = sharesOf(order, paid, row.total);
  return {
    ...row,
    seller: text(record(order.seller).displayName, 200) || null,
    items: (Array.isArray(order.lines) ? order.lines : [])
      .map(record)
      .map((line) => ({
        id: text(line.itemId, 64),
        title: text(line.itemTitle, 200),
      }))
      .filter((item) => HEX24.test(item.id)),
    lines,
    ...(renews
      ? keptOf(firstPaymentOf(order), shares)
      : keptOf(order, shares, row.refunded)),
    paid,
    // Of a price in parts (#395), only what came in can go back.
    refundable: renews
      ? leftOf(latestPaid(payments))
      : Math.max(paid - row.refunded, 0),
    renews,
    paymentsRead: Array.isArray(order.payments),
    inParts: parts !== null,
    payments,
    refunds,
    discount: orderCode(order),
    shape: text(order.shape, 40),
    ship: readShip(order, sold, row.standing),
  };
}
