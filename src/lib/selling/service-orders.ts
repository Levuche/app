/**
 * The orders of custom work a page took, with the buyers' answers (#395):
 * `service_orders` and `order_answers` (migrations/0081_service_orders.sql).
 *
 * Buildbase keeps the order, the buyer and the money; it has no field for
 * the answers at guest checkout, so Levuche keeps those. They are read only
 * for a page the reader may see sales of (`seeSales`), beside a paid order,
 * and never by an AI agent. Nothing here logs an answer or an order token.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { sellerPart } from './db.ts';
import type { AskedAnswer } from './service-buy.ts';
import {
  type DeliveredFile,
  DUE_MAIL_MS,
  dueAt,
  type ServiceOrder,
} from './service-progress.ts';

/** Buildbase's order ids. */
const ORDER_ID = /^[a-f0-9]{24}$/;

/** What the buy page keeps for an order it started. */
export interface NewServiceOrder {
  siteId: string;
  /** Whose order it is (sellerForRow). */
  sellerId: string | null;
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

/** The emails sent about an order, each once (0083_service_mails.sql). */
export type ServiceMail =
  'new' | 'due' | 'late' | 'requested' | 'ready' | 'rest' | 'declined';

/** An order the daily job looks at, with its page and the buyer's token. */
export interface NightOrder {
  siteId: string;
  /** Opens the buyer's order; null once it was emptied. Never logged. */
  token: string | null;
  order: ServiceOrder;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after delivery or a refund the answers are kept (S4). */
export const ANSWERS_KEPT_DAYS = 180;
/**
 * How long after delivery the buyer's order token is kept for emails; after
 * a refund, only as long as its email is tried.
 */
export const TOKEN_KEPT_DAYS = 30;
/** A checkout nobody paid by then is over: Buildbase ends one in a day. */
export const UNPAID_KEPT_DAYS = 2;
/** An email that couldn't go is tried again for this many days. */
const MAIL_TRIED_DAYS = 7;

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

export function serviceOrderStore(selling: D1Database) {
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
      const seller = await sellerPart(selling, order.sellerId, 9);
      const answers = await sellerPart(selling, order.sellerId, 8);
      await selling.batch([
        selling
          .prepare(
            `INSERT OR IGNORE INTO service_orders
             (order_id, site_id, block_id, title, package, delivery_days,
              order_token, created_at${seller.column})
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8${seller.value})`
          )
          .bind(
            order.orderId,
            order.siteId,
            order.blockId,
            order.title,
            order.package,
            order.deliveryDays,
            order.orderToken,
            at,
            ...seller.bind
          ),
        ...order.answers.map((one, position) =>
          selling
            .prepare(
              `INSERT OR IGNORE INTO order_answers
               (order_id, site_id, position, question_key, question, answer,
                created_at${answers.column})
               VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7${answers.value})`
            )
            .bind(
              order.orderId,
              order.siteId,
              position,
              one.key,
              one.question,
              one.answer,
              at,
              ...answers.bind
            )
        ),
      ]);
    },

    /** One order of this page; null when it isn't one kept here. */
    async read(siteId: string, orderId: string): Promise<ServiceOrder | null> {
      if (!ORDER_ID.test(orderId)) return null;
      const row = await selling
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
      const { meta } = await selling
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
      const { meta } = await selling
        .prepare(
          `UPDATE service_orders SET refunded_at = ?2
           WHERE order_id = ?1 AND refunded_at IS NULL`
        )
        .bind(orderId, now.toISOString())
        .run();
      return meta.changes > 0;
    },

    /** An order kept for any page, with that page: for the webhook. */
    async find(orderId: string) {
      if (!ORDER_ID.test(orderId)) return null;
      const row = await selling
        .prepare(
          `SELECT site_id AS siteId, ${ORDER} FROM service_orders
           WHERE order_id = ?1`
        )
        .bind(orderId)
        .first<Row & { siteId: string }>();
      if (!row) return null;
      const { siteId, ...rest } = row;
      return { siteId, order: orderOf(rest) };
    },

