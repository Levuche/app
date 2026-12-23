/**
 * Custom work a creator sells (#348): a Service section sells one item of
 * Buildbase's `service` type, with up to 3 packages at fixed prices, an
 * optional deposit, a delivery time in days and up to 5 questions for the
 * buyer. Pure, so the app, the sites Worker and node's test runner share
 * it; the reads are in src/lib/selling.ts and sites/src/buy.ts.
 *
 * Put on sale confirms all of it at once (`SaleCard.service`, kept as one
 * text by `serviceText`), so a changed package, deposit, delivery time or
 * question asks for a new press, as a new price does.
 */

/** Buildbase's item type for custom work. */
export const SERVICE_TYPE = 'service';
/** ui's section that sells one. */
export const SERVICE_CARD = 'service-card';

/** The most packages, as the item type's `maxVariants` (#348). */
export const SERVICE_TIERS_MAX = 3;
/** The most questions a buyer answers (#348). */
export const SERVICE_QUESTIONS_MAX = 5;
/** The delivery time's least and most, in days (#348). */
export const DELIVERY_DAYS = { least: 1, most: 60 } as const;
/**
 * The deposit's share, in percent: OPEN on #348, so these are defaults
 * (off until the creator turns it on, then half).
 */
export const DEPOSIT_PERCENT = { least: 10, most: 90, start: 50 } as const;
/** An answer's most characters, by question kind, as ui's form takes. */
export const ANSWER_MAX = {
  text: 200,
  longText: 2000,
  choice: 200,
  link: 2000,
} as const;

export type ServiceQuestionKind = keyof typeof ANSWER_MAX;

/** One question for the buyer, in the shape ui's BuySummary draws. */
export interface ServiceQuestion {
  /** What the form posts it under (`q.<key>`): lower case, never the words. */
  key: string;
  label: string;
  help?: string;
  kind: ServiceQuestionKind;
  /** A choice's answers, 2 to 12. */
  options?: string[];
  required: boolean;
  /** The most characters, when the creator set fewer than the kind's. */
  maxLength?: number;
}

/** One package: a variant of the item at its price. */
export interface ServiceTier {
  variantId: string;
  priceId: string;
  /** The variant's label; empty for a service with one unnamed package. */
  name: string;
  /** The whole price, in minor units. */
  amount: number;
  /** The share paid now, in basis points; null for the whole price. */
  depositBps: number | null;
}

