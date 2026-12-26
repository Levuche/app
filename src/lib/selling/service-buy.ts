/**
 * The buy page of a service (#348, #395): the packages to pick from, the
 * deposit, when it's delivered and the creator's questions, as ui's
 * BuySummary draws them, and the check of what the buyer sent back. Only
 * what the Put on sale press confirmed is shown or sold. Pure, so the
 * sites Worker, the creator's preview and the tests share it.
 */
import { formatPrice } from '../billing.ts';
import {
  ANSWER_MAX,
  payNow,
  type ServiceQuestion,
  type ServiceTerms,
  type ServiceTier,
  tierOf,
} from './services.ts';

/** The most a service's form may weigh: 5 answers of 2000 characters. */
export const SERVICE_FORM_BYTES = 131_072;

/** The form's field for the package, as ui's choices post it. */
export const PACKAGE_FIELD = 'variant';
/** A question's field, as ui posts it. */
export const answerField = (key: string) => `q.${key}`;

/**
 * The box a buyer ticks before their card is kept and charged the rest of a
 * deposit. Card rules want their yes first, with when and how much, and a
 * record of it. It is ui's one required box, which posts this name. In the
 * UK the same box asks for the work to start too (startText): a page has one
 * box, with one or both sentences, and each yes is kept as its own row.
 */
export const CARD_FIELD = 'euConsent';
/** The yes, as buyer_consents keeps it (BUYER_CONSENTS). */
export const CARD_CONSENT = 'card-on-file' as const;
/**
 * The version of the box's words (BUYER_SELLING_WORDS.service.buy.card).
 * Raise it when they change, so each yes names the words it was given to.
 */
export const CARD_WORDING_VERSION = '1';

/**
 * The yes to custom work starting before the buyer's 14 days to cancel are
 * over, as buyer_consents keeps it. Asked where the law gives those days
 * (asksToStart in buyer-countries.ts): without it, a buyer who cancels after
 * the work is done could have all their money back.
 */
export const START_CONSENT = 'start-now' as const;
/** The version of its words (BUYER_SELLING_WORDS.service.buy.start). */
export const START_WORDING_VERSION = '1';

/** What the box says will be charged later. */
export interface LaterCharge {
  /** The amount, when there is one package; null when it's the one picked. */
  later: string | null;
  /** Some packages take the whole price now, so the box says "if". */
  sometimes: boolean;
}

/** A buyer's answers by question key. */
export type Answers = Record<string, string>;

/** The buy page's words for a service, from selling-copy.ts. */
export interface ServiceBuyWords {
  packages: string;
  delivery: (days: number) => string;
  /** A package's deposit, under its name. */
  deposit: (now: string, later: string) => string;
  left: (count: number) => string;
}

/** A package's spots are said only when few are left. */
export const FEW_LEFT = 5;

/** What the buy page draws for a service. */
export interface ServiceSummary {
  choices?: {
    label: string;
    options: {
      value: string;
      name: string;
      price: string;
      detail?: string;
      soldOut?: boolean;
    }[];
    selected?: string;
  };
  deposit?: { now: string; later: string };
  /** The buyer's card is charged again later: the box asks first. */
  card?: LaterCharge;
  /** The buyer can cancel for 14 days: the box asks to start before then. */
  start?: true;
  deliveryLine: string;
  questions: ServiceQuestion[];
  /** Spots left of the one package; the choices say their own. */
  left?: number;
}

/** What the box about their card says; undefined with nothing to charge later. */
export function laterCharge(
  terms: Pick<ServiceTerms, 'tiers'>,
  money: (amount: number) => string
): LaterCharge | undefined {
  const parts = terms.tiers.filter((tier) => payNow(tier).later > 0);
  if (!parts.length) return undefined;
  return {
    later: terms.tiers.length === 1 ? money(payNow(parts[0]).later) : null,
    sometimes: parts.length < terms.tiers.length,
  };
}

/**
 * The service on its buy page. `stock` is how many are left of each
 * package now, null for one that isn't counted.
 */
