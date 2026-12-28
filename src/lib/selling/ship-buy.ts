/*
 * What /buy asks for a shipped product (#349, #400): which options, how
 * many and which country, worked out from Buildbase's item, the prices the
 * creator confirmed and their shipping rates. Every pick is checked again
 * here on the press, so a changed form can only ever buy a size at a price
 * the Put on sale press kept, sent somewhere the rates reach.
 *
 * Plain data and functions with only type imports of its own kind, so the
 * sites Worker and node's test runner share them. The street address is
 * typed on the payment page and never reaches this file or the Worker.
 */
import { formatPrice } from '../billing.ts';
import { BLOCKED_BUYER_COUNTRIES } from './buyer-countries.ts';
import { type SaleCard } from './current.ts';
import type { LiveItem } from './gates.ts';
import {
  type Choice,
  priceSpan,
  readChoices,
  type Shipping,
  shippingCheck,
  type ShippingOption,
  shippingOptions,
} from './shipped.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** An option's id or value's id, as ui's form posts them. */
const OPTION = /^[A-Za-z0-9_-]{1,16}$/;

/** The axis drawn for sizes that carry only a label, with no options. */
export const LABEL_AXIS = 'choice';

/** The most of one product in an order (Buildbase's own limit). */
const MOST = 100;

/** One option, such as Size, with the values a buyer can still pick. */
export interface ShipOption {
  id: string;
  /** Empty for LABEL_AXIS: the page writes its own words. */
  name: string;
  values: { id: string; label: string }[];
}

/** What the form needs of a shipped item, beside its prices and stock. */
export interface ShipItem {
  options: ShipOption[];
  variants: {
    id: string;
    /** Its value on each option, by option id. */
    values: Record<string, string>;
    /** How many one order may take; 1 when the seller set none. */
    min: number;
    max: number;
  }[];
}

const count = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : null;

/** The options and limits of a shipped item (items.get). */
export function readShipItem(body: Record<string, unknown>): ShipItem {
  const raw = (Array.isArray(body.variants) ? body.variants : []).filter(
    isRecord
  );
  const variants = raw.map((one) => {
    const bounds = isRecord(one.quantity) ? one.quantity : {};
    const stock = isRecord(one.stock) ? one.stock : {};
    const min = count(bounds.min) ?? 1;
    return {
      id: String(one.id ?? ''),
      label: typeof one.label === 'string' ? one.label.trim() : '',
      values: Object.fromEntries(
        Object.entries(
          isRecord(one.optionValues) ? one.optionValues : {}
        ).filter(
          (pair): pair is [string, string] => typeof pair[1] === 'string'
        )
      ),
      min,
      max: Math.min(
        Math.max(count(bounds.max) ?? min, min),
        count(stock.perBuyerLimit) ?? MOST,
        MOST
      ),
    };
  });
  const options = (Array.isArray(body.options) ? body.options : [])
    .filter(isRecord)
    .flatMap((one) => {
      const id = String(one.id ?? '');
      const values = (Array.isArray(one.values) ? one.values : [])
        .filter(isRecord)
        .filter((value) => value.retired !== true)
        .map((value) => ({
          id: String(value.id ?? ''),
          label: typeof value.label === 'string' ? value.label.trim() : '',
        }))
        .filter((value) => OPTION.test(value.id) && value.label);
      return OPTION.test(id) && values.length
        ? [{ id, name: typeof one.name === 'string' ? one.name : id, values }]
        : [];
    });
  if (options.length || variants.length < 2)
    return {
      options,
      variants: variants.map(({ id, values, min, max }) => ({
        id,
        values,
        min,
        max,
      })),
    };
  // Sizes with a label each and no options: one list of the labels.
  const value = (one: { id: string }, at: number) =>
    OPTION.test(one.id) ? one.id : `n${at + 1}`;
  return {
    options: [
      {
        id: LABEL_AXIS,
        name: '',
        values: variants.map((one, at) => ({
          id: value(one, at),
          label: one.label || String(at + 1),
        })),
      },
    ],
    variants: variants.map((one, at) => ({
      id: one.id,
      values: { [LABEL_AXIS]: value(one, at) },
      min: one.min,
      max: one.max,
    })),
  };
}

/** What a buyer has picked so far: nothing on a first visit. */
export interface ShipPick {
  /** Option id to value id, as posted. */
  options: Record<string, string>;
  /** As typed; null when the form had no number box. */
  quantity: string | null;
  country: string | null;
  /** The price of one the buyer last saw on the page, when it was exact. */
  seen: number | null;
}

