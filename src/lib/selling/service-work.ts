/**
 * A creator's work on an order of custom work (#395), at Buildbase: reading
 * the sale, marking its line started or done, charging the rest of a
 * deposit and refunding all of it. Every call is made as the person signed
 * in to the app, so Buildbase checks `workspace:selling:manage` again; the
 * route (`/api/sites/[workspaceId]/requests/[orderId]`) has refused AI
 * agents before. Nothing here logs a buyer, a note or an address.
 */
import { orderPartsOf, type OrderParts, paidAtOf } from './order.ts';
import { readSaleDetail, type SaleDetail } from './sales.ts';
import { SERVICE_TYPE } from './services.ts';

const TIMEOUT_MS = 15_000;
const HEX24 = /^[a-f0-9]{24}$/;

export interface WorkConfig {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  fetchFn?: typeof fetch;
}

/** One sale of custom work, with what the actions need of it. */
export interface ServiceSale {
  detail: SaleDetail;
  parts: OrderParts | null;
  /** The part still to charge, when Buildbase would take a charge. */
  rest: { index: number; amount: number; failed: boolean } | null;
  paidAt: string | null;
  /** The seller's name, as buyers read it. */
  seller: string;
  lineKey: string;
  /** Buildbase's own state of the line, as `due` or `fulfilled`. */
  fulfilment: string;
  /** What each payment took and gave back, oldest first. */
  payments: { id: string; amount: number; refunded: number }[];
}

/** Why Buildbase didn't do something: a word for the route to answer with. */
export type WorkRefusal = 'gone' | 'not-allowed' | 'refused' | 'unavailable';

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
const count = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : 0;

/** A sale as Buildbase answers it; null when it isn't custom work. */
export function readServiceSale(body: unknown): ServiceSale | null {
  const detail = readSaleDetail(body);
  const line = detail?.lines[0];
  if (!detail || line?.typeKey !== SERVICE_TYPE) return null;
  const order = record(body);
  const parts = (Array.isArray(order.parts) ? order.parts : []).map(record);
  const rest = parts.find(
    (part) =>
      count(part.index) > 0 &&
      (part.status === 'due' || part.status === 'failed')
  );
  return {
    detail,
    parts: orderPartsOf(order),
    rest: rest
      ? {
          index: count(rest.index),
          amount: count(rest.amount),
          failed: rest.status === 'failed',
        }
      : null,
    paidAt: paidAtOf(order),
    seller:
      typeof record(order.seller).displayName === 'string'
        ? (record(order.seller).displayName as string).trim().slice(0, 200)
        : '',
    lineKey: line.key,
    fulfilment: String(
      record((order.lines as unknown[])[0]).fulfilment ?? 'not_required'
    ),
    payments: (Array.isArray(order.payments) ? order.payments : [])
      .map(record)
      .filter((one) => typeof one.id === 'string' && HEX24.test(one.id))
      .map((one) => ({
        id: one.id as string,
        amount: count(one.amount),
        refunded: count(one.refunded),
      })),
  };
}

async function call(
  config: WorkConfig,
  path: string,
  body?: unknown
): Promise<{ ok: unknown } | { refused: WorkRefusal }> {
  if (!config.sessionId) return { refused: 'not-allowed' };
  let answer: Response;
  try {
    answer = await (config.fetchFn ?? fetch)(
      `${config.serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(config.workspaceId)}/sales/${path}`,
      {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          'x-session-id': config.sessionId,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch {
    console.error('service work: Buildbase', 'network');
    return { refused: 'unavailable' };
  }
  if (answer.ok) return { ok: await answer.json().catch(() => null) };
  // The status and Buildbase's code only: its message may name a buyer.
  const code = record(await answer.json().catch(() => null)).code;
  console.error(
    'service work: Buildbase',
    answer.status,
    typeof code === 'string' ? code.slice(0, 60) : ''
  );
  return {
    refused:
      answer.status === 404
        ? 'gone'
        : answer.status === 401 || answer.status === 403
          ? 'not-allowed'
          : answer.status >= 500 || answer.status === 429
            ? 'unavailable'
            : 'refused',
  };
}

/** The sale by its id, for someone who may see the page's sales. */
export async function readWork(
  config: WorkConfig,
  orderId: string
): Promise<{ sale: ServiceSale } | { refused: WorkRefusal }> {
  if (!HEX24.test(orderId)) return { refused: 'gone' };
  const read = await call(config, orderId);
  if ('refused' in read) return read;
  const sale = readServiceSale(read.ok);
  return sale ? { sale } : { refused: 'gone' };
}

/**
 * Marks the sale's line started or done at Buildbase. One already there
 * (a second press after Levuche couldn't write its own row) is done.
 */
export async function markLine(
  config: WorkConfig,
  sale: ServiceSale,
  status: 'in_progress' | 'fulfilled',
  note: string | null
): Promise<{ done: true } | { refused: WorkRefusal }> {
  if (sale.fulfilment === status || sale.fulfilment === 'fulfilled')
    return { done: true };
  const sent = await call(
    config,
    `${sale.detail.id}/lines/${encodeURIComponent(sale.lineKey)}/fulfil`,
    { status, ...(note ? { note } : {}) }
  );
  return 'refused' in sent ? sent : { done: true };
}

/**
 * Charges the rest of a deposit to the card the buyer left. `failed` when
 * the card was refused: the buyer then pays it on their order page.
 * `pending` while the bank hasn't answered yet.
 */
export async function chargeRest(
  config: WorkConfig,
  sale: ServiceSale
): Promise<
  { result: 'paid' | 'failed' | 'pending' } | { refused: WorkRefusal }
> {
  if (!sale.rest) return { refused: 'refused' };
  const sent = await call(
    config,
    `${sale.detail.id}/parts/${sale.rest.index}/charge`,
    {}
  );
  if ('refused' in sent) return sent;
  const answer = record(sent.ok);
  const parts = record(answer.order).parts;
  const part = (Array.isArray(parts) ? parts : [])
    .map(record)
    .find((one) => count(one.index) === sale.rest!.index);
  return {
    result:
      part?.status === 'paid'
        ? 'paid'
        : part?.status === 'failed'
          ? 'failed'
          : 'pending',
  };
}

/**
 * Refunds everything the buyer paid: each payment of an order in parts on
 * its own, as Buildbase asks. `left` when some of it couldn't go back; a
 * second press goes on with the payments still to refund.
 */
export async function refundAll(
  config: WorkConfig,
  sale: ServiceSale,
  reason: string | null
): Promise<{ done: true } | { refused: WorkRefusal; some: boolean }> {
  const why = reason ? { reason } : {};
  if (!sale.parts) {
    if (sale.detail.standing === 'refunded') return { done: true };
    const sent = await call(config, `${sale.detail.id}/refund`, why);
    return 'refused' in sent ? { ...sent, some: false } : { done: true };
  }
  const waiting = sale.payments.filter((one) => one.amount > one.refunded);
  if (!waiting.length && sale.detail.standing !== 'refunded')
    return { refused: 'refused', some: false };
  let some = false;
  for (const payment of waiting) {
    const sent = await call(config, `${sale.detail.id}/refund`, {
      paymentId: payment.id,
      ...why,
    });
    if ('refused' in sent) return { ...sent, some };
    some = true;
  }
  return { done: true };
}
