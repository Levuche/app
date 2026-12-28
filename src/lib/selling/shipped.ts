/*
 * Shipped products (#349): shirts, prints, books, anything the creator
 * posts themselves. A `physical` item in Buildbase, with up to three
 * options (size, colour), each combination a variant with its own price
 * and stock, and the creator's own shipping rates.
 *
 * Two things live here. The choices: every price the product sells at, as
 * one text that a Put on sale press keeps (#349 decision P6), so any change
 * to any size's price asks the creator to confirm again. And the shipping
 * options: which rates an order gets and where it can go, worked out as
 * Buildbase's checkout works them out (`shippingForSeller` in its SDK;
 * shipped.test.ts holds the two together), so Publish and the buy page
 * never promise shipping the checkout then refuses.
 *
 * Plain data and functions with no ui code, so the app, the sites
 * Worker and node's test runner share them. No address is ever read here.
 */
import { BLOCKED_BUYER_COUNTRIES } from './buyer-countries.ts';
import type { LiveItem, LivePrice } from './gates.ts';

/** Buildbase's item type for something shipped (made by the owner, #402). */
export const SHIPPED_TYPE = 'physical';

/** Whether items of this type are shipped to the buyer. */
export const isShipped = (typeKey: unknown): boolean =>
  typeKey === SHIPPED_TYPE;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** One way to buy a shipped product: a variant at its price. */
export interface Choice {
  variantId: string;
  priceId: string;
  /** Minor units, such as cents. */
  amount: number;
}

/** A variant's one price a page can sell a shipped product at. */
const fixedIn = (prices: readonly LivePrice[], currency: string) =>
  prices.find(
    (one) =>
      !one.mode &&
      typeof one.amount === 'number' &&
      one.amount > 0 &&
      one.currency.toLowerCase() === currency.toLowerCase()
  );

/**
 * Every choice an item sells in `currency`: each variant with a fixed
 * price above 0 there, in the item's own order. A variant with none isn't
 * for sale on a page.
 */
export const choicesOf = (
  item: Pick<LiveItem, 'variants'>,
  currency: string
): Choice[] =>
  item.variants.flatMap((variant) => {
    const price = fixedIn(variant.prices, currency);
    return variant.id && price
      ? [{ variantId: variant.id, priceId: price.id, amount: price.amount! }]
      : [];
  });

/** The choices as a press keeps them: sorted, so their order never matters. */
export const choicesText = (choices: readonly Choice[]): string =>
  choices
    .map((one) => `${one.variantId}:${one.priceId}:${one.amount}`)
    .sort()
    .join(',');

const CHOICE = /^([A-Za-z0-9_-]{1,64}):([A-Za-z0-9_-]{1,64}):(\d{1,12})$/;

/** The most characters a press's choices take (migration 0066). */
export const CHOICES_MAX = 12000;

/** The choices a press kept, or null when the text isn't one. */
export function readChoices(text: unknown): Choice[] | null {
  if (typeof text !== 'string' || !text || text.length > CHOICES_MAX)
    return null;
  const found: Choice[] = [];
  for (const part of text.split(',')) {
    const match = CHOICE.exec(part);
    if (!match || Number(match[3]) <= 0) return null;
    found.push({
      variantId: match[1],
      priceId: match[2],
      amount: Number(match[3]),
    });
  }
  return found;
}

/** The lowest and highest price of a press's choices; null when none. */
export function priceSpan(
  choices: unknown
): { least: number; most: number } | null {
  const read = readChoices(choices);
  if (!read) return null;
  const amounts = read.map((one) => one.amount);
  return { least: Math.min(...amounts), most: Math.max(...amounts) };
}

/** Each different price of a press's choices once, lowest first. */
export const distinctPrices = (choices: unknown): number[] =>
  [...new Set((readChoices(choices) ?? []).map((one) => one.amount))].sort(
    (a, b) => a - b
  );

// ── Shipping ────────────────────────────────────────────────────────────

/** One of the creator's shipping rates, trimmed to what's worked out here. */
export interface ShippingRate {
  id: string;
  name: string;
  amount: number;
  currency: string;
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[];
  minDays: number | null;
  maxDays: number | null;
  /** Free at or over this many minor units; null when never. */
  freeOver: number | null;
  pickup: boolean;
  basis: 'flat' | 'weight' | 'subtotal' | 'items' | 'carrier';
  brackets: { upTo: number | null; amount: number }[];
  perItem: number;
  /** A carrier's rate with no quote: this amount, or nothing. */
  fallback: number | null;
}

/** What a page's shipped products can be sent with. */
export interface Shipping {
  /** The countries the `physical` item type allows (Buildbase's rules). */
  countries: string[];
  /** Grams of packaging the type adds to each unit. */
  packagingGrams: number;
  rates: ShippingRate[];
}

