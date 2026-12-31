'use server';

import {
  answered,
  type Asker,
  courseActions,
  no,
} from '@/lib/courses/builder/actions';
import { courseStore } from '@/lib/courses/content-store';
import { learningDb } from '@/lib/courses/learning-db';
import { learningStore } from '@/lib/courses/learning-store';
import { coursesOn, sellingVisible } from '@/lib/selling/switches';
import { databases, type SiteAccess, siteAction } from '@/lib/sites';

/*
 * The course screens' actions. Server actions, so only a person's cookie
 * session reaches them: an AI agent's token works only at /mcp, which has no
 * tool for these. Each asks for its row of docs/ROLES.md with Buildbase on
 * every call (COURSE_ACTIONS), then for the switch, then does the work in
 * src/lib/courses/builder/actions.ts, whose answers are plain data with the
 * words to show. None draws the screen again: with a thousand lessons, that
 * is far more than the change.
 */

/** Null where courses are off: nothing is read or written. */
async function asker({ site, userId }: SiteAccess): Promise<Asker | null> {
  if (!coursesOn(process.env) || !sellingVisible(site, process.env))
    return null;
  const { DB } = await databases();
  return {
    courses: courseStore(DB, { workspaceId: site.workspaceId }),
    userId,
  };
}

const HOW = {
  workspace: (workspaceId: string) => workspaceId,
  refused: (message: string) => ({
    ...no('try-again'),
    reason: 'not-allowed',
    message,
  }),
};
/** One that only reads isn't counted as a save. */
const READS = { ...HOW, limited: false } as const;

type Actions = typeof courseActions;
type Input<Name extends keyof Actions> =
  Parameters<Actions[Name]> extends [Asker, ...infer Rest] ? Rest : never;

const run =
  <Name extends keyof Actions>(name: Name) =>
  async (access: SiteAccess, workspaceId: string, ...input: Input<Name>) =>
    answered(
      await asker(access),
      name,
      (who) =>
        (
          courseActions[name] as unknown as (
            who: Asker,
            ...input: Input<Name>
          ) => ReturnType<Actions[Name]>
        )(who, ...input) as Promise<Awaited<ReturnType<Actions[Name]>>>
    );

export const createCourse = siteAction('edit', HOW, run('createCourse'));
export const saveCourse = siteAction('edit', HOW, run('saveCourse'));
export const readOutline = siteAction('view', READS, run('readOutline'));
export const addLessons = siteAction('edit', HOW, run('addLessons'));
export const copyLesson = siteAction('edit', HOW, run('copyLesson'));
export const saveLesson = siteAction('edit', HOW, run('saveLesson'));
export const moveLesson = siteAction('edit', HOW, run('moveLesson'));
export const removeLesson = siteAction('edit', HOW, run('removeLesson'));
export const putBackLesson = siteAction('edit', HOW, run('putBackLesson'));
export const removedLessons = siteAction('view', READS, run('removedLessons'));
export const saveLessonRules = siteAction('edit', HOW, run('saveLessonRules'));

/**
 * Refused while anyone may come in, asked of the learners' database: with no
 * answer from it, the course stays.
 */
export const removeCourse = siteAction(
  'publish',
  HOW,
  async (access: SiteAccess, workspaceId: string, courseId: string) =>
    answered(await asker(access), 'removeCourse', async (who) => {
      const { sellerRef } = access.site;
      if (!sellerRef) return no('gone');
      const learners = learningStore(learningDb(await databases()), {
        sellerId: sellerRef,
      });
      return courseActions.removeCourse(who, courseId, (id) =>
        learners.anyoneIn(id)
      );
    })
);
