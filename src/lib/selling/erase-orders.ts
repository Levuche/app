/*
 * Forgetting an erased buyer (app#1572). Buildbase erases a person and says
 * only which orders were theirs: in the signed event `buyer.erased`, and in
 * a list its server API keeps for 400 days. What Levuche keeps about those
 * orders goes here: a fan's message with a tip, the answers and notes of
 * custom work, the file or link that was delivered, the buyer's order token,
 * and which emails went to them.
 *
 * What a course keeps of them is in the learners' database and goes the same
 * way (../courses/erase.ts): progress, answers, certificates and the names
 * on them. A gift's receiver keeps theirs.
 *
 * What stays has no name, email or words in it: where an order came from
 * (order_origins), what was agreed to (buyer_consents), Buildbase's events
 * (selling_events), and a stop of a seller's emails (buyer_email_stops, a
 * one-way hash), so nobody who asked for no emails gets one again.
 *
 * Two callers: the webhook (../billing-events.ts) and the nightly look at
 * the list (sites/src/erased-buyers.ts), for an event that never came and
 * for a database put back from a copy. A part's own row is written last, so
 * one that failed halfway is done again, and every step can run twice.
 */
import { type CoursesEnv, eraseCourseOrders } from '../courses/erase.ts';
import type { FileBucket } from '../files.ts';
import { sellingDb, type SellingEnv } from './db.ts';
import { serviceFileKey } from './service-progress.ts';

/** Buildbase's event: `{ runId, part, parts, orderIds, sellerIds }`. */
export const BUYER_ERASED = 'buyer.erased';

/** Buildbase puts at most 500 orders in a part. */
const MOST_ORDERS = 500;
/** Any provider's id: letters, digits, dashes. */
const ID = /^[A-Za-z0-9_-]{1,100}$/;

/** One part of an erasure: ids only. */
export interface Erasure {
  /** `<run id>-<part>`, the same however Levuche heard of it. */
  id: string;
  orderIds: string[];
}

/**
 * The erasure an event's `data`, or a row of Buildbase's list, names. Null
 * when any of it can't be read: half an erasure must not pass for a whole
 * one, so the caller refuses it and Buildbase sends it again.
 */
export function readErasure(value: unknown): Erasure | null {
  if (!value || typeof value !== 'object') return null;
  const { runId, part, orderIds } = value as Record<string, unknown>;
  if (typeof runId !== 'string' || !ID.test(runId)) return null;
  if (!Number.isSafeInteger(part) || (part as number) < 0) return null;
  if (!Array.isArray(orderIds) || orderIds.length > MOST_ORDERS) return null;
  if (!orderIds.every((id) => typeof id === 'string' && ID.test(id)))
    return null;
  return { id: `${runId}-${part}`, orderIds: orderIds as string[] };
}

/** Which of these parts were done before. */
export async function erasuresDone(
  env: SellingEnv,
  ids: readonly string[]
): Promise<Set<string>> {
  const { results } = await sellingDb(env)
    .prepare(
      `SELECT id FROM buyer_erasures
       WHERE id IN (SELECT value FROM json_each(?1))`
    )
    .bind(JSON.stringify(ids))
    .all<{ id: string }>();
  return new Set(results.map((one) => one.id));
}

/**
 * Forgets what Levuche kept about the orders of one part. `duplicate` when
 * it was done before; throws when a step fails, and then nothing says it
 * was done. So it does while the learners' database can't be asked: that
 * part is tried again, and never passes for whole.
 */
export async function eraseOrders(
  env: CoursesEnv,
  files: Pick<FileBucket, 'delete'>,
  erasure: Erasure,
  heardBy: 'event' | 'list',
  now = new Date()
): Promise<'erased' | 'duplicate'> {
  const selling = sellingDb(env);
  if ((await erasuresDone(env, [erasure.id])).size) return 'duplicate';
  const orders = JSON.stringify(erasure.orderIds);
  const theirs = 'order_id IN (SELECT value FROM json_each(?1))';
  const { results: work } = await selling
    .prepare(
      `SELECT file_id AS id FROM service_orders
       WHERE ${theirs} AND file_id IS NOT NULL`
    )
    .bind(orders)
    .all<{ id: string }>();
  // The bytes first: if this stops halfway, the rows still say where they
  // are.
  if (work.length)
    await files.delete(work.map((file) => serviceFileKey(file.id)));
  const step = (sql: string) => selling.prepare(sql).bind(orders);
  await selling.batch([
    step(`DELETE FROM tip_messages WHERE ${theirs}`),
    step(`DELETE FROM order_answers WHERE ${theirs}`),
    // A sign-up's copy has a sign-up's id there, never an order's.
    step(
      `DELETE FROM buyer_email_recipients WHERE person = 'order' AND ${theirs}`
    ),
    // The row stays, so the reminder isn't made again from the buyer's yes.
    step(
      `UPDATE checkout_reminders SET email_key = NULL,
         status = CASE status WHEN 'waiting' THEN 'skipped' ELSE status END
       WHERE ${theirs}`
    ),
    // A checkout nobody has paid keeps its token: the nightly job needs it
    // to see that it's over, and then forgets the row whole.
    step(
      `UPDATE service_orders SET start_note = NULL, delivery_note = NULL,
         decline_note = NULL, delivery_link = NULL, file_id = NULL,
         file_name = NULL, file_type = NULL, file_bytes = NULL,
         order_token = CASE WHEN paid_at IS NULL THEN order_token END
       WHERE ${theirs}`
    ),
  ]);
  await eraseCourseOrders(env, erasure.orderIds);
  // Last. Another caller may have done the same part meanwhile.
  await selling
    .prepare(
      `INSERT INTO buyer_erasures (id, orders, heard_by, done_at)
       VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO NOTHING`
    )
    .bind(erasure.id, erasure.orderIds.length, heardBy, now.toISOString())
    .run();
  return 'erased';
}
