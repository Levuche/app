/*
 * A lesson, quiz or assignment while it's written (docs/COURSES.md, "The
 * builder"). Each part and each question is a field of its own, so it's
 * saved, and merged with a teammate's work, by itself; one that isn't
 * finished yet keeps only itself from being saved. No React, no fetch.
 */
import { newId } from '../ids.ts';
import {
  type Block,
  type Body,
  checkBody,
  checkItemRules,
  type ItemKind,
  type ItemRules,
  type MediaKind,
  type Problem,
  type Question,
  type QuestionKind,
  type QuizSettings,
  type TaskSettings,
} from '../words.ts';
import { merge3 } from './autosave.ts';

export type StepKind = Exclude<ItemKind, 'section'>;
/** What the screen gets, and what goes back. */
export interface Lesson {
  title: string;
  rules: ItemRules;
  body: Body;
}

type RuleFields = {
  [Name in keyof ItemRules as `rules.${Name}`]?: ItemRules[Name];
};
type QuizFields = {
  [Name in keyof QuizSettings as `quiz.${Name}`]?: QuizSettings[Name];
};
export type LessonForm = {
  title: string;
  /** Ids in order; one with no value below is gone. */
  parts: string[];
  questions: string[];
  task?: TaskSettings;
  notes?: string;
} & RuleFields &
  QuizFields & { [part: `part.${string}`]: Block | undefined } & {
    [question: `question.${string}`]: Question | undefined;
  };
export type LessonField = keyof LessonForm;
/** The two lists that are written the same way. */
export type ListName = 'parts' | 'questions';
type Listed = { parts: Block; questions: Question };

export const fieldOf = (list: ListName, id: string) =>
  (list === 'parts' ? `part.${id}` : `question.${id}`) as `part.${string}`;
/** What stands in a list now, in order. */
export const listed = <List extends ListName>(
  form: LessonForm,
  list: List
): Listed[List][] =>
  form[list].flatMap((id) => {
    const one = form[fieldOf(list, id)] as Listed[List] | undefined;
    return one ? [one] : [];
  });

const QUIZ: QuizSettings = { show_answers: 'after_sending', shuffle: false };
const prefixed = (prefix: string, value: object) =>
  Object.fromEntries(
    Object.entries(value).map(([name, one]) => [`${prefix}${name}`, one])
  );

export function formOf({ title, rules, body }: Lesson, kind: StepKind) {
  return {
    title,
    parts: body.blocks.map((one) => one.id),
    questions: body.questions.map((one) => one.id),
    ...prefixed('rules.', rules),
    ...(kind === 'quiz' ? prefixed('quiz.', { ...QUIZ, ...body.quiz }) : {}),
    ...(body.task ? { task: body.task } : {}),
    ...(body.notes ? { notes: body.notes } : {}),
    ...Object.fromEntries(
      body.blocks.map((one) => [fieldOf('parts', one.id), one])
    ),
    ...Object.fromEntries(
      body.questions.map((one) => [fieldOf('questions', one.id), one])
    ),
  } as LessonForm;
}

const taken = (form: LessonForm, prefix: string) =>
  Object.fromEntries(
    Object.entries(form)
      .filter(([name, one]) => name.startsWith(prefix) && one !== undefined)
      .map(([name, one]) => [name.slice(prefix.length), one])
  );

/** And back, as the store keeps it. */
export function lessonOf(form: LessonForm, kind: StepKind): Lesson {
  return {
    title: form.title,
    rules: taken(form, 'rules.') as unknown as ItemRules,
    body: {
      blocks: listed(form, 'parts'),
      questions: kind === 'lesson' ? [] : listed(form, 'questions'),
      ...(kind === 'quiz'
        ? { quiz: taken(form, 'quiz.') as unknown as QuizSettings }
        : {}),
      ...(kind === 'assignment' && form.task ? { task: form.task } : {}),
      ...(form.notes ? { notes: form.notes } : {}),
    },
  };
}

/* ---------------------------------------- what is finished, and what isn't */

const filled = (text: string | undefined) => Boolean(text?.trim());
const orNone = (text: string | undefined) => (filled(text) ? text : undefined);