const COUNTRY = /^[A-Z]{2}$/;
const countriesOf = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter(
        (one): one is string => typeof one === 'string' && COUNTRY.test(one)
      )
    : [];

const BASES = new Set(['flat', 'weight', 'subtotal', 'items', 'carrier']);

/** Buildbase's rates (`{ docs }`), or null when the answer isn't that. */
export function readRates(body: unknown): ShippingRate[] | null {
  if (!isRecord(body) || !Array.isArray(body.docs)) return null;
  return body.docs.filter(isRecord).map((one) => ({
    id: String(one.id ?? ''),
    name: typeof one.name === 'string' ? one.name.trim() : '',
    amount: whole(one.amount) ? one.amount : 0,
    currency: String(one.currency ?? '').toLowerCase(),
    countries: countriesOf(one.countries),
    minDays: whole(one.minDays) ? one.minDays : null,
    maxDays: whole(one.maxDays) ? one.maxDays : null,
    freeOver: whole(one.freeOver) ? one.freeOver : null,
    pickup: one.pickup === true,
    basis: (typeof one.basis === 'string' && BASES.has(one.basis)
      ? one.basis
      : 'flat') as ShippingRate['basis'],
    brackets: (Array.isArray(one.brackets) ? one.brackets : [])
      .filter(isRecord)
      .flatMap((bracket) =>
        whole(bracket.amount)
          ? [
              {
                upTo: whole(bracket.upTo) ? bracket.upTo : null,
                amount: bracket.amount,
              },
            ]
          : []
      ),
    perItem: whole(one.perItem) ? one.perItem : 0,
    fallback:
      isRecord(one.carrier) && whole(one.carrier.fallbackAmount)
        ? one.carrier.fallbackAmount
        : null,
  }));
}

/**
 * The shipping rules of the `physical` item type (Buildbase's public item
 * types, `{ definition }` of one). Null when it has none: nothing ships.
 * Null too when it lists a country Levuche's pages don't sell to (such as
 * the EU's, BLOCKED_BUYER_COUNTRIES): the buyer types the address on the
 * payment page, which would take one there, so nothing is sold until the
 * type leaves them out.
 */
export function readTypeShipping(
  body: unknown
): Pick<Shipping, 'countries' | 'packagingGrams'> | null {
  const definition = isRecord(body) ? body.definition : null;
  const rules = isRecord(definition) ? definition.shipping : null;
  if (!isRecord(rules)) return null;
  const countries = countriesOf(rules.countries);
  return countries.length &&
    !countries.some((one) => BLOCKED_BUYER_COUNTRIES.has(one))
    ? {
        countries,
        packagingGrams: whole(rules.packagingGrams) ? rules.packagingGrams : 0,
      }
    : null;
}

/** A shipped item's own facts, beside its prices (items.get). */
export interface ShippedFacts {
  /** Its own countries, inside its type's; empty when it follows the type. */
  countries: string[];
  packagingGrams: number;
}

/** The item's own shipping rules; empty when it follows its type. */
export function readItemShipping(item: Record<string, unknown>): ShippedFacts {
  const rules = isRecord(item.shipping) ? item.shipping : {};
  return {
    countries: countriesOf(rules.countries),
    packagingGrams: whole(rules.packagingGrams) ? rules.packagingGrams : 0,
  };
}

/** A shipped variant's own facts: its weight and how many are left. */
export function shippedVariant(variant: Record<string, unknown>): {
  grams?: number;
  left?: number;
} {
  const stock = isRecord(variant.stock) ? variant.stock : {};
  return {
    ...(whole(variant.weightGrams) && variant.weightGrams > 0
      ? { grams: variant.weightGrams }
      : {}),
    ...(stock.mode !== 'none' && whole(stock.available)
      ? { left: stock.available }
      : {}),
  };
}

/** How many are left over every size, or null when any isn't counted. */
export const stockTotal = (item: Pick<LiveItem, 'variants'>): number | null =>
  item.variants.every((one) => one.left !== undefined)
    ? item.variants.reduce((sum, one) => sum + (one.left ?? 0), 0)
    : null;

/** One shipping option an order gets. */
export interface ShippingOption {
  rateId: string;
  name: string;
  amount: number;
  minDays: number | null;
  maxDays: number | null;
}

export type ShippingOptions =
  | { options: ShippingOption[]; countries: string[] }
  /**
   * Why nothing can ship: no rate reaches any of its countries, or a rate
   * goes by weight and this choice has none.
   */
  | { problem: 'no-rate' | 'no-weight' };