export const NOTHING_PICKED: ShipPick = {
  options: {},
  quantity: null,
  country: null,
  seen: null,
};

/** The query that says which exact price the drawn form showed. */
export const SEEN_PRICE = 'at';

/** The form's address with the price drawn, kept beside an affiliate's code. */
export const seenHref = (action: string, seen: string | number): string =>
  `${action}${action.includes('?') ? '&' : '?'}${SEEN_PRICE}=${seen}`;

/** The buyer's picks from the posted form, and its address's `at`. */
export function readShipPick(
  form: FormData,
  ship: ShipItem,
  seen: string | null
): ShipPick {
  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.trim().slice(0, 40) : null;
  };
  return {
    options: Object.fromEntries(
      ship.options.flatMap(({ id }) => {
        const value = text(`option.${id}`);
        return value ? [[id, value]] : [];
      })
    ),
    quantity: text('quantity'),
    country: text('country')?.toUpperCase() ?? null,
    seen: seen && /^\d{1,12}$/.test(seen) ? Number(seen) : null,
  };
}

/** Everything the form is worked out from. */
export interface ShipFacts {
  live: LiveItem;
  ship: ShipItem;
  sale: SaleCard;
  shipping: Shipping;
  /** The item's own list of buyer countries; empty for any. */
  buyerCountries: readonly string[];
  /** Where the buyer's connection is, to start the country list on. */
  here: string | null;
  /** A size Buildbase just refused as sold out, whatever the read says. */
  gone?: string | null;
  /** Whatever the read says, as though none were taken: a press sent again. */
  held?: boolean;
  /** What a discount code takes off the goods, in minor units (#263). */
  off?: number;
}

type Sized = Choice & { left: number | null; min: number; max: number };

/** Every size the press confirmed, with how many are left of it. */
function sizes(facts: ShipFacts): (Sized & {
  values: Record<string, string>;
})[] {
  return (readChoices(facts.sale.choices) ?? []).flatMap((choice) => {
    const live = facts.live.variants.find((one) => one.id === choice.variantId);
    const own = facts.ship.variants.find((one) => one.id === choice.variantId);
    if (!live || !own) return [];
    return [
      {
        ...choice,
        left: facts.held
          ? null
          : facts.gone === choice.variantId
            ? 0
            : (live.left ?? null),
        min: own.min,
        max: own.max,
        values: own.values,
      },
    ];
  });
}

const inStock = (one: Sized) => one.left === null || one.left >= one.min;

/** Whether every size is sold out. */
export const allSoldOut = (facts: ShipFacts) => !sizes(facts).some(inStock);

/** The picked size; null until each option has a pick a size exists for. */
function picked(facts: ShipFacts, pick: ShipPick) {
  const values = withOnly(facts.ship, pick.options);
  const all = sizes(facts);
  if (facts.ship.options.some(({ id }) => !values[id])) return null;
  return (
    all.find((one) =>
      facts.ship.options.every(({ id }) => one.values[id] === values[id])
    ) ?? null
  );
}

/** The picks, with an option that has a single value picked already. */
const withOnly = (ship: ShipItem, options: Record<string, string>) => ({
  ...options,
  ...Object.fromEntries(
    ship.options.flatMap(({ id, values }) =>
      values.length === 1 ? [[id, values[0].id]] : []
    )
  ),
});

/** Where this size and number can go, from this page. */
function reach(facts: ShipFacts, size: Sized | null, quantity: number) {
  const item = facts.live.ships ?? { countries: [], packagingGrams: 0 };
  const currency = facts.sale.currency;
  let countries: string[];
  let options: ShippingOption[] | null = null;
  let cheapest: number;
  if (size) {
    const found = shippingOptions(facts.shipping, item, {
      currency,
      amount: size.amount,
      quantity,
      off: facts.off,
      grams:
        facts.live.variants.find((one) => one.id === size.variantId)?.grams ??
        null,
    });
    if ('problem' in found) return null;
    countries = found.countries;
    options = found.options;
    cheapest = found.options[0].amount;
  } else {
    const found = shippingCheck(facts.shipping, facts.live, currency);
    if ('problem' in found) return null;
    countries = found.ok.countries;
    cheapest = found.ok.cheapest;
  }
  const own = new Set(facts.buyerCountries.map((one) => one.toUpperCase()));
  countries = countries.filter(
    (one) => !BLOCKED_BUYER_COUNTRIES.has(one) && (!own.size || own.has(one))
  );
  return countries.length ? { countries, options, cheapest } : null;
}