    /** Every paid order kept for this page, newest first. */
    async list(siteId: string, max = 1000): Promise<ServiceOrder[]> {
      const { results } = await selling
        .prepare(
          `SELECT ${ORDER} FROM service_orders WHERE site_id = ?1
           ORDER BY created_at DESC LIMIT ?2`
        )
        .bind(siteId, max)
        .all<Row>();
      return results.map(orderOf);
    },

    /** The creator started it, with a note to the buyer. Once. */
    async started(orderId: string, note: string | null, now = new Date()) {
      const { meta } = await selling
        .prepare(
          `UPDATE service_orders SET started_at = ?2, start_note = ?3
           WHERE order_id = ?1 AND started_at IS NULL
             AND delivered_at IS NULL AND refunded_at IS NULL`
        )
        .bind(orderId, now.toISOString(), note)
        .run();
      return meta.changes > 0;
    },

    /** The finished work: a note, a link, a file, or some of them. Once. */
    async delivered(
      orderId: string,
      work: {
        note: string | null;
        link: string | null;
        file: DeliveredFile | null;
      },
      now = new Date()
    ) {
      const { meta } = await selling
        .prepare(
          `UPDATE service_orders SET delivered_at = ?2, delivery_note = ?3,
             delivery_link = ?4, file_id = ?5, file_name = ?6, file_type = ?7,
             file_bytes = ?8
           WHERE order_id = ?1 AND delivered_at IS NULL
             AND refunded_at IS NULL`
        )
        .bind(
          orderId,
          now.toISOString(),
          work.note,
          work.link,
          work.file?.id ?? null,
          work.file?.name ?? null,
          work.file?.type ?? null,
          work.file?.bytes ?? null
        )
        .run();
      return meta.changes > 0;
    },

    /** Another file in place of the delivered one, the one time it may be. */
    async replacedFile(orderId: string, file: DeliveredFile, now = new Date()) {
      const { meta } = await selling
        .prepare(
          `UPDATE service_orders SET file_id = ?2, file_name = ?3,
             file_type = ?4, file_bytes = ?5, file_replaced_at = ?6
           WHERE order_id = ?1 AND delivered_at IS NOT NULL
             AND file_id IS NOT NULL AND file_replaced_at IS NULL
             AND refunded_at IS NULL`
        )
        .bind(
          orderId,
          file.id,
          file.name,
          file.type,
          file.bytes,
          now.toISOString()
        )
        .run();
      return meta.changes > 0;
    },

    /** The creator couldn't take it, and all of it was refunded. */
    async declined(orderId: string, note: string | null, now = new Date()) {
      await selling
        .prepare(
          `UPDATE service_orders SET declined_at = ?2, decline_note = ?3,
             refunded_at = coalesce(refunded_at, ?2)
           WHERE order_id = ?1 AND declined_at IS NULL
             AND delivered_at IS NULL`
        )
        .bind(orderId, now.toISOString(), note)
        .run();
    },

    /** The buyer's order token, for a link in an email to them only. */
    async token(orderId: string): Promise<string | null> {
      const row = await selling
        .prepare(
          'SELECT order_token AS token FROM service_orders WHERE order_id = ?1'
        )
        .bind(orderId)
        .first<{ token: string | null }>();
      return row?.token ?? null;
    },

    async mailed(orderId: string, kind: ServiceMail): Promise<boolean> {
      const row = await selling
        .prepare(
          `SELECT 1 AS yes FROM service_mails
           WHERE order_id = ?1 AND kind = ?2`
        )
        .bind(orderId, kind)
        .first();
      return row !== null;
    },

    async noteMail(orderId: string, kind: ServiceMail, now = new Date()) {
      await selling
        .prepare(
          `INSERT OR IGNORE INTO service_mails (order_id, kind, sent_at)
           VALUES (?1, ?2, ?3)`
        )
        .bind(orderId, kind, now.toISOString())
        .run();
    },

