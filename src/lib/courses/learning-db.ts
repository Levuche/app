/*
 * The one door to the learners' database (LEARNING_DB, migrations-learning/):
 * who has a course and what they have done. A database of its own, so no
 * statement and no batch names one of its tables with one of the other's
 * (docs/DATABASE.md, "Two databases"); selling-db.test.ts reads every SQL
 * text for it. No imports with code in them: both Workers share it.
 */
import type { D1Database } from '@cloudflare/workers-types';

/** A Worker's env. The binding is missing until a deploy has made it. */
export interface LearningEnv {
  LEARNING_DB?: D1Database;
}

/** Nobody can say now who has what. Say "try again", never "not yours". */
export class LearningDown extends Error {
  constructor(why: string, options?: ErrorOptions) {
    super(why, options);
    this.name = 'LearningDown';
  }
}

/**
 * The learners' database. All code reaches it through here and calls what
 * it answers `learning`. Throws LearningDown while the Worker has none: in a
 * preview, or between a deploy's first steps.
 */
export function learningDb(env: LearningEnv): D1Database {
  if (!env.LEARNING_DB)
    throw new LearningDown(
      'LEARNING_DB is not bound (scripts/learning-database.mjs)'
    );
  return env.LEARNING_DB;
}

/** Every table in it. */
export const LEARNING_TABLES: readonly string[] = [
  'learners',
  'learner_identities',
  'enrolments',
  'course_access',
  'access_holds',
  'course_exceptions',
  'item_progress',
  'play_progress',
  'learning_events',
  'attempts',
  'attempt_answers',
  'certificates',
  'course_sends',
  'play_sessions',
  'video_use_months',
  'video_use_warnings',
];

export type OrTryAgain<T> =
  { ok: true; value: T } | { ok: false; reason: 'try-again' };

/**
 * What `work` answers, or `try-again` when the database can't be asked:
 * the binding is missing, or D1 itself says no. For a page and a route,
 * which then say so; anything else that goes wrong is thrown on.
 */
export async function orTryAgain<T>(
  work: () => Promise<T>
): Promise<OrTryAgain<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (!isDown(error)) throw error;
    console.error(
      JSON.stringify({
        message: 'The learners’ database could not be asked',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return { ok: false, reason: 'try-again' };
  }
}

/** D1's own refusals. A broken rule of ours (a constraint) isn't one. */
function isDown(error: unknown): boolean {
  if (error instanceof LearningDown) return true;
  const said = error instanceof Error ? error.message : '';
  return /^D1_(EXEC_)?ERROR/.test(said) && !/constraint|syntax/i.test(said);
}
