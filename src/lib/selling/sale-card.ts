/**
 * The sale card in a selling section's settings (#189, SaleCardFlow
 * version B, picked by the owner on 7 Dec): what the section sells, the
 * four SaleSplit lines, the small print, an "I confirm the above" box and
 * Put on sale. Pure: the caller reads the block, Buildbase, the fee rule
 * and the records, and these only shape and compare.
 *
 * A press records exactly what the card showed (`SaleCardShown`). The
 * server works the card out again when the press arrives and refuses it
 * when anything differs (`pressHolds`), so a creator never confirms a
 * price, fee or terms version they weren't shown.
 */
import { cardCurrent, type SaleCard } from './current.ts';
import type { BuildbaseFeeRule, FeeSplit } from './fees.ts';
import type { LiveItem } from './gates.ts';

/** What a Put on sale press agrees to, as the card showed it. */
export interface SaleCardShown {
  card: SaleCard;
  /** sha256 of the fee rule shown (fees.ts feeRuleHash). */
  feeRuleHash: string;
  /** The Seller terms version in effect when it was shown. */
  termsVersion: string;
}

/**
 * - `ready`: never put on sale; the box and Put on sale show.
 * - `confirmed`: the latest press still holds; it goes on sale at Publish.
 * - `stale`: the product or its price changed since the press; the card
 *   asks to confirm the new price.
 */
export type SaleCardState = 'ready' | 'confirmed' | 'stale';

export interface SaleCardView {
  state: SaleCardState;
  title: string;
  /** The fee lines, in minor units of the sale's currency. */
  split: FeeSplit;
  /** Levuche's fee as a percent, in words: "5", "4.5". */
  feePercent: string;
  shown: SaleCardShown;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const HASH = /^[0-9a-f]{64}$/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The card a section's `sell` makes with the item as Buildbase has it now,
 * or null when the item no longer has that variant and price, or the
 * price has no fixed amount above 0 (free claims come later, #200).
 */
export function cardOf(
  sell: { itemId: string; variantId: string; priceId: string },
  item: LiveItem | null
): SaleCard | null {
  if (!item || item.id !== sell.itemId) return null;
  const prices =
    item.variants.find((variant) => variant.id === sell.variantId)?.prices ??
    [];
  const sellable = (one: (typeof prices)[number]) =>
    Boolean(one.id && one.currency) &&
    typeof one.amount === 'number' &&
    one.amount > 0;
  // The picked price while Buildbase still has it; after a price change
  // (Buildbase retires the old price and adds a new one) the variant's
  // price now, so the card shows the new price and reads as stale.
  const price =
    prices.find((one) => one.id === sell.priceId && sellable(one)) ??
    prices.find(sellable);
  if (!price || typeof price.amount !== 'number') return null;
  return {
    itemId: item.id,
    variantId: sell.variantId,
    priceId: price.id,
    amount: price.amount,
    currency: price.currency.toLowerCase(),
    typeKey: item.typeKey,
  };
}

/** Levuche's fee as a percent in words: 500 bps is "5", 450 is "4.5". */
export function feePercentWords(rule: BuildbaseFeeRule | null): string {
  const bps = rule?.percentBps ?? 0;
  return String(Math.round(bps) / 100);
}

/** The card's state, from the section's latest press and what it sells now. */
export function saleCardState(
  latest: SaleCard | null | undefined,
  now: SaleCard
): SaleCardState {
  if (!latest) return 'ready';
  return cardCurrent(latest, now) ? 'confirmed' : 'stale';
}

/** Whether a press still matches the card as the server works it out now. */
export function pressHolds(shown: SaleCardShown, now: SaleCardShown) {
  return (
    cardCurrent(shown.card, now.card) &&
    shown.feeRuleHash === now.feeRuleHash &&
    shown.termsVersion === now.termsVersion
  );
}

/** A press's `shown` from a request body, or null when it doesn't fit. */
export function readShown(value: unknown): SaleCardShown | null {
  if (!isRecord(value) || !isRecord(value.card)) return null;
  const card = value.card;
  const ids = [card.itemId, card.variantId, card.priceId];
  if (
    !ids.every((id) => typeof id === 'string' && ID.test(id)) ||
    typeof card.amount !== 'number' ||
    !Number.isInteger(card.amount) ||
    card.amount < 0 ||
    typeof card.currency !== 'string' ||
    !/^[a-zA-Z]{3}$/.test(card.currency) ||
    typeof card.typeKey !== 'string' ||
    !ID.test(card.typeKey) ||
    typeof value.feeRuleHash !== 'string' ||
    !HASH.test(value.feeRuleHash) ||
    typeof value.termsVersion !== 'string' ||
    value.termsVersion.length === 0 ||
    value.termsVersion.length > 64
  )
    return null;
  return {
    card: {
      itemId: card.itemId as string,
      variantId: card.variantId as string,
      priceId: card.priceId as string,
      amount: card.amount,
      currency: card.currency.toLowerCase(),
      typeKey: card.typeKey,
    },
    feeRuleHash: value.feeRuleHash,
    termsVersion: value.termsVersion,
  };
}
