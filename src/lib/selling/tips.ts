/*
 * Tips and pay what you want (#361, part of #342): the Tip jar section
 * sells a `tip` item, which Buildbase prices pay what you want only. Its
 * preset amounts are links to `/buy/<section>?amount=<minor>`, which only
 * prefills the buy page's amount box: the buy page reads the live item
 * and checks the amount again on every press (#342 settled 1 to 3).
 *
 * A fan may leave an optional private message with a tip (#342 2.a, the
 * owner's yes on 18 Dec 2026): up to TIP_MESSAGE_MAX characters, kept by
 * Levuche in `tip_messages` by order id and page (Buildbase has no place
 * for it), written only once a checkout has started, shown to the owner
 * and admins (`seeSales`) beside paid orders only, hidden once refunded,
 * deleted with the page, never on the live page and never given to an AI
 * agent. No email or name is kept with it.
 *
 * Plain data and functions, with D1's types only, so the app, the sites
 * Worker and node's test runner share them. No money is written here:
 * every amount comes from the item (levuche-selling rule 2).
 */
import type { D1Database } from '@cloudflare/workers-types';
import { minorDigits } from '../currency.ts';
import { sellerPart } from './db.ts';
import type { OrderStanding } from './order.ts';
import {
  amountFits,
  amountTyped,
  type PriceTerms,
  termsOf,
  typedAmount,
} from './price-terms.ts';

/** Buildbase's item type for a tip (#362, made by the owner). */
export const TIP_TYPE = 'tip';

/** The section that sells a tip. */
export const TIP_JAR = 'tip-jar';

/** The most characters a fan's message takes (#342 2.a). */
export const TIP_MESSAGE_MAX = 300;

/** The form field the message box posts, as ui's BuySummary names it. */
export const TIP_MESSAGE_FIELD = 'q.message';

/**
 * The amounts a new tip jar starts with, as @levuche/ui's TipJar does
 * when a section saved none (its `amounts` default), in minor units.
 * Never a price: the gate and the buy page check them against the item.
 */
export const DEFAULT_TIP_AMOUNTS: readonly number[] = [300, 500, 1000];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A tip jar's preset amounts as saved, in minor units: its own list, or
 * ui's default when it saved none. Anything that isn't a whole number
 * above 0 is kept, so the check can refuse it.
 */
export function presetAmounts(props: unknown): readonly unknown[] {
  const amounts = isRecord(props) ? props.amounts : undefined;
  return Array.isArray(amounts) ? amounts : DEFAULT_TIP_AMOUNTS;
}

/**
 * A preset amount as a creator types it in the editor (#1280), from the
 * minor units it is saved in: 3 for 300 cents, 2.50 for 250, 500 for ¥500
 * (the currency's own minor digits, minorDigits). Anything that isn't a
 * whole number of minor units shows as it is, so it can be fixed.
 */
export function presetTyped(amount: unknown, currency: string): string {
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount < 0)
    return amount === undefined || amount === null ? '' : String(amount);
  const typed = amountTyped(amount, currency);
  const digits = minorDigits(currency);
  return digits && amount % 10 ** digits === 0
    ? String(amount / 10 ** digits)
    : typed;
}

/**
 * What a creator typed for a preset, in the minor units it is saved in, or
 * null when it isn't an amount of that currency ("2.505" for dollars).
 */
export function presetFromTyped(text: string, currency: string): number | null {
  return typedAmount(text, currency);
}

/** A whole number of minor units above 0. */
const isMinor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0;

/**
 * Whether every preset fits the item's price: a whole amount within its
 * least and most. A tip is pay what you want only, so a fixed price never
 * fits a tip jar. An empty list fits: the jar then shows "Other amount".
 */
export function presetsFit(
  amounts: readonly unknown[],
  terms: (Partial<PriceTerms> & { amount: number }) | null
): boolean {
  if (!terms) return false;
  if (termsOf(terms).priceMode !== 'pwyw') return false;
  return amounts.every(
    (amount) => isMinor(amount) && amountFits(terms, amount) === 'fits'
  );
}

/**
 * The presets a live tip jar links to: only those that fit the confirmed
 * price, so a page never offers an amount its buy page would refuse.
 */
