/**
 * A service's deposit and questions as its creator edits them (#348),
 * beside Buildbase's product form, which shows neither. Pure: the panel
 * keeps a draft, `serviceDraftProblems` checks it, and `withServiceDraft`
 * puts it into the item's content, which Buildbase saves whole.
 */
import {
  ANSWER_MAX,
  DEPOSIT_PERCENT,
  SERVICE_QUESTIONS_MAX,
  type ServiceQuestionKind,
} from './services.ts';

type Fields = Record<string, unknown>;

/** The least and most choices of a pick-one question, as ui draws. */
export const CHOICES = { least: 2, most: 12 } as const;

/** A question as the panel edits it. */
export interface DraftQuestion {
  /** Buildbase's name for it; null until it's first saved. */
  slug: string | null;
  label: string;
  help: string;
  kind: ServiceQuestionKind;
  /** The choices, one on each line. */
  options: string;
  required: boolean;
}

export interface ServiceDraft {
  /** The deposit as typed, in percent; null when none is taken. */
  deposit: string | null;
  questions: DraftQuestion[];
}

const isRecord = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(isRecord);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export const newQuestion = (): DraftQuestion => ({
  slug: null,
  label: '',
  help: '',
  kind: 'longText',
  options: '',
  required: true,
});

/** A live fixed price: the ones a deposit is taken on. */
const sellable = (price: Fields) =>
  price.retired !== true && price.mode === 'fixed';

/** The item's deposit and questions, to edit. */
export function serviceDraftOf(item: Fields): ServiceDraft {
  const share = list(item.variants)
    .flatMap((variant) => list(variant.prices))
    .filter(sellable)
    .map((price) => (isRecord(price.deposit) ? price.deposit.percentBps : null))
    .find((one) => typeof one === 'number');
  return {
    deposit: typeof share === 'number' ? String(share / 100) : null,
    questions: list(item.questions).map((one) => ({
      slug: text(one.slug) || null,
      label: text(one.title),
      help: text(one.helpText),
      kind:
        one.type === 'select'
          ? 'choice'
          : one.type === 'link'
            ? 'link'
            : typeof one.max === 'number' && one.max <= ANSWER_MAX.text
              ? 'text'
              : 'longText',
      options: list(one.options)
        .map((option) => text(option.label) || text(option.value))
        .join('\n'),
      required: one.required === true,
    })),
  };
}

/** The choices typed, one a line, each once. */
export const choicesOf = (question: Pick<DraftQuestion, 'options'>) => [
  ...new Set(
    question.options
      .split('\n')
      .map((one) => one.trim().slice(0, 120))
      .filter(Boolean)
  ),
];

/** The deposit's share in basis points, null for none, false when typed wrong. */
export function depositOf(draft: Pick<ServiceDraft, 'deposit'>) {
  if (draft.deposit === null) return null;
  const typed = draft.deposit.trim();
  const percent = /^\d{1,3}$/.test(typed) ? Number(typed) : NaN;
  return percent >= DEPOSIT_PERCENT.least && percent <= DEPOSIT_PERCENT.most
    ? percent * 100
    : false;
}

/** What stops the draft being saved: the deposit, and each question's part. */
export function serviceDraftProblems(draft: ServiceDraft): {
  deposit: boolean;
  questions: ('label' | 'options' | null)[];
} | null {
  const deposit = depositOf(draft) === false;
  const questions = draft.questions.map((one) => {
    if (!one.label.trim()) return 'label' as const;
    const choices = choicesOf(one).length;
    return one.kind === 'choice' &&
      (choices < CHOICES.least || choices > CHOICES.most)
      ? ('options' as const)
      : null;
  });
  return deposit || questions.some(Boolean) ? { deposit, questions } : null;
}

/** A name no other question has: q1, q2 and on. */
function freeSlug(taken: Set<string>): string {
  let n = 1;
  while (taken.has(`q${n}`)) n += 1;
  taken.add(`q${n}`);
  return `q${n}`;
}

/** Buildbase's own fields for a question. */
function questionField(one: DraftQuestion, slug: string): Fields {
  const help = one.help.trim();
  return {
    slug,
    title: one.label.trim().slice(0, 120),
    ...(help ? { helpText: help.slice(0, 300) } : {}),
    required: one.required,
    ...(one.kind === 'choice'
      ? {
          type: 'select',
          options: choicesOf(one).map((label, at) => ({
            value: `a${at + 1}`,
            label,
          })),
        }
      : one.kind === 'link'
        ? { type: 'link' }
        : { type: 'text', max: ANSWER_MAX[one.kind] }),
  };
}

/**
 * The item's content with the draft in it, or null when the draft has a
 * problem. Every live price takes the deposit; one a buyer already paid
 * can't change (`soldPriceIds`), so it retires and a new one takes its
 * place, as Buildbase's own form does. The item always has a `manual`
 * benefit, which each package gives: without one Buildbase has nothing for
 * the creator to mark Started and Delivered.
 */
export function withServiceDraft(
  content: Fields,
  draft: ServiceDraft,
  {
    soldPriceIds = [],
    newId,
  }: { soldPriceIds?: readonly string[]; newId: (prefix: string) => string }
): Fields | null {
  if (
    serviceDraftProblems(draft) ||
    draft.questions.length > SERVICE_QUESTIONS_MAX
  )
    return null;
  const share = depositOf(draft) as number | null;
  const taken = new Set(
    draft.questions.flatMap((one) => (one.slug ? [one.slug] : []))
  );
  const benefits = list(content.benefits);
  const manual =
    benefits.find((one) => one.kind === 'manual') ??
    ({ id: newId('b'), kind: 'manual' } as Fields);
  const sold = new Set(soldPriceIds);
  const prices = (variant: Fields) =>
    list(variant.prices).flatMap((price) => {
      if (!sellable(price)) return [price];
      const now = isRecord(price.deposit) ? price.deposit.percentBps : null;
      if ((now ?? null) === share) return [price];
      const { deposit: _was, ...rest } = price;
      const next =
        share === null ? rest : { ...rest, deposit: { percentBps: share } };
      return sold.has(String(price.id))
        ? [
            { ...price, retired: true },
            { ...next, id: newId('p') },
          ]
        : [next];
    });
  return {
    ...content,
    questions: draft.questions.map((one) =>
      questionField(one, one.slug ?? freeSlug(taken))
    ),
    benefits: benefits.includes(manual) ? benefits : [...benefits, manual],
    variants: list(content.variants).map((variant) => ({
      ...variant,
      prices: prices(variant),
      // A variant that names its benefits gets only those.
      ...(Array.isArray(variant.benefitIds) &&
      variant.benefitIds.length &&
      !variant.benefitIds.includes(manual.id)
        ? { benefitIds: [...variant.benefitIds, manual.id] }
        : {}),
    })),
  };
}
