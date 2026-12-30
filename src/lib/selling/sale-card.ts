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
import type { CallTimes } from './calls.ts';
import {
  cardCurrent,
  onlyLengthChanged,
  onlyMembershipChanged,
  onlyServiceChanged,
  type SaleCard,
} from './current.ts';
import type { BuildbaseFeeRule, FeeSplit, MinorAmount } from './fees.ts';
import type { LiveItem } from './gates.ts';
import { cardFor, priceTerms, type PriceMode } from './price-terms.ts';
import {
  MEMBERSHIP_TYPE,
  type MembershipPlan,
  type MembershipTerms,
  readMembershipText,
} from './memberships.ts';
import { readServiceText, type ServiceTerms } from './services.ts';
import { isShipped, readChoices } from './shipped.ts';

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
  /**
   * The fee lines, in minor units of the sale's currency: at the price,
   * or for pay what you want at its minimum.
   */
  split: FeeSplit;
  /** Pay what you want with a suggested amount: the lines at it (#357). */
  suggestedSplit?: FeeSplit;
  /**
   * A shipped product whose sizes differ in price (#349): the fee lines at
   * each different price, lowest first. Left out when there's one price.
   */
  splits?: FeeSplit[];
  /** A shipped product: what the card says about sending it (#349). */
  ships?: {
    /** The cheapest shipping for one, in the sale's currency. */
    cheapest: number;
    /** Where it can go, as country codes. */
    countries: string[];
    /** How many are in stock over every size; null when not counted. */
    stock: number | null;
  };
  /** Levuche's fee as a percent, in words: "5", "4.5". */
  feePercent: string;
  /**
   * The most that fee takes from the page in a year (fee-year.ts), when
   * there's a limit: a line under the split, no part of what's confirmed.
   */
  feeLimit?: MinorAmount;
  /** A call's zone, seats and rules (#369), for the card's own lines. */
  call?: CallTimes;
  /** Stale only because the call's length changed, not its price. */
  lengthChanged?: true;
  /** Custom work (#348): what the card lists, and each package's lines. */
  service?: { terms: ServiceTerms; splits: FeeSplit[] };
  /**
   * A membership (#346): what the card lists, and the fee lines of one
   * payment for each tier and period.
   */
  membership?: {
    terms: MembershipTerms;
    plans: { plan: MembershipPlan; split: FeeSplit }[];
  };
  /**
   * Stale only because a service's or a membership's details changed, not
   * its price.
   */
  detailsChanged?: true;
  shown: SaleCardShown;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const HASH = /^[0-9a-f]{64}$/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The card a section's `sell` makes with the item as Buildbase has it now,
 * or null when the item no longer has that variant and price, or the
 * price is not one the section sells (priceTerms, and `modes`: a paid
 * section takes a fixed amount above 0 or pay what you want, a Free
 * download only a free price, #365; products.ts SECTION_PRICE_MODES).
 */
export function cardOf(
  sell: { itemId: string; variantId: string; priceId: string },
  item: LiveItem | null,
  modes: readonly PriceMode[] = ['fixed', 'pwyw']
): SaleCard | null {
  if (!item || item.id !== sell.itemId) return null;
  const prices =
    item.variants.find((variant) => variant.id === sell.variantId)?.prices ??
    [];
  const sellable = (one: (typeof prices)[number]) => {
    const terms = priceTerms(one);
    return terms !== null && modes.includes(terms.priceMode);
  };
  // The picked price while Buildbase still has it; after a price change
  // (Buildbase retires the old price and adds a new one) the variant's
  // price now, so the card shows the new price and reads as stale.
  const price =
    prices.find((one) => one.id === sell.priceId && sellable(one)) ??
    prices.find(sellable);
  const terms = price && priceTerms(price);
  if (!price || !terms) return null;
  return cardFor(item, sell.variantId, price, terms);
}

/** Levuche's fee as a percent in words: 500 bps is "5", 450 is "4.5". */
export function feePercentWords(rule: BuildbaseFeeRule | null): string {
  const bps = rule?.percentBps ?? 0;
  return String(Math.round(bps) / 100);
}

/**
 * The `sell` a section must name for its card to sell, when it doesn't
 * yet (#1444): the same product and option at the card's price. Buildbase
 * retires a price that has sold when it changes and adds a new one;
 * `cardOf` follows the variant's price now, but the publish checks
 * (gates.ts) and the buy page (buy.ts) go by the price the section names.
 * Null when the section already names the card's price, or names another
 * product or option.
 */
export function sellFollowing(
  sell: { itemId: string; variantId: string; priceId: string },
  card: Pick<SaleCard, 'itemId' | 'variantId' | 'priceId'>
): { itemId: string; variantId: string; priceId: string } | null {
  return sell.itemId === card.itemId &&
    sell.variantId === card.variantId &&
    sell.priceId !== card.priceId
    ? { itemId: sell.itemId, variantId: sell.variantId, priceId: card.priceId }
    : null;
}

/**
 * The card's state, from the section's latest press and what it sells now.
 * With the section's `sell`, a press at a price the section doesn't name
 * yet is stale too (#1444): the press that confirms it moves the section.
 */
export function saleCardState(
  latest: SaleCard | null | undefined,
  now: SaleCard,
  sell?: { itemId: string; variantId: string; priceId: string }
): SaleCardState {
  if (!latest) return 'ready';
  return cardCurrent(latest, now) && !(sell && sellFollowing(sell, now))
    ? 'confirmed'
    : 'stale';
}

/** Whether a stale card differs from its press only by a call's length. */
export const staleByLength = (
  latest: SaleCard | null | undefined,
  now: SaleCard
) => onlyLengthChanged(latest, now);

/**
 * Whether a stale card differs from its press only by a service's or a
 * membership's details.
 */
export const staleByDetails = (
  latest: SaleCard | null | undefined,
  now: SaleCard
) => onlyServiceChanged(latest, now) || onlyMembershipChanged(latest, now);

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
  const amountOrNull = (one: unknown) =>
    one === null ||
    one === undefined ||
    (typeof one === 'number' && Number.isInteger(one) && one >= 0);
  const pwyw = card.priceMode === 'pwyw';
  const free = card.priceMode === 'free';
  if (
    (card.priceMode !== undefined &&
      card.priceMode !== 'fixed' &&
      !pwyw &&
      !free) ||
    (free && card.amount !== 0) ||
    ![card.minimum, card.suggested, card.maximum, card.minutes].every(
      amountOrNull
    ) ||
    (pwyw && typeof card.minimum !== 'number') ||
    // A shipped product's press always names every price it showed (#349),
    // and nothing else's does.
    isShipped(card.typeKey) !== (typeof card.choices === 'string') ||
    (typeof card.choices === 'string' && !readChoices(card.choices)) ||
    // Custom work (#348): exactly the text serviceText writes, or none.
    (card.service !== undefined &&
      card.service !== null &&
      !readServiceText(card.service)) ||
    // A membership (#346): the same, and never sold without its text.
    (card.typeKey === MEMBERSHIP_TYPE
      ? !readMembershipText(card.membership)
      : Boolean(card.membership))
  )
    return null;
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
      priceMode: pwyw ? 'pwyw' : free ? 'free' : 'fixed',
      minimum: pwyw ? (card.minimum as number) : null,
      suggested: pwyw ? ((card.suggested as number | null) ?? null) : null,
      maximum: pwyw ? ((card.maximum as number | null) ?? null) : null,
      ...(typeof card.choices === 'string' ? { choices: card.choices } : {}),
      ...(typeof card.minutes === 'number' && card.minutes > 0
        ? { minutes: card.minutes }
        : {}),
      ...(typeof card.service === 'string' ? { service: card.service } : {}),
      ...(typeof card.membership === 'string'
        ? { membership: card.membership }
        : {}),
    },
    feeRuleHash: value.feeRuleHash,
    termsVersion: value.termsVersion,
  };
}
