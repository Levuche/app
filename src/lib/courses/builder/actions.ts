/*
 * What the course screens ask the server (docs/COURSES.md, "The builder").
 * Each takes what its caller already settled: the page's stores and who is
 * asking. The role is asked before, by siteAction, for the action named in
 * COURSE_ACTIONS; builder/actions.test.ts holds both to one list. An AI
 * agent never gets here: these are server actions behind a person's
 * sign-in, and /mcp has no tool for them.
 *
 * What comes in is whatever a browser sent. The stores check each value;
 * here only its kind is looked at, so a wrong one is a refusal and never an
 * error page.
 */
import type { Action } from '../../permissions.ts';
import { COURSE_WORDS, type CourseRefusalWord } from '../../courses-copy.ts';
import type {
  Course,
  CourseDetails,
  CourseStore,
  NewCourse,
  NewTree,
} from '../content-store.ts';
import { newId } from '../ids.ts';
import {
  type Block,
  type ItemRules,
  MEDIA_KINDS,
  type MediaKind,
  type Problem,
} from '../words.ts';
import type { Place } from './outline.ts';
import type { Draft } from './outline-queue.ts';

/** Which row of docs/ROLES.md each one is under. */
export const COURSE_ACTIONS = {
  createCourse: 'edit',
  saveCourse: 'edit',
  removeCourse: 'publish',
  readOutline: 'view',
  addLessons: 'edit',
  copyLesson: 'edit',
  saveLesson: 'edit',
  moveLesson: 'edit',
  removeLesson: 'edit',
  putBackLesson: 'edit',
  removedLessons: 'view',
  saveLessonRules: 'edit',
  fillLesson: 'edit',
} as const satisfies Record<string, Action>;

/** Whose courses, and who asks. */
export interface Asker {
  courses: CourseStore;
  userId: string;
}

export interface No {
  ok: false;
  reason: string;
  message: string;
  /** What is wrong with what was sent, by field. */
  problems?: Problem[];
}
type Changed<More> = { ok: false; reason: 'changed'; message: string } & More;