/** A question without its empty lines; undefined when there's nothing in it. */
function tidyQuestion(question: Question): Question | undefined {
  const options = question.options?.filter(
    (one) => filled(one.text) || one.picture
  );
  const ids = new Set((options ?? []).map((one) => one.id));
  let { right } = question;
  if (question.type === 'one_answer' && !ids.has(right as string))
    right = undefined;
  if (question.type === 'several_answers') {
    const kept = ((right ?? []) as string[]).filter((id) => ids.has(id));
    right = kept.length ? kept : undefined;
  }
  if (question.type === 'short_text') {
    const kept = ((right ?? []) as string[]).filter(filled);
    right = kept.length ? kept : undefined;
  }
  if (question.type === 'number') {
    const { value, within } = (right ?? {}) as Partial<
      Extract<Question['right'], { value: number }>
    >;
    // A number that isn't one yet is said, not dropped.
    if (value === undefined) right = undefined;
    else right = { value, within: within ?? 0 };
  }
  const nothing =
    !filled(question.text) &&
    !question.picture &&
    !options?.length &&
    (right === undefined || question.type === 'true_false') &&
    !filled(question.hint) &&
    !filled(question.explanation);
  return nothing
    ? undefined
    : {
        ...question,
        options,
        right,
        hint: orNone(question.hint),
        explanation: orNone(question.explanation),
      };
}

/** The same for a part. */
function tidyPart(part: Block): Block | undefined {
  switch (part.type) {
    case 'text':
    case 'callout':
    case 'code_text':
      return filled(part.text) ? part : undefined;
    case 'video':
    case 'audio':
    case 'pdf':
    case 'file':
      return part.media ? { ...part, title: orNone(part.title) } : undefined;
    case 'picture':
      return part.media
        ? { ...part, caption: orNone(part.caption) }
        : undefined;
    case 'embed':
      return filled(part.url) || filled(part.title)
        ? { ...part, title: orNone(part.title) }
        : undefined;
    case 'link':
      return filled(part.url) || filled(part.text) ? part : undefined;
    case 'checklist': {
      const items = part.items.filter((one) => filled(one.text));
      return items.length ? { ...part, items } : undefined;
    }
    case 'item_ref':
      return part.item ? part : undefined;
    case 'question': {
      const question = tidyQuestion(part.question);
      return question && { ...part, question };
    }
    default:
      return part;
  }
}

export type Checkup<T> =
  | { state: 'ready'; value: T }
  /** Nothing in it: it isn't kept, and nothing is wrong. */
  | { state: 'empty' }
  | { state: 'unfinished'; problems: Problem[] };

const under = (problems: readonly Problem[], at: string): Problem[] =>
  problems.map((one) => ({
    ...one,
    at: one.at === at ? '' : one.at.replace(`${at}.`, ''),
  }));

export function checkPart(part: Block): Checkup<Block> {
  const value = tidyPart(part);
  if (!value) return { state: 'empty' };
  const read = checkBody({ blocks: [value], questions: [] }, 'lesson');
  return read.ok
    ? { state: 'ready', value: read.value.blocks[0] }
    : { state: 'unfinished', problems: under(read.problems, 'blocks.0') };
}
export function checkQuestion(question: Question): Checkup<Question> {
  const value = tidyQuestion(question);
  if (!value) return { state: 'empty' };
  const read = checkBody({ blocks: [], questions: [value] }, 'quiz');
  return read.ok
    ? { state: 'ready', value: read.value.questions[0] }
    : { state: 'unfinished', problems: under(read.problems, 'questions.0') };
}
/** Kept by the thing itself: a key in one part looks at no other again. */
const checked = new WeakMap<object, Checkup<Block | Question>>();
export function checkOne(
  list: ListName,
  one: Block | Question
): Checkup<Block | Question> {
  const known = checked.get(one);
  if (known) return known;
  const found =
    list === 'parts' ? checkPart(one as Block) : checkQuestion(one as Question);
  checked.set(one, found);
  return found;
}

/** Whether leaving now would lose a part somebody began. */
export const isUnfinished = (form: LessonForm): boolean =>
  (['parts', 'questions'] as const).some((list) =>
    listed(form, list).some(
      (one) =>
        one.type !== 'unknown' && checkOne(list, one).state === 'unfinished'
    )
  );

/** What's wrong with every answer beside the parts and the questions. */
export function formProblems(
  form: LessonForm,
  kind: StepKind
): Partial<Record<LessonField, Problem[]>> {
  const wrong: Partial<Record<LessonField, Problem[]>> = {};
  const add = (name: string, problem: Problem) =>
    (wrong[name as 'title'] ??= []).push(problem);
  if (!filled(form.title)) add('title', { at: 'title', what: 'missing' });
  else if (form.title.trim().length > 150)
    add('title', { at: 'title', what: 'too-long' });
  const { rules, body } = lessonOf(form, kind);
  const ruled = checkItemRules(rules, kind);
  if (!ruled.ok)
    for (const one of ruled.problems) add(`rules.${one.at.split('.')[0]}`, one);
  const read = checkBody({ ...body, blocks: [], questions: [] }, kind);
  if (!read.ok)
    for (const one of read.problems)
      add(
        one.at
          .split('.')
          .slice(0, one.at.startsWith('quiz') ? 2 : 1)
          .join('.'),
        one
      );
  return wrong;
}