export function livePresets(
  amounts: readonly unknown[],
  terms: Partial<PriceTerms> & { amount: number }
): number[] {
  return amounts.filter(
    (amount): amount is number =>
      isMinor(amount) && amountFits(terms, amount) === 'fits'
  );
}

/**
 * The amount box's first value from `?amount=` (a preset's link), as a
 * buyer types it, or undefined: only a whole number of minor units that
 * fits the price prefills. It never sets what is charged: the press posts
 * the box, and the buy page checks it again.
 */
export function prefilledAmount(
  query: string | null,
  price: (Partial<PriceTerms> & { amount: number; currency: string }) | null
): string | undefined {
  if (!price || termsOf(price).priceMode !== 'pwyw' || !query) return;
  if (!/^\d{1,8}$/.test(query)) return;
  const minor = Number(query);
  if (!isMinor(minor) || amountFits(price, minor) !== 'fits') return;
  return amountTyped(minor, price.currency);
}

/**
 * A fan's message as kept: trimmed, with control characters but line
 * breaks taken out; `null` when empty, `too-long` past TIP_MESSAGE_MAX
 * characters (counted as a person reads them, not in bytes).
 */
export function cleanTipMessage(
  raw: unknown
): { message: string | null } | { invalid: 'too-long' } {
  if (typeof raw !== 'string') return { message: null };
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim();
  if (!text) return { message: null };
  if ([...text].length > TIP_MESSAGE_MAX) return { invalid: 'too-long' };
  return { message: text };
}

/** Buildbase's order ids. */
const ORDER_ID = /^[a-f0-9]{24}$/;

/**
 * The fans' messages a creator sees beside their orders: only for orders
 * that are paid now. A refunded, partly refunded, disputed or unpaid order
 * shows none (#342 2.a: hidden on refund).
 */
export function tipMessagesShown(
  orders: readonly { id: string; standing: OrderStanding }[],
  messages: ReadonlyMap<string, string>
): Record<string, string> {
  const shown: Record<string, string> = {};
  for (const order of orders)
    if (order.standing === 'paid' && messages.has(order.id))
      shown[order.id] = messages.get(order.id)!;
  return shown;
}

/**
 * The `tip_messages` table (migrations/0056_tip_messages.sql). A message
 * is written once per order, by the buy page, after Buildbase started its
 * checkout; read only by the Orders screen for a page the reader may see
 * sales of. Purged with the page (purgeDeletedSites).
 */
export function tipMessageStore(selling: D1Database) {
  return {
    /**
     * Keeps one message for an order; a second for the same order is
     * dropped. `sellerId` is whose order it is (sellerOf).
     */
    async save(
      siteId: string,
      orderId: string,
      message: string,
      sellerId: string | null,
      now = new Date()
    ): Promise<boolean> {
      if (!ORDER_ID.test(orderId)) return false;
      const clean = cleanTipMessage(message);
      if (!('message' in clean) || !clean.message) return false;
      const seller = await sellerPart(selling, sellerId, 5);
      const result = await selling
        .prepare(
          `INSERT INTO tip_messages
           (order_id, site_id, message, created_at${seller.column})
           VALUES (?1, ?2, ?3, ?4${seller.value})
           ON CONFLICT (order_id) DO NOTHING`
        )
        .bind(orderId, siteId, clean.message, now.toISOString(), ...seller.bind)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },

    /** The page's messages for these orders, by order id. */
    async read(
      siteId: string,
      orderIds: readonly string[]
    ): Promise<Map<string, string>> {
      const ids = [...new Set(orderIds.filter((id) => ORDER_ID.test(id)))];
      const found = new Map<string, string>();
      // D1 binds up to 100 values a statement: the page and 90 orders.
      for (let at = 0; at < ids.length; at += 90) {
        const part = ids.slice(at, at + 90);
        const { results } = await selling
          .prepare(
            `SELECT order_id AS orderId, message FROM tip_messages
             WHERE site_id = ?1 AND order_id IN (${part
               .map((_, i) => `?${i + 2}`)
               .join(', ')})`
          )
          .bind(siteId, ...part)
          .all<{ orderId: string; message: string }>();
        for (const row of results) found.set(row.orderId, row.message);
      }
      return found;
    },
  };
}