export const no = (reason: CourseRefusalWord, problems?: Problem[]): No => ({
  ok: false,
  reason,
  message: COURSE_WORDS.refused[reason],
  ...(problems?.length ? { problems } : {}),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';
const isRev = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0;
const isPlace = (value: unknown): value is Place =>
  isRecord(value) &&
  [value.parent, value.after].every((one) => one === null || isText(one));
const isTree = (value: unknown, deep = 0): value is NewTree =>
  isRecord(value) &&
  deep < 10 &&
  isText(value.kind) &&
  isText(value.title) &&
  (value.inside === undefined ||
    (Array.isArray(value.inside) &&
      value.inside.every((one) => isTree(one, deep + 1))));

/** The outline as it is now, to go on from. */
async function draftOf(
  { courses }: Asker,
  courseId: string
): Promise<Draft | null> {
  // The number first: were it read after, it could be newer than the list.
  const course = await courses.course(courseId);
  if (!course) return null;
  return {
    rev: course.draftRev,
    items: (await courses.outline(courseId)).map(
      ({ id, parent, kind, title, rules, rev }) => ({
        id,
        parent,
        kind,
        title,
        rules,
        rev,
      })
    ),
  };
}

/**
 * A store's refusal; `changed` comes with what is there now. The stores look
 * at the places before the number, so what a teammate deleted reads as
 * `gone` or a bad place: with an older number, that too is `changed`.
 */
async function refusal(
  asker: Asker,
  courseId: string,
  answer: { reason: string; problems?: Problem[] },
  /** The outline's number as sent; null: only one lesson's was. */
  rev: number | null
): Promise<No | Changed<{ draft: Draft }>> {
  if (answer.reason !== 'bad-value') {
    const draft = await draftOf(asker, courseId);
    if (!draft) return no('gone');
    if (answer.reason === 'changed' || draft.rev !== rev)
      return {
        ok: false,
        reason: 'changed',
        message: COURSE_WORDS.refused.changed,
        draft,
      };
  }
  return no(
    answer.reason in COURSE_WORDS.refused
      ? (answer.reason as CourseRefusalWord)
      : 'try-again',
    answer.problems
  );
}

/** What the details screen shows and sends back. */
export const DETAIL_NAMES = [
  'title',
  'summary',
  'language',
  'timezone',
  'subject',
  'purpose',
  'learnerAge',
  'ageFrom',
  'ageTo',
  'teachingKind',
  'teacherContact',
  'facts',
  'rules',
] as const satisfies readonly (keyof CourseDetails)[];
export type Details = Pick<CourseDetails, (typeof DETAIL_NAMES)[number]>;
export const detailsOf = (course: Course): Details =>
  Object.fromEntries(
    DETAIL_NAMES.map((name) => [name, course[name]])
  ) as unknown as Details;

/** Only fields the screens change: never the state, the seller or an id. */
function detailsIn(value: unknown): Partial<Details> | null {
  if (!isRecord(value)) return null;
  return Object.keys(value).every((name) =>
    (DETAIL_NAMES as readonly string[]).includes(name)
  )
    ? (value as Partial<Details>)
    : null;
}

export const courseActions = {
  async createCourse(asker: Asker, input: NewCourse) {
    const details = detailsIn(input);
    if (!details || !isText(details.title)) return no('bad-value');
    const answer = await asker.courses.create(
      details as NewCourse,
      asker.userId
    );
    return answer.ok
      ? { ok: true as const, id: answer.course.id }
      : no(answer.reason as CourseRefusalWord, answer.problems);
  },

  /** `seen` is what the screen showed of the same fields. */
  async saveCourse(
    asker: Asker,
    courseId: string,
    changes: Partial<Details>,
    seen: Partial<Details>
  ) {
    const next = detailsIn(changes);
    const had = detailsIn(seen);
    if (!isText(courseId) || !next || !had) return no('bad-value');
    const answer = await asker.courses.saveDetails(courseId, next, had);
    if (!answer.ok && answer.reason !== 'changed')
      return no(answer.reason as CourseRefusalWord, answer.problems);
    const course = await asker.courses.course(courseId);
    if (!course) return no('gone');
    const now = { details: detailsOf(course), rev: course.draftRev };
    return answer.ok
      ? { ok: true as const, ...now }
      : {
          ok: false as const,
          reason: 'changed' as const,
          message: COURSE_WORDS.refused.changed,
          ...now,
        };
  },

  async removeCourse(
    { courses }: Asker,
    courseId: string,
    anyoneIn: (courseId: string) => Promise<boolean>
  ) {
    if (!isText(courseId)) return no('bad-value');
    const answer = await courses.remove(courseId, anyoneIn);
    return answer.ok
      ? { ok: true as const }
      : no(answer.reason as CourseRefusalWord);
  },

  /** Null draft: nothing changed since `seen`. */
  async readOutline(asker: Asker, courseId: string, seen: number | null) {
    if (!isText(courseId)) return no('bad-value');
    const course = await asker.courses.course(courseId);
    if (!course) return no('gone');
    if (course.draftRev === seen) return { ok: true as const, draft: null };
    return { ok: true as const, draft: await draftOf(asker, courseId) };
  },

  async addLessons(
    asker: Asker,
    courseId: string,
    trees: readonly NewTree[],
    to: Place,
    rev: number
  ) {
    if (
      !isText(courseId) ||
      !Array.isArray(trees) ||
      !trees.every((one) => isTree(one)) ||
      !isPlace(to) ||
      !isRev(rev)
    )
      return no('bad-value');
    const answer = await asker.courses.addItems(courseId, trees, to, rev);
    return answer.ok
      ? { ok: true as const, ids: answer.ids }
      : refusal(asker, courseId, answer, rev);
  },

  /** Answers the whole outline: a copy has as many new lines as it needs. */
  async copyLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    title: string,
    rev: number
  ) {
    if (!isText(courseId) || !isText(itemId) || !isText(title) || !isRev(rev))
      return no('bad-value');
    if ((await asker.courses.item(itemId))?.courseId !== courseId)
      return no('gone');
    const answer = await asker.courses.copyItem(itemId, rev, title);
    if (!answer.ok) return refusal(asker, courseId, answer, rev);
    const draft = await draftOf(asker, courseId);
    return draft ? { ok: true as const, id: answer.id, draft } : no('gone');
  },

  async saveLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    changes: { title?: string; rules?: ItemRules },
    rev: number
  ) {
    if (
      !isText(courseId) ||
      !isText(itemId) ||
      !isRecord(changes) ||
      !Object.keys(changes).every(
        (one) => one === 'title' || one === 'rules'
      ) ||
      (changes.title !== undefined && !isText(changes.title)) ||
      !isRev(rev)
    )
      return no('bad-value');
    const answer = await asker.courses.saveItem(itemId, changes, rev);
    return answer.ok
      ? { ok: true as const, rev: answer.rev }
      : refusal(asker, courseId, answer, null);
  },

  async moveLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    to: Place,
    rev: number
  ) {
    if (!isText(courseId) || !isText(itemId) || !isPlace(to) || !isRev(rev))
      return no('bad-value');
    const answer = await asker.courses.moveItem(itemId, to, rev);
    return answer.ok
      ? { ok: true as const }
      : refusal(asker, courseId, answer, rev);
  },

  async removeLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    rev: number
  ) {
    if (!isText(courseId) || !isText(itemId) || !isRev(rev))
      return no('bad-value');
    const answer = await asker.courses.removeItem(itemId, rev);
    return answer.ok
      ? { ok: true as const }
      : refusal(asker, courseId, answer, rev);
  },

  /**
   * Puts one back with all that went with it: where it was when `to` says
   * so and there's still room for it, else at the end of its section.
   */
  async putBackLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    to: Place | null,
    rev: number
  ) {
    if (
      !isText(courseId) ||
      !isText(itemId) ||
      (to !== null && !isPlace(to)) ||
      !isRev(rev)
    )
      return no('bad-value');
    const answer = await asker.courses.putBackItem(itemId, rev);
    if (!answer.ok) return refusal(asker, courseId, answer, rev);
    // Back at the end is back: a place that's gone is no failure.
    if (to) await asker.courses.moveItem(itemId, to, rev + 1);
    const draft = await draftOf(asker, courseId);
    return draft ? { ok: true as const, draft } : no('gone');
  },

  /** What was taken out: only what a press took, not all inside it. */
  async removedLessons({ courses }: Asker, courseId: string) {
    if (!isText(courseId)) return no('bad-value');
    const gone = await courses.removedItems(courseId);
    const ids = new Set(gone.map((one) => one.id));
    return {
      ok: true as const,
      items: gone
        .filter((one) => one.parent === null || !ids.has(one.parent))
        .map(({ id, kind, title, updatedAt }) => ({
          id,
          kind,
          title,
          at: updatedAt,
          inside: gone.filter((other) => other.parent === id).length,
        })),
    };
  },

  async saveLessonRules(
    asker: Asker,
    courseId: string,
    rules: Record<string, ItemRules>,
    rev: number
  ) {
    if (!isText(courseId) || !isRecord(rules) || !isRev(rev))
      return no('bad-value');
    const answer = await asker.courses.saveRules(courseId, rules, rev);
    return answer.ok
      ? { ok: true as const }
      : refusal(asker, courseId, answer, rev);
  },

  /**
   * Puts files that just arrived into a lesson: what is watched at its top,
   * the rest at its end. A file that's in it already is left, so the same
   * press twice adds nothing, and a teammate writing in it loses nothing.
   */
  async fillLesson(
    asker: Asker,
    courseId: string,
    itemId: string,
    files: readonly { kind: MediaKind; media: string }[]
  ) {
    if (
      !isText(courseId) ||
      !isText(itemId) ||
      !Array.isArray(files) ||
      !files.length ||
      files.length > 50 ||
      !files.every(
        (one) =>
          isRecord(one) &&
          isText(one.media) &&
          (MEDIA_KINDS as readonly unknown[]).includes(one.kind)
      )
    )
      return no('bad-value');
    for (let tries = 0; tries < 5; tries++) {
      const item = await asker.courses.item(itemId);
      if (!item || item.deletedAt || item.courseId !== courseId)
        return no('gone');
      const { blocks } = item.body;
      const more = files.filter(
        ({ media }) =>
          !blocks.some((one) => 'media' in one && one.media === media)
      );
      if (!more.length) return { ok: true as const };
      const made = more.map(({ kind, media }): Block =>
        kind === 'picture'
          ? { id: newId(), type: kind, media, alt: '' }
          : { id: newId(), type: kind, media }
      );
      const watched = (one: Block) =>
        one.type === 'video' || one.type === 'audio';
      const top = blocks.filter(watched).length
        ? blocks.findLastIndex(watched) + 1
        : 0;
      const answer = await asker.courses.saveItem(
        itemId,
        {
          body: {
            ...item.body,
            blocks: [
              ...blocks.slice(0, top),
              ...made.filter(watched),
              ...blocks.slice(top),
              ...made.filter((one) => !watched(one)),
            ],
          },
        },
        item.rev
      );
      if (answer.ok) return { ok: true as const };
      if (answer.reason !== 'changed')
        return no(answer.reason, answer.problems);
    }
    return no('try-again');
  },
} satisfies Record<
  keyof typeof COURSE_ACTIONS,
  (asker: Asker, ...input: never[]) => Promise<unknown>
>;

/**
 * Runs one for a screen: with courses switched off nothing happens, and a
 * database that doesn't answer is a sentence with Try again, not an error
 * page. `asker` is null where courses are off.
 */
export async function answered<Answer>(
  asker: Asker | null,
  name: string,
  run: (asker: Asker) => Promise<Answer>
): Promise<Answer | No> {
  if (!asker) return no('off');
  try {
    return await run(asker);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'A course action failed',
        action: name,
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
    return no('try-again');
  }
}
