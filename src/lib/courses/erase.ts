/*
 * Forgetting a learner (docs/COURSES.md, "Erasing"). Buildbase names the
 * orders a person BOUGHT. Someone who bought for themselves is forgotten
 * whole at that seller: progress, answers, certificates and their names. A
 * gift's giver isn't the one who learns, so only the tie to them goes.
 *
 * Each step can run twice: a run that stopped halfway is done again. The
 * two databases are never named in one batch.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { learningDb, type LearningEnv } from './learning-db.ts';
import { mediaJobs } from './media-store.ts';

export interface CoursesEnv extends LearningEnv {
  DB: D1Database;
}

/** Someone else learns by these: the buyer only paid. */
const FOR_OTHERS = `('gift', 'seat')`;
/** Learners in one batch. */
const AT_ONCE = 25;

/** Forgets what courses keep about the buyers of these orders. */
export async function eraseCourseOrders(
  env: CoursesEnv,
  orderIds: readonly string[]
): Promise<void> {
  const learning = learningDb(env);
  const orders = JSON.stringify(orderIds);
  const theirs = 'order_id IN (SELECT value FROM json_each(?1))';
  const { results } = await learning
    .prepare(
      `SELECT learner_id AS id FROM course_access
       WHERE ${theirs} AND source NOT IN ${FOR_OTHERS}
       UNION
       SELECT i.learner_id FROM learner_identities i
       WHERE i.kind = 'order' AND i.value_key IN (SELECT value FROM json_each(?1))
         AND NOT EXISTS (SELECT 1 FROM course_access a
           WHERE a.order_id = i.value_key AND a.source IN ${FOR_OTHERS}
             AND a.learner_id = i.learner_id)`
    )
    .bind(orders)
    .all<{ id: string }>();
  await eraseLearners(
    env,
    results.map((one) => one.id)
  );
  // Last: until the buyers are gone, these rows say whose the orders were.
  await learning.batch([
    learning
      .prepare(
        `UPDATE course_access SET order_id = NULL, note = NULL, given_by = NULL
         WHERE ${theirs} AND source IN ${FOR_OTHERS}`
      )
      .bind(orders),
    learning
      .prepare(
        `DELETE FROM learner_identities WHERE kind = 'order'
         AND value_key IN (SELECT value FROM json_each(?1))`
      )
      .bind(orders),
  ]);
}

/**
 * Forgets these learners whole, with their children's places and the
 * records once joined into theirs. Also what "Delete my learning data" on a
 * learner's own page does: someone given a course bought nothing, so
 * Buildbase never names them.
 */
export async function eraseLearners(
  env: CoursesEnv,
  learnerIds: readonly string[]
): Promise<void> {
  const learning = learningDb(env);
  for (let i = 0; i < learnerIds.length; i += AT_ONCE) {
    const people = await everyoneOf(learning, learnerIds.slice(i, i + AT_ONCE));
    if (!people.length) continue;
    const list = JSON.stringify(people);
    const who = 'learner_id IN (SELECT value FROM json_each(?1))';
    const passes = `enrolment_id IN (SELECT id FROM enrolments WHERE ${who})`;
    const ways = `access_id IN (SELECT id FROM course_access WHERE ${who})`;
    // Files in replies to them, in the other database and first: if this
    // stops halfway, their tries still say which.
    const { results: tries } = await learning
      .prepare(
        `SELECT id FROM attempts WHERE ${passes} AND feedback_json IS NOT NULL`
      )
      .bind(list)
      .all<{ id: string }>();
    if (tries.length)
      await mediaJobs(env.DB).freeAttempts(tries.map((one) => one.id));
    await learning.batch(
      [
        `DELETE FROM certificates WHERE ${passes}`,
        // Their answers go with them.
        `DELETE FROM attempts WHERE ${passes}`,
        `DELETE FROM course_exceptions WHERE ${passes}`,
        `DELETE FROM item_progress WHERE ${passes}`,
        `DELETE FROM play_progress WHERE ${passes}`,
        `DELETE FROM learning_events WHERE ${passes}`,
        `DELETE FROM learning_events WHERE ${ways}`,
        `DELETE FROM course_sends WHERE ${passes}`,
        `DELETE FROM play_sessions WHERE ${passes}`,
        `DELETE FROM access_holds WHERE ${ways}`,
        `DELETE FROM enrolments WHERE ${who}`,
        `DELETE FROM course_access WHERE ${who}`,
        `DELETE FROM learner_identities WHERE ${who}`,
        // In one statement, so a parent and a child leave together.
        `DELETE FROM learners WHERE id IN (SELECT value FROM json_each(?1))`,
      ].map((sql) => learning.prepare(sql).bind(list))
    );
  }
}

/** These learners, who they were joined into or from, and their children. */
async function everyoneOf(
  learning: D1Database,
  ids: readonly string[]
): Promise<string[]> {
  const { results } = await learning
    .prepare(
      `WITH RECURSIVE who (id) AS (
         SELECT coalesce(l.merged_into, l.id) FROM learners l
           WHERE l.id IN (SELECT value FROM json_each(?1))
         UNION SELECT l.id FROM who JOIN learners l ON l.managed_by = who.id
         UNION SELECT l.id FROM who JOIN learners l ON l.merged_into = who.id)
       SELECT id FROM who`
    )
    .bind(JSON.stringify(ids))
    .all<{ id: string }>();
  return results.map((one) => one.id);
}

/** Every learner of these sellers: their page is removed for good. */
export async function eraseSellers(
  env: CoursesEnv,
  sellerIds: readonly string[]
): Promise<void> {
  const learning = learningDb(env);
  const sellers = JSON.stringify(sellerIds);
  for (;;) {
    const { results } = await learning
      .prepare(
        `SELECT id FROM learners
         WHERE seller_id IN (SELECT value FROM json_each(?1)) LIMIT 200`
      )
      .bind(sellers)
      .all<{ id: string }>();
    if (!results.length) return;
    await eraseLearners(
      env,
      results.map((one) => one.id)
    );
  }
}

/** Which of these pages have a course somebody may still enter. */
export async function sitesWithPeople(
  env: LearningEnv,
  siteCourses: readonly { siteId: string; courseId: string }[],
  now: string
): Promise<Set<string>> {
  if (!siteCourses.length) return new Set();
  const { results } = await learningDb(env)
    .prepare(
      `SELECT DISTINCT j.value ->> 'siteId' AS siteId FROM json_each(?1) j
       WHERE EXISTS (SELECT 1 FROM course_access a
         WHERE a.course_id = j.value ->> 'courseId' AND a.revoked_at IS NULL
           AND (a.ends_at IS NULL OR a.ends_at > ?2))`
    )
    .bind(JSON.stringify(siteCourses), now)
    .all<{ siteId: string }>();
  return new Set(results.map((one) => one.siteId));
}
