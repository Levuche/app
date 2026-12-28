/**
 * How a product's price is paid (#357): a fixed price, or pay what you
 * want between a minimum and an optional maximum, with an optional
 * suggested amount. Pure, so the app, the sites Worker and the tests
 * share it.
 *
 * Buildbase's prices carry a `mode`: `fixed` with an `amount`, `pwyw` with
 * a `minimum`, `suggested` and `maximum`, or `free`. A creator page sells
 * a fixed price above 0, pay what you want with a minimum above 0, or a
 * free claim (#365), which only a Free download section takes
 * (SECTION_PRICE_MODES in products.ts). Every amount is in minor units
 * (cents); a free claim's is 0.
 *
 * Pay what you want is on the sale card, in /buy's checks and on the buy
 * page, where the buyer types their price in ui's amount box
 * (Levuche/ui#190, BuyAmount). PAY_WHAT_YOU_WANT turns it off everywhere
 * at once: priceTerms then reads such a price as one a page can't sell.
 */
import { formatPrice } from '../billing.ts';
import { callMinutes, type CallTimes } from './calls.ts';
import { modeOf, type SaleCard } from './current.ts';
import type { LiveItem, LivePrice } from './gates.ts';
import { membershipText, type MembershipTerms } from './memberships.ts';
import { serviceText, type ServiceTerms } from './services.ts';
import { choicesOf, choicesText, isShipped, priceSpan } from './shipped.ts';
import { minorDigits } from '../currency.ts';

export type PriceMode = 'fixed' | 'pwyw' | 'free';

