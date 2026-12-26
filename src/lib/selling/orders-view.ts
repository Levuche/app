/*
 * Selling > Orders as a table (#1065): every order the page has, searched
 * by any field, filtered by where it stands, sorted by any column and cut
 * into pages, in the app's own table (src/components/data-table) and its
 * address (?q=&state=&sort=&page=). Buildbase's list of sales takes no
 * search, so the screen reads the orders whole (up to ORDERS_READ_MAX)
 * and this does the rest. Plain data and functions, for node's test
 * runner; no ui, no fetch.
 */
import { toCsv } from '../csv.ts';
import {
  matchesSearch,
  pageOf,
  readSort,
  sortRows,
  type TablePage,
  type TableQuery,
  type TableSort,
} from '../table.ts';
import type { OrderStanding } from './order.ts';
import type { SaleDetail, ShipStanding } from './sales.ts';

/** Orders the screen reads at most: 20 of Buildbase's pages of 50. */
export const ORDERS_READ_MAX = 1000;

export const ORDER_COLUMNS = [
  'date',
  'order',
  'product',
  'buyer',
  'email',
  'amount',
  'yours',
  'status',
] as const;
export type OrderColumn = (typeof ORDER_COLUMNS)[number];

/** Newest first, until a header says otherwise. */
export const ORDER_SORT: TableSort<OrderColumn> = { key: 'date', desc: true };

/** The filters, in the order they show; Disputed only when there are some. */
export const ORDER_STATES = [
  'paid',
  'part-paid',
  'partly-refunded',
  'refunded',
  'disputed',
] as const satisfies readonly OrderStanding[];

/** The filters for orders that ship (#401), shown once some order does. */
export const SHIP_STATES = [
  'to-ship',
  'shipped',
  'delivered',
] as const satisfies readonly ShipStanding[];

/** Every filter the address may name. */
export type OrderFilter =
  (typeof ORDER_STATES)[number] | (typeof SHIP_STATES)[number];
const FILTERS: readonly OrderFilter[] = [...SHIP_STATES, ...ORDER_STATES];

const stands = (order: SaleDetail, filter: OrderFilter) =>
  order.standing === filter || order.ship?.standing === filter;

/** How an order is named in the table: the end of its id, in capitals. */
export const orderNumber = (id: string) => id.slice(-8).toUpperCase();

export interface OrderWords {
  standing: (standing: OrderStanding) => string;
  money: (amount: number, currency: string) => string;
  /** What came in of a price that hasn't been paid in full. */
  paidOf: (paid: string, total: string) => string;
}

/**
 * What the buyer paid, as Orders and Overview show it: "$45 of $90" for a
 * deposit whose rest hasn't come in, or never will (#1482).
 */
export const buyerPaid = (
  order: Pick<SaleDetail, 'paid' | 'total' | 'currency'>,
  words: Pick<OrderWords, 'money' | 'paidOf'>
) =>
  order.paid < order.total
    ? words.paidOf(
        words.money(order.paid, order.currency),
        words.money(order.total, order.currency)
      )
    : words.money(order.total, order.currency);

/** Everything an order can be found by. */
export function orderTexts(order: SaleDetail, words: OrderWords): string[] {
  const day = order.at.slice(0, 10);
  const when = new Date(order.at);
  return [
    order.id,
    orderNumber(order.id),
    order.title,
    ...order.lines.flatMap((line) => [
      line.title,
      line.variant ?? '',
      ...line.options,
    ]),
    order.buyer.name ?? '',
    order.buyer.email ?? '',
    words.standing(order.standing),
    words.money(order.total, order.currency),
    words.money(order.paid, order.currency),
    words.money(order.sellerAmount, order.currency),
    order.currency,
    day,
    Number.isNaN(when.getTime())
      ? ''
      : new Intl.DateTimeFormat('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(when),
  ];
}

const sortValue = (order: SaleDetail, key: OrderColumn) => {
  switch (key) {
    case 'date':
      return Date.parse(order.at);
    case 'order':
      return orderNumber(order.id);
    case 'product':
      return order.title;
    case 'buyer':
      return order.buyer.name;
    case 'email':
      return order.buyer.email;
    case 'amount':
      return order.paid;
    case 'yours':
      return order.sellerAmount;
    case 'status':
      return order.standing;
  }
};

export interface OrdersShown {
  page: TablePage<SaleDetail>;
  sort: TableSort<OrderColumn>;
  /** How many of the searched orders stand each way, '' being all. */
  counts: Record<'' | OrderFilter, number>;
  /** The filter asked for, when it's one of ours; '' otherwise. */
  state: '' | OrderFilter;
  /** Every order the search and filter match, sorted, for a download. */
  matched: SaleDetail[];
}

/** The orders a query shows: searched, counted, filtered, sorted, paged. */
export function ordersShown(
  orders: readonly SaleDetail[],
  query: TableQuery,
  words: OrderWords,
  per?: number
): OrdersShown {
  const found = orders.filter((order) =>
    matchesSearch(query.q, orderTexts(order, words))
  );
  const counts = { '': found.length } as OrdersShown['counts'];
  for (const filter of FILTERS)
    counts[filter] = found.filter((order) => stands(order, filter)).length;
  const state = FILTERS.find((filter) => filter === query.state) ?? '';
  const sort = readSort(query, ORDER_COLUMNS, ORDER_SORT);
  const matched = sortRows(
    state ? found.filter((order) => stands(order, state)) : found,
    sort,
    sortValue
  );
  return {
    page: pageOf(matched, query.page, per),
    sort,
    counts,
    state,
    matched,
  };
}

/** Orders as CSV: one row each, money in the currency's own figures. */
export function ordersCsv(
  orders: readonly SaleDetail[],
  words: OrderWords
): string {
  return toCsv([
    [
      'Order',
      'Paid at (UTC)',
      'Products',
      'Buyer',
      'Email',
      'Status',
      'Currency',
      'Amount',
      'Refunded',
      'You get, before Stripe’s fees',
    ],
    ...orders.map((order) => [
      order.id,
      order.at,
      order.lines
        .map(
          (line) =>
            `${line.title}${line.variant ? `, ${line.variant}` : ''}${
              line.quantity > 1 ? ` × ${line.quantity}` : ''
            }`
        )
        .join('; '),
      order.buyer.name ?? '',
      order.buyer.email ?? '',
      words.standing(order.standing),
      order.currency.toUpperCase(),
      words.money(order.paid, order.currency),
      words.money(order.refunded, order.currency),
      words.money(order.sellerAmount, order.currency),
    ]),
  ]);
}

/** Buildbase's shortest wait between two sends of one receipt. */
const RECEIPT_MINUTE = 60;

/**
 * Whether a receipt wasn't sent again because the day's three are used, not
 * because one went a moment ago: both are one refusal, told apart by its
 * wait. False where the SDK doesn't say the wait.
 */
export const dayOfReceiptsUsed = ({
  error,
  retryAfterSeconds,
}: {
  error: string | null;
  retryAfterSeconds?: number | null;
}): boolean => Boolean(error) && (retryAfterSeconds ?? 0) > RECEIPT_MINUTE;
