/*
 * What stands in the way of publishing a course (docs/COURSES.md,
 * "Publishing"): a lesson that could never open, a course nobody could
 * finish, a file that isn't ready. Pure; the store reads the draft and asks.
 */
import { type Places, placesOf, tierOpens } from './opens.ts';
import {
  type BodyCount,
  canComplete,
  canPass,
  completionOf,
  isRequired,
} from './progress.ts';
import type {
  Availability,
  CourseRules,
  FinishRule,
  ItemKind,
  Opens,
  ReleaseItem,
} from './words.ts';

/** Sections in a section in a section: more is hard to find one's way in. */
export const LEVELS_MAX = 3;

export type PublishCode =
  | 'no-lessons'
  /** A lesson with nothing in it. */
  | 'no-content'
  | 'no-questions'
  /** A question our server can't mark: no right answer is set. */
  | 'no-right-answer'
  | 'too-deep'
  | 'bad-parent'
  /** Holds a word this app doesn't know. */
  | 'cannot-read'
  /** Waits for something that isn't in the course (any more). */
  | 'waits-for-missing'
  | 'waits-in-a-circle'
  /** A tier has the lesson but not what it waits for. */
  | 'waits-outside-tier'
  /** Waits until something is passed that has no mark. */
  | 'nothing-to-pass'
  /** Counts from the group's first day, and the group has none. */
  | 'no-group-date'
  /** The way it's done can't happen: "watched" with no video. */
  | 'never-done'
  /** Must be done to finish, and opens only after finishing. */
  | 'required-after-finish'
  | 'finish-names-missing'
  /** Nothing is required, so nobody would ever finish. */
  | 'finish-never'
  | 'certificate-names-missing'
  | 'tier-opens-nothing'
  | 'file-not-ready'
  | 'file-not-checked'
  | 'file-blocked'
  | 'file-missing';

export interface PublishProblem {
  code: PublishCode;
  /** The lesson or section it's about. */
  item?: string;
  offer?: string;
  certificate?: string;
  /** What it names: another lesson, or a file. */
  about?: string;
}

export interface DraftOffer {
  id: string;
  opens: Opens;
}

export interface PublishDraft {
  rules: CourseRules;
  items: readonly ReleaseItem[];
  /** By item; none for a section. */
  bodies: ReadonlyMap<string, BodyCount & { unmarked: number }>;
  /** Files the draft shows that aren't ready to be shown. */
  files: readonly {
    item: string;
    media: string;
    code: Extract<PublishCode, `file-${string}`>;
  }[];
  /** Tiers that aren't closed. */
  offers: readonly DraftOffer[];
  certificates: readonly { id: string; needs: readonly FinishRule[] }[];
  /** Whether the open run has a first day. */
  runStarts: boolean;
}

const NO_BODY = {
  blocks: 0,
  films: 0,
  questions: 0,
  passMark: null,
  unmarked: 0,
};

const targetOf = (rule: Availability) =>
  rule.t === 'after_item' || rule.t === 'passed_item' ? rule.item : null;