export function serviceSummary(
  terms: ServiceTerms,
  currency: string,
  stock: Readonly<Record<string, number | null>>,
  words: ServiceBuyWords,
  picked?: string,
  start = false
): ServiceSummary {
  const money = (amount: number) => formatPrice({ amount, currency });
  const few = (tier: ServiceTier) => {
    const count = stock[tier.variantId];
    return typeof count === 'number' && count > 0 && count <= FEW_LEFT
      ? count
      : null;
  };
  const card = laterCharge(terms, money);
  const common = {
    ...(card ? { card } : {}),
    ...(start ? { start: true as const } : {}),
    deliveryLine: words.delivery(terms.days),
    questions: terms.questions,
  };
  if (terms.tiers.length === 1) {
    const [tier] = terms.tiers;
    const { now, later } = payNow(tier);
    const left = few(tier);
    return {
      ...common,
      ...(later ? { deposit: { now: money(now), later: money(later) } } : {}),
      ...(left ? { left } : {}),
    };
  }
  return {
    ...common,
    choices: {
      label: words.packages,
      options: terms.tiers.map((tier) => {
        const { now, later } = payNow(tier);
        const left = few(tier);
        const detail = [
          later ? words.deposit(money(now), money(later)) : '',
          left ? words.left(left) : '',
        ]
          .filter(Boolean)
          .join(' ');
        return {
          value: tier.variantId,
          name: tier.name,
          price: money(tier.amount),
          ...(detail ? { detail } : {}),
          ...(stock[tier.variantId] === 0 ? { soldOut: true } : {}),
        };
      }),
      ...(picked && terms.tiers.some((one) => one.variantId === picked)
        ? { selected: picked }
        : {}),
    },
  };
}

const typed = (value: unknown) => (typeof value === 'string' ? value : '');

/** An answer as kept: trimmed, with no control characters but line breaks. */
const cleanAnswer = (raw: string, long: boolean) => {
  const text = raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '')
    .trim();
  return long ? text : text.replace(/\n+/g, ' ');
};

const isLink = (text: string) => {
  const url = URL.parse(text);
  return Boolean(
    url && url.protocol === 'https:' && !url.username && !url.password
  );
};

/** Whether an answer fits its question; an empty one, only when it may be. */
function fits(question: ServiceQuestion, answer: string): boolean {
  if (!answer) return !question.required;
  if (
    [...answer].length >
    Math.min(question.maxLength ?? Infinity, ANSWER_MAX[question.kind])
  )
    return false;
  if (question.kind === 'choice')
    return question.options?.includes(answer) ?? false;
  return question.kind !== 'link' || isLink(answer);
}

/** One answer to keep, with the words it answers. */
export interface AskedAnswer {
  key: string;
  question: string;
  answer: string;
}

/**
 * What a buyer sent for a service: the package they picked and their
 * answers, or what's wrong with each, with what they typed to draw the
 * form again. A price, deposit or question in the form is never read.
 * `start`: the buyer is asked for the work to start now (asksToStart).
 */
export function readServiceForm(
  form: FormData,
  terms: ServiceTerms,
  start = false
):
  | {
      tier: ServiceTier;
      answers: AskedAnswer[];
      values: ServiceValues;
      /** They agreed to their card being charged the rest later. */
      card: boolean;
    }
  | { invalid: ServiceInvalid; values: ServiceValues } {
  const picked = typed(form.get(PACKAGE_FIELD)).slice(0, 64);
  const tier = tierOf(terms, picked || null);
  const values: ServiceValues = {
    ...(picked ? { variant: picked } : {}),
    answers: {},
  };
  const wrong: Record<string, boolean> = {};
  const answers: AskedAnswer[] = [];
  for (const question of terms.questions) {
    const raw = typed(form.get(answerField(question.key)));
    const answer = cleanAnswer(raw, question.kind === 'longText');
    // Given back as typed, cut to a little past the most it takes.
    if (raw) values.answers[question.key] = raw.slice(0, 2 * ANSWER_MAX.link);
    if (!fits(question, answer)) wrong[question.key] = true;
    else if (answer)
      answers.push({ key: question.key, question: question.label, answer });
  }
  // Asked only of the package picked: one paid whole keeps no card.
  const card = Boolean(tier && payNow(tier).later > 0);
  const noYes = (card || start) && form.get(CARD_FIELD) !== 'yes';
  if (!tier || noYes || Object.keys(wrong).length)
    return {
      invalid: {
        ...(tier ? {} : { variant: true }),
        ...(noYes ? { card: true } : {}),
        ...(Object.keys(wrong).length ? { answers: wrong } : {}),
      },
      values,
    };
  return { tier, answers, values, card };
}

export interface ServiceValues {
  variant?: string;
  answers: Answers;
}
export interface ServiceInvalid {
  variant?: boolean;
  /** The box about their card, or about starting now, wasn't ticked. */
  card?: boolean;
  answers?: Record<string, boolean>;
}