/** A rate's amount for an order, or null when it can't be worked out. */
function rateAmount(
  rate: ShippingRate,
  order: { subtotal: number; units: number; grams: number | null }
): number | null {
  if (rate.basis === 'carrier') return rate.fallback;
  let base = rate.amount;
  if (rate.basis !== 'flat') {
    const measure =
      rate.basis === 'weight'
        ? order.grams
        : rate.basis === 'subtotal'
          ? order.subtotal
          : order.units;
    if (measure === null || !rate.brackets.length) return null;
    base = (
      rate.brackets.find((one) => one.upTo === null || measure <= one.upTo) ??
      rate.brackets[rate.brackets.length - 1]
    ).amount;
  }
  return rate.freeOver !== null && order.subtotal >= rate.freeOver
    ? 0
    : base + rate.perItem * order.units;
}

/**
 * The shipping options an order of one product gets, cheapest first, and
 * the countries it can go to: the ones the product ships to that every
 * offered rate covers, because the buyer picks the rate on the payment
 * page and any of them must fit the address. As Buildbase's
 * `shippingForSeller` works it out, but for one case: a creator with no
 * rate in the currency gets `no-rate`, where Buildbase would ship for
 * nothing.
 */
export function shippingOptions(
  shipping: Shipping,
  item: ShippedFacts,
  order: {
    currency: string;
    /** One unit's price. */
    amount: number;
    quantity: number;
    /** One unit's weight, or null. */
    grams: number | null;
    /** What a discount code takes off the goods (#263). */
    off?: number;
  }
): ShippingOptions {
  const reach = item.countries.length ? item.countries : shipping.countries;
  const packaging = item.countries.length
    ? item.packagingGrams
    : shipping.packagingGrams;
  const measures = {
    subtotal: order.amount * order.quantity - (order.off ?? 0),
    units: order.quantity,
    grams:
      order.grams === null ? null : (order.grams + packaging) * order.quantity,
  };
  const fit = shipping.rates.filter(
    (rate) =>
      !rate.pickup &&
      rate.currency === order.currency.toLowerCase() &&
      rate.countries.some((one) => reach.includes(one))
  );
  if (measures.grams === null && fit.some((rate) => rate.basis === 'weight'))
    return { problem: 'no-weight' };
  const offered = fit.flatMap((rate) => {
    const amount = rateAmount(rate, measures);
    return amount === null ? [] : [{ rate, amount }];
  });
  const countries = [...new Set(reach)].filter((country) =>
    offered.every(({ rate }) => rate.countries.includes(country))
  );
  if (!offered.length || !countries.length) return { problem: 'no-rate' };
  return {
    options: offered
      .map(({ rate, amount }) => ({
        rateId: rate.id,
        name: rate.name,
        amount,
        minDays: rate.minDays,
        maxDays: rate.maxDays,
      }))
      .sort((a, b) => a.amount - b.amount)
      .slice(0, 5),
    countries,
  };
}

/**
 * Where a product that ships wherever its type does can go, for each
 * currency the creator has a rate in: the countries every rate there
 * covers. Empty countries when the rates share none.
 */
export function rateReach(
  shipping: Shipping
): { currency: string; countries: string[] }[] {
  const rates = shipping.rates.filter((one) => !one.pickup);
  return [...new Set(rates.map((one) => one.currency))].map((currency) => {
    const own = rates.filter(
      (one) =>
        one.currency === currency &&
        one.countries.some((each) => shipping.countries.includes(each))
    );
    return {
      currency,
      countries: own.length
        ? shipping.countries.filter((each) =>
            own.every((one) => one.countries.includes(each))
          )
        : [],
    };
  });
}

/** What the publish checks need to know a shipped product can be sent. */
export type ShippingCheck =
  | { ok: { cheapest: number; countries: string[] } }
  | { problem: 'no-rate' | 'no-weight' };

/**
 * Whether one of each choice can be sent, and the cheapest way: a problem
 * with any size is a problem with the product, since a buyer could pick it.
 * The countries are the ones every size can go to.
 */
export function shippingCheck(
  shipping: Shipping,
  item: Pick<LiveItem, 'variants' | 'ships'>,
  currency: string
): ShippingCheck {
  const choices = choicesOf(item, currency);
  let cheapest: number | null = null;
  let countries: string[] | null = null;
  for (const one of choices) {
    const variant = item.variants.find((each) => each.id === one.variantId);
    const found = shippingOptions(
      shipping,
      item.ships ?? { countries: [], packagingGrams: 0 },
      {
        currency,
        amount: one.amount,
        quantity: 1,
        grams: variant?.grams ?? null,
      }
    );
    if ('problem' in found) return found;
    cheapest = Math.min(cheapest ?? Infinity, found.options[0].amount);
    countries = countries
      ? countries.filter((each) => found.countries.includes(each))
      : found.countries;
  }
  return cheapest === null || !countries?.length
    ? { problem: 'no-rate' }
    : { ok: { cheapest, countries } };
}