/** Everything in the way, in the outline's order; empty when it can go live. */
export function publishProblems(draft: PublishDraft): PublishProblem[] {
  const { items, rules, bodies } = draft;
  const places = placesOf(items);
  const steps = items.filter((item) => item.kind !== 'section');
  const problems: PublishProblem[] = [];
  const say = (code: PublishCode, more: Omit<PublishProblem, 'code'> = {}) =>
    problems.push({ code, ...more });
  if (!steps.length) say('no-lessons');

  for (const item of items) {
    const line = places.line(item.id);
    const parent = item.parent === null ? null : places.get(item.parent);
    if (parent === undefined || (parent && parent.kind !== 'section'))
      say('bad-parent', { item: item.id });
    if (line.length > LEVELS_MAX) say('too-deep', { item: item.id });
    if (
      item.kind === 'unknown' ||
      item.rules.availability.some((rule) => rule.t === 'unknown')
    ) {
      say('cannot-read', { item: item.id });
      continue;
    }
    for (const rule of item.rules.availability) {
      const target = targetOf(rule);
      if (target !== null) {
        const found = places.get(target);
        if (!found) say('waits-for-missing', { item: item.id, about: target });
        else if (
          rule.t === 'passed_item' &&
          !canPass(found.kind as ItemKind, bodies.get(target) ?? NO_BODY)
        )
          say('nothing-to-pass', { item: item.id, about: target });
      }
      if (
        rule.t === 'after_days' &&
        rule.clock === 'run_start' &&
        !draft.runStarts
      )
        say('no-group-date', { item: item.id });
    }
    if (item.kind === 'section') continue;
    const body = bodies.get(item.id) ?? NO_BODY;
    if (item.kind === 'quiz' && !body.questions)
      say('no-questions', { item: item.id });
    else if (!body.blocks && !body.questions)
      say('no-content', { item: item.id });
    if (item.kind === 'quiz' && body.unmarked)
      say('no-right-answer', { item: item.id });
    const done = completionOf(item, rules, {
      pass_mark_percent: body.passMark ?? undefined,
    });
    if (!canComplete(done, item.kind, body))
      say('never-done', { item: item.id });
    if (
      isRequired(item.id, places) &&
      line.some((one) =>
        one.rules.availability.some((rule) => rule.t === 'after_finish')
      )
    )
      say('required-after-finish', { item: item.id });
  }
  for (const item of circles(places)) say('waits-in-a-circle', { item });
  for (const { item, media, code } of draft.files)
    say(code, { item, about: media });

  const required = steps.filter((item) => isRequired(item.id, places));
  const named = (rule: FinishRule, code: PublishCode, certificate?: string) => {
    if (rule.t === 'unknown') say('cannot-read', { certificate });
    if (rule.t !== 'named_items') return;
    for (const about of rule.items) {
      const found = places.get(about);
      if (!found || found.kind === 'section') say(code, { about, certificate });
    }
  };
  rules.finish.forEach((rule) => named(rule, 'finish-names-missing'));
  if (
    steps.length &&
    !required.length &&
    rules.finish.some(
      (rule) =>
        rule.t === 'percent_required' ||
        (rule.t === 'all_required' && rules.finish.length === 1)
    )
  )
    say('finish-never');
  for (const { id, needs } of draft.certificates)
    needs.forEach((rule) => named(rule, 'certificate-names-missing', id));
  for (const offer of draft.offers)
    problems.push(...offerProblems(offer, places));
  return problems;
}

/**
 * What's wrong with a tier over an outline: it opens nothing, or a lesson of
 * it waits for one it doesn't have, and so would never open.
 */
export function offerProblems(
  { id: offer, opens }: DraftOffer,
  places: Places
): PublishProblem[] {
  // An extra on its own (feedback, a call): it says so.
  if (opens.t === 'none') return [];
  const mine = places.items.filter(
    (item) => item.kind !== 'section' && tierOpens(opens, item.id, places)
  );
  if (!mine.length) return [{ code: 'tier-opens-nothing', offer }];
  const reached = (id: string) =>
    tierOpens(opens, id, places) ||
    // A free lesson is open to all, so it can be done.
    places.line(id).some((one) => one.rules.preview);
  return mine.flatMap((item) => {
    // It never waits: a preview, whatever its rules say.
    if (places.line(item.id).some((one) => one.rules.preview)) return [];
    const targets = places
      .line(item.id)
      .flatMap((one) =>
        one.rules.availability.flatMap((rule) => targetOf(rule) ?? [])
      );
    return targets.flatMap((about): PublishProblem[] => {
      const found = places.get(about);
      if (!found) return [];
      const has =
        found.kind === 'section'
          ? places
              .under(about)
              .some((one) => one.kind !== 'section' && reached(one.id))
          : reached(about);
      return has
        ? []
        : [{ code: 'waits-outside-tier', item: item.id, offer, about }];
    });
  });
}

/** Lessons that wait, in the end, for themselves. One for each circle. */
function circles(places: Places): string[] {
  const steps = places.items.filter((item) => item.kind !== 'section');
  /** The lessons that must be done before one opens. */
  const before = (id: string): string[] =>
    places
      .line(id)
      .flatMap((one) =>
        one.rules.availability.flatMap((rule) => targetOf(rule) ?? [])
      )
      .flatMap((target) => {
        const found = places.get(target);
        if (!found) return [];
        if (found.kind !== 'section') return [target];
        const inIt = places
          .under(target)
          .filter((one) => one.kind !== 'section');
        const required = inIt.filter((one) => isRequired(one.id, places));
        return (required.length ? required : inIt).map((one) => one.id);
      });
  const state = new Map<string, 'open' | 'done'>();
  const found: string[] = [];
  // By hand and not by calls: a course of a thousand lessons in order is a
  // chain as long.
  for (const { id } of steps) {
    if (state.has(id)) continue;
    const path = [{ id, next: before(id) }];
    state.set(id, 'open');
    while (path.length) {
      const top = path[path.length - 1];
      const to = top.next.pop();
      if (to === undefined) {
        state.set(top.id, 'done');
        path.pop();
      } else if (state.get(to) === 'open') found.push(to);
      else if (!state.has(to)) {
        state.set(to, 'open');
        path.push({ id: to, next: before(to) });
      }
    }
  }
  return [...new Set(found)];
}
