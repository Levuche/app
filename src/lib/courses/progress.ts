/*
 * When a lesson is done and a course is finished (docs/COURSES.md). Worked
 * out from the rows each time, never plus one. Pure, with relative imports:
 * the sites Worker shares it.
 */
import { type Places, placesOf } from './opens.ts';
import type {
  Body,
  Completion,
  CourseRules,
  DoneHow,
  FinishRule,
  ItemKind,
  Outline,
  Question,
  ReleaseItem,
} from './words.ts';

/** What a learner has done in one item, from item_progress. */
export interface Done {
  done: boolean;
  passed: boolean | null;
}
/** By item id. No entry: not opened. */
export type DoneItems = ReadonlyMap<string, Done>;

const NOTHING: Done = { done: false, passed: null };

/**
 * How an item is done: what it says, else what the course says for its
 * lessons, else what fits its kind.
 */
export function completionOf(
  item: { kind: ReleaseItem['kind']; rules: ReleaseItem['rules'] },
  rules: Pick<CourseRules, 'completion'>,
  quiz?: Pick<NonNullable<Body['quiz']>, 'pass_mark_percent'>
): Completion {
  if (item.kind === 'section' || item.kind === 'unknown')
    return { t: 'unknown' };
  if (item.rules.completion) return item.rules.completion;
  if (item.kind === 'lesson') return rules.completion ?? { t: 'marked' };
  if (item.kind === 'assignment') return { t: 'sent' };
  return { t: quiz?.pass_mark_percent ? 'passed' : 'sent' };
}

/** What is known of one learner's work on one item. */
export interface Work {
  opened: boolean;
  /** They pressed "Mark as done". */
  marked: boolean;
  /** Of all its video and sound, 0 to 100; null when it has none. */
  watchedPercent: number | null;
  /** They sent an answer. */
  sent: boolean;
  passed: boolean;
  /** A person looked at it and said yes. */
  approved: boolean;
}

/** What makes it done by its rule, or null while it isn't. */
export function doneBy(rule: Completion, work: Work): DoneHow | null {
  switch (rule.t) {
    case 'opened':
      return work.opened ? 'opened' : null;
    case 'marked':
      return work.marked ? 'by_learner' : null;
    case 'watched':
      return work.watchedPercent !== null && work.watchedPercent >= rule.percent
        ? 'watched'
        : null;
    case 'sent':
      return work.sent ? 'sent' : null;
    case 'passed':
      return work.passed ? 'passed' : null;
    case 'approved':
      return work.approved ? 'approved' : null;
    default:
      return null;
  }
}

/** Whether learners may press "Mark as done" on it themselves. */
export const markedByLearner = (rule: Completion) => rule.t === 'marked';

/** Whether an item has to be done: it says so, and so does what it's in. */
export const isRequired = (id: string, places: Places): boolean =>
  places.line(id).every((item) => item.rules.required);

/**
 * Whether an item counts as done for what waits for it. A section is done
 * when each required lesson in it is; one with none required, when all are.
 * Only lessons this learner has (`mine`) count: a tier without one of them
 * must not wait for it.
 */
export function itemDone(
  id: string,
  places: Places,
  done: DoneItems,
  mine: (id: string) => boolean = () => true
): boolean {
  const item = places.get(id);
  if (!item) return false;
  if (item.kind !== 'section') return (done.get(id) ?? NOTHING).done;
  const steps = places
    .under(id)
    .filter((one) => one.kind !== 'section' && mine(one.id));
  const required = steps.filter((one) => isRequired(one.id, places));
  const counted = required.length ? required : steps;
  return (
    counted.length > 0 &&
    counted.every((one) => (done.get(one.id) ?? NOTHING).done)
  );
}

/** Whether something with a mark was passed. */
export const itemPassed = (id: string, done: DoneItems): boolean =>
  done.get(id)?.passed === true;

export interface Count {
  /** Lessons that must be done, of those this learner has. */
  required: number;
  /** How many of those are done. */
  done: number;
  finished: boolean;
}

/**
 * Where a learner stands. `mine` says which items their tiers open, whatever
 * the dates say; one the creator opens by hand counts only once it was
 * opened for them (`handed`), or nobody without it could ever finish.
 */
export function countOf(
  outline: Pick<Outline, 'items' | 'rules'>,
  done: DoneItems,
  mine: (id: string) => boolean,
  handed: (id: string) => boolean = () => false,
  rules: readonly FinishRule[] = outline.rules.finish
): Count {
  const places = placesOf(outline.items);
  const steps = outline.items.filter(
    (item) =>
      item.kind !== 'section' &&
      mine(item.id) &&
      (!waitsForHand(item.id, places) || handed(item.id))
  );
  const isDone = (id: string) => (done.get(id) ?? NOTHING).done;
  const required = steps.filter((item) => isRequired(item.id, places));
  const count = required.filter((item) => isDone(item.id)).length;
  const meets = (rule: FinishRule): boolean => {
    switch (rule.t) {
      case 'all_required':
        // Nothing required: finished by the other rules, or never.
        return required.length ? count === required.length : rules.length > 1;
      case 'percent_required':
        return (
          required.length > 0 && 100 * count >= rule.percent * required.length
        );
      case 'named_items':
        return rule.items.every(isDone);
      default:
        return false;
    }
  };
  return {
    required: required.length,
    done: count,
    finished: rules.length > 0 && rules.every(meets),
  };
}

const waitsForHand = (id: string, places: Places) =>
  places
    .line(id)
    .some((item) => item.rules.availability.some((one) => one.t === 'by_hand'));

/**
 * Whether a kind of certificate is due: its own rules, or with none, the
 * course finished. `finished` stays yes when lessons are added later.
 */
export function certificateDue(
  needs: readonly FinishRule[],
  finished: boolean,
  outline: Pick<Outline, 'items' | 'rules'>,
  done: DoneItems,
  mine: (id: string) => boolean,
  handed?: (id: string) => boolean
): boolean {
  return needs.length === 0
    ? finished
    : countOf(outline, done, mine, handed, needs).finished;
}

/** What a body has in it, as far as being done goes. */
export interface BodyCount {
  /** Blocks of any kind. */
  blocks: number;
  /** Videos and sound. */
  films: number;
  questions: number;
  passMark: number | null;
}

/** Whether a way of being done can ever happen for a kind of item. */
export function canComplete(
  rule: Completion,
  kind: ItemKind,
  body: BodyCount
): boolean {
  switch (rule.t) {
    case 'opened':
    case 'marked':
      return kind !== 'section';
    case 'watched':
      return body.films > 0;
    case 'sent':
      return kind === 'quiz' || kind === 'assignment';
    case 'passed':
      return canPass(kind, body);
    case 'approved':
      return kind === 'assignment';
    default:
      return false;
  }
}

/** Whether something can be passed: a person marks it, or it has a mark. */
export const canPass = (kind: ItemKind, body: BodyCount): boolean =>
  kind === 'assignment' ||
  (kind === 'quiz' && body.questions > 0 && body.passMark !== null);

/** Whether a person has to read an answer before it has a mark. */
export const needsPerson = (one: Pick<Question, 'type'>) =>
  one.type === 'long_text';