/** Whether the product can be sent anywhere at all from this page. */
export const canShip = (facts: ShipFacts) => reach(facts, null, 1) !== null;

/** The number typed, within what this size sells at once; null when not. */
function quantityOf(typed: string | null, size: Sized): number | null {
  if (typed === null || typed === '') return size.min;
  if (!/^\d{1,4}$/.test(typed)) return null;
  const number = Number(typed);
  const most = Math.min(size.max, size.left ?? size.max);
  return number >= size.min && number <= most ? number : null;
}

/** What the checkout is started with. */
export interface ShipOrder {
  variantId: string;
  priceId: string;
  amount: number;
  quantity: number;
  country: string;
}

/** What's wrong with a press, by field, as ui's BuySummary marks it. */
export interface ShipInvalid {
  options?: Record<string, boolean>;
  quantity?: boolean;
  country?: boolean;
}

/** Why the form is drawn again without a wrong field. */
export type ShipNote = 'combination' | 'sold-out' | 'new-price';

/**
 * A press, checked: the order to start, or what to draw again. A size at
 * another price than the buyer last saw is drawn again with its own price
 * first ('new-price'), so nobody meets a new amount on the payment page.
 */
export function checkShipPress(
  facts: ShipFacts,
  pick: ShipPick
): { order: ShipOrder } | { invalid: ShipInvalid; note: ShipNote | null } {
  const values = withOnly(facts.ship, pick.options);
  const invalid: ShipInvalid = {};
  let note: ShipNote | null = null;
  const missing = facts.ship.options.filter(
    ({ id, values: offered }) => !offered.some((one) => one.id === values[id])
  );
  const size = missing.length ? null : picked(facts, pick);
  if (missing.length)
    invalid.options = Object.fromEntries(missing.map(({ id }) => [id, true]));
  else if (!size) note = 'combination';
  else if (!inStock(size)) note = 'sold-out';
  const quantity = size && !note ? quantityOf(pick.quantity, size) : null;
  if (size && !note && quantity === null) invalid.quantity = true;
  const where = reach(facts, size, quantity ?? size?.min ?? 1);
  if (!pick.country || !where?.countries.includes(pick.country))
    invalid.country = true;
  if (!size || note || quantity === null || invalid.country)
    return { invalid, note };
  if (pick.seen !== size.amount && !priceKnown(facts, size.amount))
    return { invalid, note: 'new-price' };
  return {
    order: {
      variantId: size.variantId,
      priceId: size.priceId,
      amount: size.amount,
      quantity,
      country: pick.country!,
    },
  };
}

/**
 * Whether a buyer could tell what one costs before picking: every size at
 * one price, or an option whose values carry the price (pricedAxis).
 */
const priceKnown = (facts: ShipFacts, amount: number) => {
  const span = priceSpan(facts.sale.choices);
  return (
    (span !== null && span.least === span.most && span.least === amount) ||
    pricedAxis(facts) !== null
  );
};

/**
 * The option that alone decides the price, such as Size when each size
 * has its own and every colour of it costs the same: its values say it.
 */
function pricedAxis(facts: ShipFacts): Map<string, number> | null {
  const all = sizes(facts);
  const span = priceSpan(facts.sale.choices);
  if (!span || span.least === span.most) return null;
  for (const { id } of facts.ship.options) {
    const by = new Map<string, number>();
    if (
      all.every((one) => {
        const value = one.values[id];
        const amount = by.get(value) ?? one.amount;
        by.set(value, amount);
        return amount === one.amount;
      })
    )
      return new Map([...by].map(([value, at]) => [`${id}:${value}`, at]));
  }
  return null;
}

/** The words the form is written with (selling-copy.ts, `checkout.ship`). */
export interface ShipWords {
  /** The label of LABEL_AXIS. */
  option: string;
  /** "Large, $25" */
  priced: (label: string, price: string) => string;
  /** "$42 (2 × $21)" */
  several: (total: string, quantity: number, each: string) => string;
  from: (least: string) => string;
  note: Record<ShipNote, string>;
  /** "Shipping from $5." before anything is picked. */
  shippingFrom: (amount: string) => string;
  shippingFree: string;
  /** "Standard: $5, 3 to 5 business days" */
  way: (name: string, amount: string, days: string | null) => string;
  free: string;
  days: (least: number, most: number) => string;
  ways: (list: string, several: boolean) => string;
  policy: string;
}

