/**
 * The orders of custom work a page took, with the buyers' answers (#395):
 * `service_orders` and `order_answers` (migrations/0065_service_orders.sql).
 *
 * Buildbase keeps the order, the buyer and the money; it has no field for
 * the answers at guest checkout, so Levuche keeps those. They are read only
 * for a page the reader may see sales of (`seeSales`), beside a paid order,
 * and never by an AI agent. Nothing here logs an answer or an order token.
 */
import type { D1Database } from '@cloudflare/workers-types';
import type { AskedAnswer } from './service-buy.ts';
import { dueAt, type ServiceOrder } from './service-progress.ts';

/** Buildbase's order ids. */
const ORDER_ID = /^[a-f0-9]{24}$/;

/** What the buy page keeps for an order it started. */
export interface NewServiceOrder {
  siteId: string;
  orderId: string;
  blockId: string;
  title: string;
  /** The package's name; null for a service with one unnamed package. */
  package: string | null;
  deliveryDays: number;
  /** Opens the buyer's order page; never shown or logged. */
  orderToken: string;
  answers: readonly AskedAnswer[];
}

/** An order's answer as read back, in the order it was asked. */
export interface KeptAnswer {
  question: string;
  answer: string;
}

/** The columns of an order, as ServiceOrder names them. */
const ORDER = `order_id AS orderId, title, package,
  delivery_days AS deliveryDays, created_at AS createdAt, paid_at AS paidAt,
  due_at AS dueAt, started_at AS startedAt, start_note AS startNote,
  delivered_at AS deliveredAt, delivery_note AS deliveryNote,
  delivery_link AS deliveryLink, file_id AS fileId, file_name AS fileName,
  file_type AS fileType, file_bytes AS fileBytes,
  file_replaced_at AS fileReplacedAt, declined_at AS declinedAt,
  decline_note AS declineNote, refunded_at AS refundedAt`;

type Row = Omit<ServiceOrder, 'file' | 'fileReplaced'> & {
  fileId: string | null;
  fileName: string | null;
  fileType: string | null;
  fileBytes: number | null;
  fileReplacedAt: string | null;
};

function orderOf(row: Row): ServiceOrder {
  const { fileId, fileName, fileType, fileBytes, fileReplacedAt, ...rest } =
    row;
  return {
    ...rest,
    file: fileId
      ? {
          id: fileId,
          name: fileName ?? 'file',
          type: fileType ?? 'application/octet-stream',
          bytes: fileBytes ?? 0,
        }
      : null,
    fileReplaced: fileReplacedAt !== null,
  };
}

export function serviceOrderStore(db: D1Database) {
  return {
    /**
     * Keeps an order and its answers together, or neither. Throws when they
     * can't be kept: the buyer must not go on to pay for work whose brief
     * was lost. A second save for the same order keeps the first.
     */
    async start(order: NewServiceOrder, now = new Date()): Promise<void> {
      if (!ORDER_ID.test(order.orderId) || !order.orderToken)
        throw new Error('A service order has no id or token');
      const at = now.toISOString();
      await db.batch([
        db
          .prepare(
            `INSERT OR IGNORE INTO service_orders
             (order_id, site_id, block_id, title, package, delivery_days,
              order_token, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
          )
          .bind(
            order.orderId,
            order.siteId,
            order.blockId,
            order.title,
            order.package,
            order.deliveryDays,
            order.orderToken,
            at
          ),
        ...order.answers.map((one, position) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO order_answers
               (order_id, site_id, position, question_key, question, answer,
                created_at)
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
            )
            .bind(
              order.orderId,
              order.siteId,
              position,
              one.key,
              one.question,
              one.answer,
              at
            )
        ),
      ]);
    },

    /** One order of this page; null when it isn't one kept here. */
    async read(siteId: string, orderId: string): Promise<ServiceOrder | null> {
      if (!ORDER_ID.test(orderId)) return null;
      const row = await db
        .prepare(
          `SELECT ${ORDER} FROM service_orders
           WHERE site_id = ?1 AND order_id = ?2`
        )
        .bind(siteId, orderId)
        .first<Row>();
      return row && orderOf(row);
    },

    /**
     * Notes that Buildbase says the order, or its deposit, is paid, and
     * when it's due from then. True the first time only.
     */
    async paid(order: ServiceOrder, paidAt: Date): Promise<boolean> {
      const { meta } = await db
        .prepare(
          `UPDATE service_orders SET paid_at = ?2, due_at = ?3
           WHERE order_id = ?1 AND paid_at IS NULL`
        )
        .bind(
          order.orderId,
          paidAt.toISOString(),
          dueAt(paidAt, order.deliveryDays).toISOString()
        )
        .run();
      return meta.changes > 0;
    },

    /** Notes that all of it was refunded. True the first time only. */
    async refunded(orderId: string, now = new Date()): Promise<boolean> {
      const { meta } = await db
        .prepare(
          `UPDATE service_orders SET refunded_at = ?2
           WHERE order_id = ?1 AND refunded_at IS NULL`
        )
        .bind(orderId, now.toISOString())
        .run();
      return meta.changes > 0;
    },

    /** An order's answers on this page, in the order they were asked. */
    async answers(siteId: string, orderId: string): Promise<KeptAnswer[]> {
      if (!ORDER_ID.test(orderId)) return [];
      const { results } = await db
        .prepare(
          `SELECT question, answer FROM order_answers
           WHERE site_id = ?1 AND order_id = ?2 ORDER BY position`
        )
        .bind(siteId, orderId)
        .all<KeptAnswer>();
      return results;
    },
  };
}