    /**
     * What the daily job looks at: checkouts not seen paid yet, and orders
     * with an email still to go. A few at a time, oldest first.
     */
    async night(
      look: 'unpaid' | 'new' | 'ready' | 'due' | 'late' | 'declined',
      now: Date,
      max: number
    ): Promise<NightOrder[]> {
      const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
      const tried = at(-MAIL_TRIED_DAYS * DAY_MS);
      // Each is `[condition, ?1, ?2]`; the email's own row must be missing.
      const looks = {
        // An hour old: the buyer may still be paying.
        unpaid: [
          `paid_at IS NULL AND refunded_at IS NULL AND created_at < ?1
           AND created_at > ?2`,
          at(-60 * 60 * 1000),
          '',
        ],
        new: [
          `delivered_at IS NULL AND refunded_at IS NULL AND paid_at <= ?1
           AND paid_at > ?2`,
          at(0),
          tried,
        ],
        ready: [
          `refunded_at IS NULL AND delivered_at <= ?1 AND delivered_at > ?2`,
          at(0),
          tried,
        ],
        declined: [`declined_at <= ?1 AND declined_at > ?2`, at(0), tried],
        // Work due in a day or two was told so when it was paid.
        due: [
          `delivered_at IS NULL AND refunded_at IS NULL AND delivery_days > 3
           AND due_at <= ?1 AND due_at > ?2`,
          at(DUE_MAIL_MS),
          at(0),
        ],
        late: [
          `delivered_at IS NULL AND refunded_at IS NULL AND due_at <= ?1
           AND due_at > ?2`,
          at(0),
          tried,
        ],
      } as const;
      const [where, first, second] = looks[look];
      const { results } = await selling
        .prepare(
          `SELECT site_id AS siteId, order_token AS token, ${ORDER}
           FROM service_orders WHERE ${where}
             AND NOT EXISTS (SELECT 1 FROM service_mails m
               WHERE m.order_id = service_orders.order_id AND m.kind = ?3)
           ORDER BY created_at LIMIT ?4`
        )
        .bind(first, second, look, max)
        .all<Row & { siteId: string; token: string | null }>();
      return results.map(({ siteId, token, ...row }) => ({
        siteId,
        token,
        order: orderOf(row),
      }));
    },

    /** Forgets a checkout nobody paid, with its answers. */
    async forget(orderId: string) {
      await selling
        .prepare(
          'DELETE FROM service_orders WHERE order_id = ?1 AND paid_at IS NULL'
        )
        .bind(orderId)
        .run();
    },

    /**
     * Deletes the answers of work delivered or refunded long ago, and
     * empties the order tokens no email needs any more. The delivered work
     * stays, for the buyer. Returns how many orders lost each.
     */
    async clean(now = new Date()) {
      const before = (days: number) =>
        new Date(now.getTime() - days * DAY_MS).toISOString();
      const [answers, tokens] = await selling.batch([
        selling
          .prepare(
            `DELETE FROM order_answers WHERE order_id IN (
               SELECT order_id FROM service_orders
               WHERE coalesce(refunded_at, delivered_at) < ?1)`
          )
          .bind(before(ANSWERS_KEPT_DAYS)),
        selling
          .prepare(
            `UPDATE service_orders SET order_token = NULL
             WHERE order_token IS NOT NULL
               AND (refunded_at < ?2 OR delivered_at < ?1)`
          )
          .bind(before(TOKEN_KEPT_DAYS), before(MAIL_TRIED_DAYS)),
      ]);
      return { answers: answers.meta.changes, tokens: tokens.meta.changes };
    },

    /** An order's answers on this page, in the order they were asked. */
    async answers(siteId: string, orderId: string): Promise<KeptAnswer[]> {
      if (!ORDER_ID.test(orderId)) return [];
      const { results } = await selling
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
