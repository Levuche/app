/**
 * The Requests screen's rows (#395): the page's orders of custom work, as
 * Buildbase has their money and Levuche has their work, in one of six
 * groups each. Plain data and functions, for node's test runner. Buyers'
 * names are for the owner and admins (`seeSales`) and never kept.
 */
import type { SaleDetail } from './sales.ts';
import {
  dueAt,
  isHeld,
  REQUEST_GROUPS,
  type RequestGroup,
  requestGroupOf,
  type ServiceOrder,
  serviceStateOf,
} from './service-progress.ts';
import { SERVICE_TYPE } from './services.ts';

export interface RequestRow {
  id: string;
  title: string;
  package: string | null;
  buyer: string | null;
  /** When it's due; null when it was refunded before that was known. */
  dueAt: string | null;
  group: RequestGroup;
  /** What came in, and the whole price, in minor units. */
  paid: number;
  total: number;
  currency: string;
}

/**
 * One request: null for a sale that isn't custom work or isn't kept here.
 * A paid order nothing has noticed yet is due from when it was paid.
 */
export function requestOf(
  sale: SaleDetail,
  kept: ServiceOrder | undefined,
  now = new Date()
): RequestRow | null {
  if (!kept || sale.lines[0]?.typeKey !== SERVICE_TYPE) return null;
  const due =
    kept.dueAt ??
    (isHeld(sale.standing)
      ? dueAt(new Date(sale.at), kept.deliveryDays).toISOString()
      : null);
  const state = serviceStateOf(sale.standing, { ...kept, dueAt: due }, now);
  if (!state) return null;
  return {
    id: sale.id,
    title: kept.title || sale.title,
    package: kept.package,
    buyer: sale.buyer.name,
    dueAt: due,
    group: requestGroupOf(state, due, now),
    paid: sale.paid,
    total: sale.total,
    currency: sale.currency,
  };
}

/** Work still to do first, soonest due first; the rest newest first. */
export function requestsShown(
  rows: readonly RequestRow[],
  asked: string | undefined
): {
  rows: RequestRow[];
  group: RequestGroup | '';
  counts: Record<RequestGroup, number>;
} {
  const group = REQUEST_GROUPS.find((one) => one === asked) ?? '';
  const counts = Object.fromEntries(
    REQUEST_GROUPS.map((one) => [
      one,
      rows.filter((row) => row.group === one).length,
    ])
  ) as Record<RequestGroup, number>;
  const over = (row: RequestRow) =>
    row.group === 'delivered' || row.group === 'refunded';
  const at = (row: RequestRow) => Date.parse(row.dueAt ?? '') || 0;
  return {
    group,
    counts,
    rows: rows
      .filter((row) => !group || row.group === group)
      .sort((a, b) =>
        over(a) !== over(b)
          ? Number(over(a)) - Number(over(b))
          : over(a)
            ? at(b) - at(a)
            : at(a) - at(b)
      ),
  };
}