/** What a sellable price is, as a sale card keeps it. */
export interface PriceTerms {
  priceMode: PriceMode;
  /**
   * The price, or for pay what you want the least a buyer pays; 0 for a
   * free claim.
   */
  amount: number;
  /** Pay what you want only; null for a fixed price. */
  minimum: number | null;
  suggested: number | null;
  /** Null when there is no most. */
  maximum: number | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const whole = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0
    ? value
    : null;

/** One of Buildbase's prices (items.get), as the checks keep it. */
export function readLivePrice(raw: unknown): LivePrice {
  const price = isRecord(raw) ? raw : {};
  const mode = price.mode;
  return {
    id: String(price.id ?? ''),
    currency: String(price.currency ?? ''),
    amount: mode === 'fixed' ? whole(price.amount) : null,
    ...(mode === 'pwyw'
      ? {
          mode: 'pwyw' as const,
          minimum: whole(price.minimum),
          suggested: whole(price.suggested),
          maximum: whole(price.maximum),
        }
      : mode === 'free'
        ? { mode: 'free' as const }
        : {}),
  };
}

/** Whether pages sell pay what you want: on since ui's amount box (#190). */
export const PAY_WHAT_YOU_WANT = true;

/**
 * Whether pages give free items away (#365, a Free download section's
 * claim page). Off, priceTerms reads a free price as one a page can't
 * sell, everywhere at once.
 */
export const FREE_CLAIMS = true;

/** A free claim's terms: nothing to pay, nothing to choose. */
const FREE_TERMS: PriceTerms = {
  priceMode: 'free',
  amount: 0,
  minimum: null,
  suggested: null,
  maximum: null,
};

/**
 * The terms a creator page can sell a price at, or null: a fixed price of
 * 0 or less, or a pay what you want price with no minimum above 0, a
 * maximum under its minimum or a suggested amount outside them. A free
 * price is a free claim (amount 0) when `free` (FREE_CLAIMS); which
 * section may take it is products.ts's SECTION_PRICE_MODES. Pay what you
 * want only when `payWhatYouWant` (PAY_WHAT_YOU_WANT).
 */
export function priceTerms(
  price: LivePrice,
  payWhatYouWant: boolean = PAY_WHAT_YOU_WANT,
  free: boolean = FREE_CLAIMS
): PriceTerms | null {
  if (!price.id || !price.currency) return null;
  if (price.mode === 'free') return free ? { ...FREE_TERMS } : null;
  if (price.mode === 'pwyw') {
    if (!payWhatYouWant) return null;
    const minimum = price.minimum ?? null;
    const maximum = price.maximum ?? null;
    const suggested = price.suggested ?? null;
    if (minimum === null || minimum <= 0) return null;
    if (maximum !== null && maximum < minimum) return null;
    if (
      suggested !== null &&
      (suggested < minimum || (maximum !== null && suggested > maximum))
    )
      return null;
    return { priceMode: 'pwyw', amount: minimum, minimum, suggested, maximum };
  }
  if (typeof price.amount !== 'number' || price.amount <= 0) return null;
  return {
    priceMode: 'fixed',
    amount: price.amount,
    minimum: null,
    suggested: null,
    maximum: null,
  };
}

/**
 * What a sale card takes from its item: a call's times (#369) and custom
 * work's (#348) or a membership's (#346) terms with it.
 */
export interface CardItem {
  id: string;
  typeKey: string;
  call?: CallTimes | null;
  service?: ServiceTerms | null;
  membership?: MembershipTerms | null;
  variants?: readonly { id: string; bookingSlots?: number }[];
}

/** How long one booking of a call's variant lasts, or null for no call. */
export const itemMinutes = (
  item: Pick<CardItem, 'call' | 'variants'>,
  variantId: string
): number | null =>
  item.call
    ? callMinutes(
        item.call,
        item.variants?.find((one) => one.id === variantId)?.bookingSlots
      )
    : null;

/** The card a section selling `price` of the item's variant would show. */
export function cardFor(
  item: CardItem & Partial<Pick<LiveItem, 'variants'>>,
  variantId: string,
  price: LivePrice,
  terms: PriceTerms
): SaleCard {
  // A call's length (#369), part of what a press confirms.
  const minutes = itemMinutes(item, variantId);
  return {
    itemId: item.id,
    variantId,
    priceId: price.id,
    currency: price.currency.toLowerCase(),
    typeKey: item.typeKey,
    ...terms,
    // Every size's price, for a shipped product (#349).
    ...(isShipped(item.typeKey)
      ? {
          choices: choicesText(
            choicesOf({ variants: item.variants ?? [] }, price.currency)
          ),
        }
      : {}),
    ...(minutes === null ? {} : { minutes }),
    // Custom work (#348): everything else its card confirms.
    ...(item.service ? { service: serviceText(item.service) } : {}),
    // A membership (#346): every tier and period its card confirms.
    ...(item.membership ? { membership: membershipText(item.membership) } : {}),
  };
}

/**
 * How a card or price is paid (current.ts): a card from before pay what
 * you want is fixed, and a fixed price of 0 is a free claim, as its Put on
 * sale press is kept (storedMode).
 */
export { modeOf };

/** A card's or a price's terms, with a card from before pay what you want. */
export const termsOf = (card: Partial<PriceTerms> & { amount: number }) => ({
  priceMode: modeOf(card),
  amount: card.amount,
  minimum: card.minimum ?? null,
  suggested: card.suggested ?? null,
  maximum: card.maximum ?? null,
});

/** How prices read, from selling-copy.ts. */
export interface PriceInWords {
  payWhatYouWant: (least: string) => string;
  free: string;
  /** A product whose sizes have different prices (#349). */
  from: (least: string) => string;
  /** A membership's monthly price (#346). */
  aMonth: (price: string) => string;
}

/**
 * A price in words: "$12.00", "Pay what you want, from $5.00", "From
 * $12.00" for a shipped product whose sizes differ in price (#349), or
 * "Free" for a free claim (#365). Prices a page can't sell read as their
 * amount.
 */
export function priceWords(
  price:
    | (Partial<PriceTerms> & {
        amount: number;
        currency: string;
        choices?: string | null;
      })
    | null,
  words: PriceInWords
): string {
  if (!price) return '';
  const terms = termsOf(price);
  const money = (amount: number) =>
    formatPrice({ amount, currency: price.currency });
  const span = priceSpan(price.choices);
  if (span)
    return span.least === span.most
      ? money(span.least)
      : words.from(money(span.least));
  return terms.priceMode === 'free'
    ? words.free
    : terms.priceMode === 'pwyw'
      ? words.payWhatYouWant(money(terms.minimum ?? terms.amount))
      : money(terms.amount);
}

/** A live price in words, for the publish checks' lines. */
export function livePriceWords(price: LivePrice, words: PriceInWords): string {
  // Words for any price Buildbase has, sold yet or not.
  const terms = priceTerms(price, true, true);
  return priceWords(
    terms
      ? { ...terms, currency: price.currency }
      : { amount: price.amount ?? 0, currency: price.currency },
    words
  );
}

/**
 * What a buyer typed as their price, in minor units, or null when it isn't
 * an amount: digits with at most the currency's decimals, a "." or ","
 * before them, and a currency sign or spaces around it.
 */
export function typedAmount(text: unknown, currency: string): number | null {
  if (typeof text !== 'string') return null;
  const bare = text.replace(/[\s$€£¥₹]/g, '');
  const digits = minorDigits(currency);
  const match = /^(\d{1,8})(?:[.,](\d+))?$/.exec(bare);
  if (!match) return null;
  const fraction = match[2] ?? '';
  if (fraction.length > digits) return null;
  return (
    Number(match[1]) * 10 ** digits + Number(fraction.padEnd(digits, '0') || 0)
  );
}

/**
 * Whether a buyer's amount fits a pay what you want card: at least its
 * minimum and, when it has one, at most its maximum. A fixed price takes
 * only its own amount.
 */
export function amountFits(
  card: Partial<PriceTerms> & { amount: number },
  amount: number
): 'fits' | 'too-low' | 'too-high' {
  const terms = termsOf(card);
  if (terms.priceMode === 'free') return amount === 0 ? 'fits' : 'too-high';
  if (terms.priceMode !== 'pwyw')
    return amount === terms.amount
      ? 'fits'
      : amount < terms.amount
        ? 'too-low'
        : 'too-high';
  if (amount < (terms.minimum ?? terms.amount)) return 'too-low';
  if (terms.maximum !== null && amount > terms.maximum) return 'too-high';
  return 'fits';
}

/** An amount in minor units as a buyer types it: "12.50", "1200" for jpy. */
export function amountTyped(amount: number, currency: string): string {
  const digits = minorDigits(currency);
  return digits ? (amount / 10 ** digits).toFixed(digits) : String(amount);
}

/**
 * The buy page's amount box for a pay what you want price (ui's BuyAmount),
 * or undefined for a fixed price: the least and most in words, the
 * suggested amount as a buyer types it, and what this buyer typed.
 */
export function buyAmount(
  price: (Partial<PriceTerms> & { amount: number; currency: string }) | null,
  typed?: string
):
  | {
      currencyLabel: string;
      decimals: number;
      minimumText: string;
      maximumText?: string;
      /** The box's least and most, as typed (ui's BuyAmount.min/max, #1038). */
      min: string;
      max?: string;
      suggested?: string;
      value?: string;
    }
  | undefined {
  if (!price) return undefined;
  const terms = termsOf(price);
  if (terms.priceMode !== 'pwyw') return undefined;
  const currency = price.currency;
  const money = (amount: number) => formatPrice({ amount, currency });
  return {
    currencyLabel: currency.toUpperCase(),
    decimals: minorDigits(currency),
    minimumText: money(terms.minimum ?? terms.amount),
    ...(terms.maximum !== null ? { maximumText: money(terms.maximum) } : {}),
    min: amountTyped(terms.minimum ?? terms.amount, currency),
    ...(terms.maximum !== null
      ? { max: amountTyped(terms.maximum, currency) }
      : {}),
    suggested: amountTyped(
      terms.suggested ?? terms.minimum ?? terms.amount,
      currency
    ),
    ...(typeof typed === 'string' ? { value: typed } : {}),
  };
}
