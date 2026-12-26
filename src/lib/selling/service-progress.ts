/**
 * How an order of custom work is going (#395): requested, in progress,
 * late, delivered or turned down, from what Levuche keeps of it and where
 * the order's money stands. Plain data and functions, for the order page,
 * the Requests screen, the daily job and node's test runner.
 */
import type { OrderStanding } from './order.ts';

/** A note's most characters: Buildbase's own limit for one. */
export const SERVICE_NOTE_MAX = 500;

/** The one file a creator delivers. */
export interface DeliveredFile {
  id: string;
  name: string;
  type: string;
  bytes: number;
}

/** An order of custom work, as Levuche keeps it. No buyer's details. */
export interface ServiceOrder {
  orderId: string;
  title: string;
  package: string | null;
  deliveryDays: number;
  createdAt: string;
  paidAt: string | null;
  dueAt: string | null;
  startedAt: string | null;
  startNote: string | null;
  deliveredAt: string | null;
  deliveryNote: string | null;
  deliveryLink: string | null;
  file: DeliveredFile | null;
  /** The delivered file was replaced, which it can be once. */
  fileReplaced: boolean;
  declinedAt: string | null;
  declineNote: string | null;
  refundedAt: string | null;
}

export type ServiceState =
  'requested' | 'in-progress' | 'late' | 'delivered' | 'refunded';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long after delivery or a refund the answers are kept (S4). The buy
 * page tells buyers, so a change here changes what they read.
 */
export const ANSWERS_KEPT_DAYS = 180;

/** The Requests screen's Due soon: due within 48 hours (#395). */
export const DUE_SOON_MS = 2 * DAY_MS;
/** The job runs once a day, so it looks a day further to say it in time. */
export const DUE_MAIL_MS = 3 * DAY_MS;

/** The Requests screen's groups, in the order they show. */
export const REQUEST_GROUPS = [
  'new',
  'in-progress',
  'due-soon',
  'late',
  'delivered',
  'refunded',
] as const;
export type RequestGroup = (typeof REQUEST_GROUPS)[number];

/** The one group a request is in: how soon it's due before how far it is. */
export function requestGroupOf(
  state: ServiceState,
  due: string | null,
  now = new Date()
): RequestGroup {
  if (state === 'late' || state === 'delivered' || state === 'refunded')
    return state;
  if (due && Date.parse(due) - now.getTime() <= DUE_SOON_MS) return 'due-soon';
  return state === 'requested' ? 'new' : 'in-progress';
}

/**
 * When an order paid at `paidAt` is due: that many whole days later, to the
 * minute, so a clock change or a time zone never moves it.
 */
export const dueAt = (paidAt: Date, days: number) =>
  new Date(paidAt.getTime() + days * DAY_MS);

/** Money came in and hasn't all gone back: the work is owed or done. */
const HELD: ReadonlySet<OrderStanding> = new Set([
  'paid',
  'part-paid',
  'partly-refunded',
  'disputed',
]);
export const isHeld = (standing: OrderStanding) => HELD.has(standing);

/** Where the order stands now; null for one that was never paid. */
export function serviceStateOf(
  standing: OrderStanding,
  order: Pick<ServiceOrder, 'startedAt' | 'deliveredAt' | 'dueAt'>,
  now = new Date()
): ServiceState | null {
  if (standing === 'refunded') return 'refunded';
  if (!isHeld(standing)) return null;
  if (order.deliveredAt) return 'delivered';
  if (order.dueAt && Date.parse(order.dueAt) < now.getTime()) return 'late';
  return order.startedAt ? 'in-progress' : 'requested';
}

/** The R2 key of a delivered file: never under the pictures' own prefix. */
export const serviceFileKey = (id: string) => `service-files/${id}`;

/**
 * A download's Content-Disposition: the file's name in plain characters,
 * and the whole of it for browsers that read `filename*`.
 */
export function downloadAs(name: string) {
  const plain = name.replace(/[^\w. -]+/g, '_').slice(0, 100) || 'file';
  const whole = encodeURIComponent(name).replace(
    /['()*]/g,
    (one) => `%${one.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `attachment; filename="${plain}"; filename*=UTF-8''${whole}`;
}
