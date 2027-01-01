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
/** The page's id, which the guard read, then what the action takes. */
type Input<Name extends keyof Actions> =
  Parameters<Actions[Name]> extends [Asker, ...infer Rest]
    ? [workspaceId: string, ...Rest]
    : never;

export const createCourse = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'createCourse'>) =>
    answered(await asker(access), 'createCourse', (who) =>
      courseActions.createCourse(who, ...input)
    )
);
export const saveCourse = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'saveCourse'>) =>
    answered(await asker(access), 'saveCourse', (who) =>
      courseActions.saveCourse(who, ...input)
    )
);
export const readOutline = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'readOutline'>) =>
    answered(await asker(access), 'readOutline', (who) =>
      courseActions.readOutline(who, ...input)
    )
);
export const addLessons = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'addLessons'>) =>
    answered(await asker(access), 'addLessons', (who) =>
      courseActions.addLessons(who, ...input)
    )
);
export const copyLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'copyLesson'>) =>
    answered(await asker(access), 'copyLesson', (who) =>
      courseActions.copyLesson(who, ...input)
    )
);
export const saveLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'saveLesson'>) =>
    answered(await asker(access), 'saveLesson', (who) =>
      courseActions.saveLesson(who, ...input)
    )
);
export const moveLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'moveLesson'>) =>
    answered(await asker(access), 'moveLesson', (who) =>
      courseActions.moveLesson(who, ...input)
    )
);
export const removeLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'removeLesson'>) =>
    answered(await asker(access), 'removeLesson', (who) =>
      courseActions.removeLesson(who, ...input)
    )
);
export const putBackLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'putBackLesson'>) =>
    answered(await asker(access), 'putBackLesson', (who) =>
      courseActions.putBackLesson(who, ...input)
    )
);
export const removedLessons = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'removedLessons'>) =>
    answered(await asker(access), 'removedLessons', (who) =>
      courseActions.removedLessons(who, ...input)
    )
);
export const saveLessonRules = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'saveLessonRules'>) =>
    answered(await asker(access), 'saveLessonRules', (who) =>
      courseActions.saveLessonRules(who, ...input)
    )
);
export const fillLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'fillLesson'>) =>
    answered(await asker(access), 'fillLesson', (who) =>
      courseActions.fillLesson(who, ...input)
    )
);
export const readLesson = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'readLesson'>) =>
    answered(await asker(access), 'readLesson', (who) =>
      courseActions.readLesson(who, ...input)
    )
);
export const writeLesson = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'writeLesson'>) =>
    answered(await asker(access), 'writeLesson', (who) =>
      courseActions.writeLesson(who, ...input)
    )
);
export const lessonVersions = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'lessonVersions'>) =>
    answered(await asker(access), 'lessonVersions', (who) =>
      courseActions.lessonVersions(who, ...input)
    )
);
export const readVersion = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'readVersion'>) =>
    answered(await asker(access), 'readVersion', (who) =>
      courseActions.readVersion(who, ...input)
    )
);
export const putBackVersion = siteAction(
  'edit',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'putBackVersion'>) =>
    answered(await asker(access), 'putBackVersion', (who) =>
      courseActions.putBackVersion(who, ...input)
    )
);
export const checkCourse = siteAction(
  'view',
  READS,
  async (access: SiteAccess, ...[, ...input]: Input<'checkCourse'>) =>
    answered(await asker(access), 'checkCourse', (who) =>
      courseActions.checkCourse(who, ...input)
    )
);
export const publishCourse = siteAction(
  'publish',
  HOW,
  async (access: SiteAccess, ...[, ...input]: Input<'publishCourse'>) =>
    answered(await asker(access), 'publishCourse', (who) =>
      courseActions.publishCourse(who, ...input)
    )
);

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