/** The form's parts for a shipped product, as ui's BuySummary takes them. */
export interface ShipView {
  /** The exact price of what's picked, or "From" the lowest. */
  priceLine: string;
  /** One unit's exact price when it shows, for the form's address. */
  seen: number | null;
  axes: {
    name: string;
    label: string;
    values: { value: string; label: string; soldOut?: boolean }[];
    selected?: string;
  }[];
  quantity: { min: number; max: number; value: number } | null;
  /** How many are left of the picked size, when it's counted. */
  left: number | null;
  countries: { code: string; name: string }[];
  country: string | null;
  /** The seller has no way to send it to the picked country. */
  noShipping: boolean;
  /** What went wrong, then what shipping costs; empty when nothing is said. */
  line: string;
  invalid: ShipInvalid;
}

/** Draws the form for what's picked so far. */
export function shipView(
  facts: ShipFacts,
  pick: ShipPick,
  words: ShipWords,
  countryName: (code: string) => string,
  problem: {
    invalid?: ShipInvalid;
    note?: ShipNote | null;
    noShipping?: boolean;
  } = {}
): ShipView {
  const money = (amount: number) =>
    formatPrice({ amount, currency: facts.sale.currency });
  const all = sizes(facts);
  const values = withOnly(facts.ship, pick.options);
  const size = picked(facts, pick);
  const typed = size ? quantityOf(pick.quantity, size) : null;
  const quantity = typed ?? size?.min ?? 1;
  const prices = pricedAxis(facts);
  const axes = facts.ship.options.map(({ id, name, values: offered }) => ({
    name: id,
    label: id === LABEL_AXIS ? words.option : name,
    values: offered
      .filter((value) => all.some((one) => one.values[id] === value.id))
      .map((value) => {
        const at = prices?.get(`${id}:${value.id}`);
        return {
          value: value.id,
          label:
            at === undefined
              ? value.label
              : words.priced(value.label, money(at)),
          ...(all.some((one) => one.values[id] === value.id && inStock(one))
            ? {}
            : { soldOut: true }),
        };
      }),
    ...(values[id] ? { selected: values[id] } : {}),
  }));

  const span = priceSpan(facts.sale.choices);
  const one =
    size?.amount ?? (span && span.least === span.most ? span.least : null);
  const priceLine =
    one === null
      ? words.from(money(span?.least ?? facts.sale.amount))
      : quantity > 1
        ? words.several(money(one * quantity), quantity, money(one))
        : money(one);

  const counted = size ? [size] : all.filter(inStock);
  const min = Math.min(...counted.map((each) => each.min));
  const max = Math.max(
    ...counted.map((each) => Math.min(each.max, each.left ?? each.max))
  );
  const where = reach(facts, size, quantity);
  const countries = (where?.countries ?? [])
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
  // A country the buyer named and we can't send to stays unpicked, and the
  // field says so; on a first visit the list starts where they are.
  const country =
    [pick.country, pick.country ? null : facts.here].find(
      (code) => code && where?.countries.includes(code)
    ) ?? null;

  const shipping = !where
    ? ''
    : where.options && country
      ? words.ways(
          where.options
            .map((way) =>
              words.way(
                way.name,
                way.amount ? money(way.amount) : words.free,
                way.minDays !== null && way.maxDays !== null
                  ? words.days(way.minDays, way.maxDays)
                  : null
              )
            )
            .join('; '),
          where.options.length > 1
        )
      : where.cheapest
        ? words.shippingFrom(money(where.cheapest))
        : words.shippingFree;
  return {
    priceLine,
    seen: one,
    axes,
    quantity: max > min ? { min, max, value: quantity } : null,
    left: size?.left || null,
    countries,
    country,
    noShipping: problem.noShipping === true && country !== null,
    line: [problem.note ? words.note[problem.note] : '', shipping]
      .filter(Boolean)
      .join(' '),
    invalid: {
      ...problem.invalid,
      // A combination that isn't sold, or has just gone: mark what to change.
      ...(problem.note === 'combination' || problem.note === 'sold-out'
        ? {
            options: Object.fromEntries(
              facts.ship.options
                .filter((each) => each.values.length > 1)
                .map(({ id }) => [id, true])
            ),
          }
        : {}),
    },
  };
}