/** What a service sells, as its sale card confirms it. */
export interface ServiceTerms {
  /** Delivered within this many days of the order. */
  days: number;
  tiers: ServiceTier[];
  questions: ServiceQuestion[];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** ui's BuyQuestion key. */
const KEY = /^[a-z][a-z0-9_]{0,31}$/;

const words = (value: unknown, most: number) =>
  typeof value === 'string' ? value.trim().slice(0, most) : '';

const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(isRecord);

const wholeIn = (value: unknown, least: number, most: number) =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= least &&
  value <= most
    ? value
    : null;

/**
 * An item's own question as the buy page asks it, or null when it can't: a
 * kind the page has no field for, no words, or a choice with fewer than 2
 * answers.
 */
function readQuestion(raw: Record<string, unknown>): ServiceQuestion | null {
  // Buildbase's names may hold a hyphen; the form's may not.
  const key = String(raw.slug ?? '').replaceAll('-', '_');
  const label = words(raw.title, 200);
  if (!KEY.test(key) || !label) return null;
  // Asked for some packages only: the buy page asks before one is picked.
  if (Array.isArray(raw.variantIds) && raw.variantIds.length) return null;
  const help = words(raw.helpText, 300);
  const most = wholeIn(raw.max, 1, ANSWER_MAX.longText);
  const kind: ServiceQuestionKind | null =
    raw.type === 'select'
      ? 'choice'
      : raw.type === 'link'
        ? 'link'
        : raw.type === 'text'
          ? most !== null && most <= ANSWER_MAX.text
            ? 'text'
            : 'longText'
          : null;
  if (!kind) return null;
  const options =
    kind === 'choice'
      ? [
          ...new Set(
            list(raw.options)
              .map((one) => words(one.label ?? one.value, ANSWER_MAX.choice))
              .filter(Boolean)
          ),
        ]
      : undefined;
  if (options && (options.length < 2 || options.length > 12)) return null;
  return {
    key,
    label,
    ...(help ? { help } : {}),
    kind,
    ...(options ? { options } : {}),
    required: raw.required === true,
    ...((kind === 'text' || kind === 'longText') &&
    most !== null &&
    most < ANSWER_MAX[kind]
      ? { maxLength: most }
      : {}),
  };
}

/** The deposit a price takes, in basis points; false when it can't sell. */
function readDeposit(price: Record<string, unknown>): number | null | false {
  if (price.milestones || price.installments || price.recurring) return false;
  if (price.deposit === undefined || price.deposit === null) return null;
  const share = isRecord(price.deposit) ? price.deposit.percentBps : null;
  return (
    wholeIn(share, DEPOSIT_PERCENT.least * 100, DEPOSIT_PERCENT.most * 100) ??
    false
  );
}

/** A delivery time from an item's or a variant's own fields. */
const daysOf = (data: unknown) =>
  isRecord(data) ? data.delivery_days : undefined;

/**
 * What a service item sells, from Buildbase's item (items.get), or null
 * when it isn't one a page can sell: 1 to 3 packages, each at a fixed
 * price above 0 in one currency, a delivery time of 1 to 60 days, and up
 * to 5 questions the buy page can ask. The delivery time is the item's own
 * `delivery_days`, or its packages' longest when only they have one, so
 * the page never promises sooner than the creator said.
 */
export function readService(body: unknown): ServiceTerms | null {
  if (!isRecord(body) || body.typeKey !== SERVICE_TYPE) return null;
  const variants = list(body.variants);
  if (!variants.length || variants.length > SERVICE_TIERS_MAX) return null;
  const tiers: ServiceTier[] = [];
  let currency = '';
  for (const variant of variants) {
    const price = list(variant.prices).find(
      (one) => one.retired !== true && one.mode === 'fixed'
    );
    const amount = price && wholeIn(price.amount, 1, Number.MAX_SAFE_INTEGER);
    if (!price || !amount) return null;
    const depositBps = readDeposit(price);
    if (depositBps === false) return null;
    const paidIn = String(price.currency ?? '').toLowerCase();
    if (currency && paidIn !== currency) return null;
    currency = paidIn;
    const variantId = String(variant.id ?? '');
    const priceId = String(price.id ?? '');
    if (!ID.test(variantId) || !ID.test(priceId)) return null;
    const name = words(variant.label, 100);
    // A buyer picks a package by its name, so each of several needs one.
    if (!name && variants.length > 1) return null;
    if (tiers.some((one) => one.name.toLowerCase() === name.toLowerCase()))
      return null;
    tiers.push({ variantId, priceId, name, amount, depositBps });
  }
  const own = daysOf(body.data);
  const each = variants.map((variant) => daysOf(variant.data));
  const said =
    own ??
    (each.every((one) => typeof one === 'number')
      ? Math.max(...(each as number[]))
      : null);
  const days = wholeIn(said, DELIVERY_DAYS.least, DELIVERY_DAYS.most);
  if (days === null) return null;
  const asked = list(body.questions);
  const questions = asked
    .map(readQuestion)
    .filter((one): one is ServiceQuestion => one !== null);
  if (
    questions.length !== asked.length ||
    questions.length > SERVICE_QUESTIONS_MAX ||
    new Set(questions.map((one) => one.key)).size !== questions.length
  )
    return null;
  return { days, tiers, questions };
}

/**
 * The terms as one text, always written the same way, so two of them
 * compare by it: what sale_confirmations keeps and cardCurrent compares.
 */
export const serviceText = (terms: ServiceTerms): string =>
  JSON.stringify({
    days: terms.days,
    tiers: terms.tiers.map((one) => ({
      variantId: one.variantId,
      priceId: one.priceId,
      name: one.name,
      amount: one.amount,
      depositBps: one.depositBps,
    })),
    questions: terms.questions.map((one) => ({
      key: one.key,
      label: one.label,
      ...(one.help ? { help: one.help } : {}),
      kind: one.kind,
      ...(one.options ? { options: one.options } : {}),
      required: one.required,
      ...(one.maxLength ? { maxLength: one.maxLength } : {}),
    })),
  });

/** The most characters a kept text may have, as the table's CHECK. */
export const SERVICE_TEXT_MAX = 20000;

/**
 * The terms a kept or posted text holds, or null when it isn't exactly
 * what serviceText writes for terms a page can sell.
 */
export function readServiceText(text: unknown): ServiceTerms | null {
  if (typeof text !== 'string' || text.length > SERVICE_TEXT_MAX) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const days = wholeIn(raw.days, DELIVERY_DAYS.least, DELIVERY_DAYS.most);
  const tiers = list(raw.tiers);
  const questions = list(raw.questions);
  if (
    days === null ||
    !tiers.length ||
    tiers.length > SERVICE_TIERS_MAX ||
    questions.length > SERVICE_QUESTIONS_MAX ||
    !tiers.every(
      (one) =>
        ID.test(String(one.variantId)) &&
        ID.test(String(one.priceId)) &&
        typeof one.name === 'string' &&
        wholeIn(one.amount, 1, Number.MAX_SAFE_INTEGER) !== null &&
        (one.depositBps === null ||
          wholeIn(
            one.depositBps,
            DEPOSIT_PERCENT.least * 100,
            DEPOSIT_PERCENT.most * 100
          ) !== null)
    ) ||
    !questions.every(
      (one) =>
        KEY.test(String(one.key)) &&
        typeof one.label === 'string' &&
        Object.hasOwn(ANSWER_MAX, String(one.kind)) &&
        typeof one.required === 'boolean' &&
        (one.kind !== 'choice' ||
          (Array.isArray(one.options) &&
            one.options.length >= 2 &&
            one.options.every((option) => typeof option === 'string')))
    )
  )
    return null;
  const terms = { days, tiers, questions } as unknown as ServiceTerms;
  return serviceText(terms) === text ? terms : null;
}

/** The terms a sale card confirmed, or null when it sells no service. */
export const serviceOf = (
  card: { typeKey: string; service?: string | null } | null | undefined
): ServiceTerms | null =>
  card?.typeKey === SERVICE_TYPE ? readServiceText(card.service) : null;

/**
 * What a package costs now and later, in minor units: the deposit is the
 * share rounded as Buildbase rounds it, and later is the rest. A package
 * with no deposit is all now.
 */
export function payNow(tier: Pick<ServiceTier, 'amount' | 'depositBps'>): {
  now: number;
  later: number;
} {
  if (tier.depositBps === null) return { now: tier.amount, later: 0 };
  const now = Math.round((tier.amount * tier.depositBps) / 10000);
  return { now, later: tier.amount - now };
}

/** The package a buyer picked, or null when it isn't one of them. */
export const tierOf = (
  terms: ServiceTerms,
  variantId: unknown
): ServiceTier | null =>
  terms.tiers.find((one) => one.variantId === variantId) ??
  // One package has nothing to pick.
  (terms.tiers.length === 1 && !variantId ? terms.tiers[0] : null);

/** The lowest price of a service's packages: "from" on the section. */
export const lowestTier = (terms: ServiceTerms): ServiceTier =>
  terms.tiers.reduce((low, one) => (one.amount < low.amount ? one : low));
