/*
 * A course's details as a form (docs/COURSES.md, "The builder"). Buyers' facts
 * and finish rules are one column each; here each answer is a field of its
 * own, so two people who fill in different answers don't get in each other's
 * way, and one that isn't finished keeps only itself from being saved.
 */
import {
  checkCourseRules,
  checkFacts,
  type CourseRules,
  type Facts,
  type Problem,
} from '../words.ts';
import type { Details } from './actions.ts';

export type FactName = keyof Facts;
type FactFields = { [Name in FactName as `facts.${Name}`]?: Facts[Name] };
type RuleFields = {
  [Name in keyof CourseRules as `rules.${Name}`]?: CourseRules[Name];
};
export type DetailFields = Omit<Details, 'facts' | 'rules'> &
  FactFields &
  RuleFields;
export type DetailName = keyof DetailFields;

const FACTS = 'facts.';
const RULES = 'rules.';

/** Each answer on its own. */
export function fieldsOf({ facts, rules, ...basics }: Details): DetailFields {
  return {
    ...basics,
    ...Object.fromEntries(
      Object.entries(facts).map(([name, value]) => [`${FACTS}${name}`, value])
    ),
    ...Object.fromEntries(
      Object.entries(rules).map(([name, value]) => [`${RULES}${name}`, value])
    ),
  } as DetailFields;
}

/** And back, as the store keeps them. */
export function detailsFrom(fields: DetailFields): Details {
  const facts: Record<string, unknown> = {};
  const rules: Record<string, unknown> = {};
  const basics: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (name.startsWith(FACTS)) facts[name.slice(FACTS.length)] = value;
    else if (name.startsWith(RULES)) rules[name.slice(RULES.length)] = value;
    else basics[name] = value;
  }
  return { ...basics, facts, rules } as unknown as Details;
}

/** An answer with nothing in it is no answer. */
const empty = (value: unknown) =>
  value === undefined ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

/** What's wrong with each answer, by field; `at` inside it as checkers say. */
export function detailProblems(
  fields: DetailFields
): Partial<Record<DetailName, Problem[]>> {
  const wrong: Partial<Record<DetailName, Problem[]>> = {};
  const { facts, rules } = detailsFrom(fields);
  if (!fields.title?.trim()) wrong.title = [{ at: 'title', what: 'missing' }];
  for (const [name, value] of Object.entries(facts)) {
    if (empty(value)) continue;
    const read = checkFacts({ [name]: value });
    if (!read.ok) wrong[`${FACTS}${name}` as DetailName] = read.problems;
  }
  const read = checkCourseRules(rules);
  if (!read.ok)
    for (const problem of read.problems) {
      const name = `${RULES}${problem.at.split('.')[0]}` as DetailName;
      (wrong[name] ??= []).push(problem);
    }
  for (const name of ['ageFrom', 'ageTo'] as const) {
    const age = fields[name];
    if (age !== null && !(Number.isSafeInteger(age) && age >= 0 && age <= 120))
      wrong[name] = [{ at: name, what: 'bad-value' }];
  }
  return wrong;
}

/**
 * What can be saved of what was typed: an answer that isn't finished stays
 * as it was saved last, and an empty one goes.
 */
export function savable(
  typed: DetailFields,
  saved: DetailFields
): DetailFields {
  const wrong = detailProblems(typed);
  const names = new Set([...Object.keys(typed), ...Object.keys(saved)]);
  return Object.fromEntries(
    [...names].flatMap((key) => {
      const name = key as DetailName;
      const value = wrong[name] ? saved[name] : typed[name];
      return name.startsWith(FACTS) && empty(value)
        ? []
        : value === undefined
          ? []
          : [[name, value]];
    })
  ) as unknown as DetailFields;
}

/** The columns that differ, and what the screen saw in those same ones. */
export function detailChanges(
  next: DetailFields,
  seen: DetailFields
): { changes: Partial<Details>; seen: Partial<Details> } {
  const one = detailsFrom(next);
  const other = detailsFrom(seen);
  const names = (Object.keys(one) as (keyof Details)[]).filter(
    (name) => sorted(one[name]) !== sorted(other[name])
  );
  const pick = (from: Details) =>
    Object.fromEntries(names.map((name) => [name, from[name]]));
  return { changes: pick(one), seen: pick(other) };
}

/** Fields come in any order; what they say is the same. */
const sorted = (value: unknown): string =>
  JSON.stringify(value, (_, one: unknown) =>
    typeof one === 'object' && one !== null && !Array.isArray(one)
      ? Object.fromEntries(
          Object.entries(one).sort(([a], [b]) => a.localeCompare(b))
        )
      : one
  );