/**
 * What can be saved of what stands on the screen: a part that isn't finished
 * stays as it was saved last, and one with nothing in it isn't kept.
 */
export function savableLesson(
  typed: LessonForm,
  saved: LessonForm,
  kind: StepKind
): LessonForm {
  const wrong = formProblems(typed, kind);
  const next: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(typed)) {
    if (value === undefined || value === '') continue;
    if (name.startsWith('part.') || name.startsWith('question.')) {
      const list = name.startsWith('part.') ? 'parts' : 'questions';
      const one = checkOne(list, value as Block);
      if (one.state === 'ready') next[name] = one.value;
      else if (one.state === 'unfinished' && saved[name as 'title'])
        next[name] = saved[name as 'title'];
    } else if (!wrong[name as 'title']) next[name] = value;
  }
  for (const name of Object.keys(wrong))
    if (saved[name as 'title'] !== undefined)
      next[name] = saved[name as 'title'];
  const form = next as unknown as LessonForm;
  return {
    ...form,
    parts: listed(form, 'parts').map((one) => one.id),
    questions: listed(form, 'questions').map((one) => one.id),
  };
}

/** What differs, as the store takes it: title, rules and text. */
export function lessonChanges(
  next: LessonForm,
  seen: LessonForm,
  kind: StepKind
): Partial<Lesson> {
  const one = lessonOf(next, kind);
  const other = lessonOf(seen, kind);
  return Object.fromEntries(
    (Object.keys(one) as (keyof Lesson)[])
      .filter(
        (name) => JSON.stringify(one[name]) !== JSON.stringify(other[name])
      )
      .map((name) => [name, one[name]])
  );
}

/* ------------------------------------------------------ two people at once */

/** Two orders of one list, with what either added in its place. */
export function mergeOrder(
  seen: readonly string[],
  mine: readonly string[],
  theirs: readonly string[]
): string[] {
  const here = new Set(mine);
  const was = new Set(seen);
  const common = (all: readonly string[]) => all.filter((id) => was.has(id));
  const moved =
    common(mine).join() !== seen.filter((id) => here.has(id)).join();
  const [base, other] = moved ? [mine, theirs] : [theirs, mine];
  const all = [...base];
  other.forEach((id, i) => {
    if (all.includes(id)) return;
    const before = other.slice(0, i).findLast((one) => all.includes(one));
    all.splice(before === undefined ? 0 : all.indexOf(before) + 1, 0, id);
  });
  return all;
}

/** merge3 by part and question; the order is never a thing to choose. */
export function mergeLesson(
  seen: LessonForm,
  mine: LessonForm,
  theirs: LessonForm
): { value: LessonForm; clash: LessonField[] } {
  const { value, clash } = merge3(seen, mine, theirs);
  return {
    value: {
      ...value,
      parts: mergeOrder(seen.parts, mine.parts, theirs.parts),
      questions: mergeOrder(seen.questions, mine.questions, theirs.questions),
    },
    clash: clash.filter((name) => name !== 'parts' && name !== 'questions'),
  };
}

/* --------------------------------------------- adding, moving, taking out */

const ROWS = 2;
const option = () => ({ id: newId(), text: '' });

export function startQuestion(type: QuestionKind, id = newId()): Question {
  const choice = type === 'one_answer' || type === 'several_answers';
  return {
    id,
    type,
    text: '',
    points: 1,
    ...(choice ? { options: Array.from({ length: ROWS }, option) } : {}),
  };
}
/** The same words asked another way; answers that fit both stay. */
export function asKind(question: Question, type: QuestionKind): Question {
  const fresh = startQuestion(type, question.id);
  const { text, picture, points, explanation, hint, options, right } = question;
  const both = options && fresh.options;
  const first = Array.isArray(right) ? right[0] : right;
  return {
    ...fresh,
    text,
    points,
    ...(picture ? { picture } : {}),
    ...(explanation ? { explanation } : {}),
    ...(hint ? { hint } : {}),
    ...(both ? { options } : {}),
    ...(both && typeof first === 'string'
      ? { right: type === 'one_answer' ? first : [first] }
      : {}),
  };
}

export type PartKind = Exclude<Block['type'], 'unknown'>;
export function startPart(type: PartKind, id = newId()): Block {
  switch (type) {
    case 'text':
    case 'callout':
    case 'code_text':
      return { id, type, text: '' };
    case 'video':
    case 'audio':
    case 'pdf':
    case 'file':
      return { id, type, media: '' };
    case 'picture':
      return { id, type, media: '', alt: '' };
    case 'embed':
      return { id, type, url: '' };
    case 'link':
      return { id, type, url: '', text: '' };
    case 'checklist':
      return { id, type, items: [{ id: newId(), text: '' }] };
    case 'item_ref':
      return { id, type, item: '' };
    case 'question':
      return { id, type, question: startQuestion('one_answer') };
  }
}

/** Puts something in a list, right after another; null: first. */
export function putIn<List extends ListName>(
  form: LessonForm,
  list: List,
  one: Listed[List],
  after: string | null
): LessonForm {
  const ids = form[list].filter((id) => id !== one.id);
  const at = after === null ? 0 : ids.indexOf(after) + 1;
  // What it stood after is gone: the end is no worse than the start.
  const place = after !== null && at === 0 ? ids.length : at;
  return {
    ...form,
    [list]: [...ids.slice(0, place), one.id, ...ids.slice(place)],
    [fieldOf(list, one.id)]: one,
  };
}

/** What a part stands after now; null for the first. */
export function standsAfter(form: LessonForm, list: ListName, id: string) {
  const ids = listed(form, list).map((one) => one.id);
  return ids[ids.indexOf(id) - 1] ?? null;
}

/** Null when it can't go further that way. */
export function moveBy(
  form: LessonForm,
  list: ListName,
  id: string,
  by: 1 | -1
): LessonForm | null {
  const ids = listed(form, list).map((one) => one.id);
  const at = ids.indexOf(id);
  if (at < 0 || !ids[at + by]) return null;
  const after = by === 1 ? ids[at + 1] : (ids[at - 2] ?? null);
  return putIn(form, list, listed(form, list)[at], after);
}

export function takeOut(
  form: LessonForm,
  list: ListName,
  id: string
): LessonForm {
  const next: LessonForm = {
    ...form,
    [list]: form[list].filter((one) => one !== id),
  };
  delete next[fieldOf(list, id)];
  return next;
}

const copied = (question: Question): Question => ({
  ...question,
  id: newId(),
});
/** A copy right after it, with ids of its own. */
export function copyOne(
  form: LessonForm,
  list: ListName,
  id: string
): { form: LessonForm; id: string } | null {
  const one = form[fieldOf(list, id)] as Block | Question | undefined;
  if (!one) return null;
  const copy = { ...structuredClone(one), id: newId() } as Block;
  if (copy.type === 'question') copy.question = copied(copy.question);
  return { form: putIn(form, list, copy, id), id: copy.id };
}

/* ------------------------------------------------------------------ files */

/** Where a picture of a question is, as an upload carries it. */
export const pictureSpot = (question: string, option?: string) =>
  `${question}-${option ?? 'q'}`;

const pictured = (question: Question, spot: string, media: string) =>
  spot === pictureSpot(question.id)
    ? { ...question, picture: media }
    : question.options?.some((one) => spot === pictureSpot(question.id, one.id))
      ? {
          ...question,
          options: question.options.map((one) =>
            spot === pictureSpot(question.id, one.id)
              ? { ...one, picture: media }
              : one
          ),
        }
      : null;

/**
 * Puts a file that arrived where it was chosen: a part, or a question's
 * picture. Null when that isn't there, or is for another kind by now.
 */
export function withFile(
  form: LessonForm,
  spot: string,
  kind: MediaKind,
  media: string
): LessonForm | null {
  const part = form[fieldOf('parts', spot)] as Block | undefined;
  if (part)
    return part.type === kind && 'media' in part
      ? { ...form, [fieldOf('parts', spot)]: { ...part, media } }
      : null;
  if (kind !== 'picture') return null;
  for (const one of listed(form, 'parts'))
    if (one.type === 'question') {
      const question = pictured(one.question, spot, media);
      if (question)
        return { ...form, [fieldOf('parts', one.id)]: { ...one, question } };
    }
  for (const one of listed(form, 'questions')) {
    const question = pictured(one, spot, media);
    if (question) return { ...form, [fieldOf('questions', one.id)]: question };
  }
  return null;
}
