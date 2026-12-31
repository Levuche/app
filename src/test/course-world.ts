/*
 * A page that sells, both databases and the course stores, for the tests of
 * src/lib/courses/. Everything here is made up. Time is a hand the test
 * moves: `at(day(3))`.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import {
  type Course,
  courseStore,
  type NewCourse,
  type NewItem,
} from '../lib/courses/content-store.ts';
import { courseReader } from '../lib/courses/course-reader.ts';
import { learningJobs } from '../lib/courses/learning-jobs.ts';
import {
  type GrantRead,
  learningStore,
} from '../lib/courses/learning-store.ts';
import { mediaJobs, mediaStore } from '../lib/courses/media-store.ts';
import { saleStore } from '../lib/courses/sale-store.ts';
import { recount, standingOf } from '../lib/courses/standing.ts';
import type { Body, ItemKind, Opens, Terms } from '../lib/courses/words.ts';
import { siteStore } from '../lib/db.ts';
import { setSeller } from '../lib/selling/switches.ts';
import { day } from './course-days.ts';
import { migratedD1 } from './d1.ts';
import { groupedD1 } from './selling-groups.ts';

export { day };

export const TERMS: Terms = {
  access: { t: 'no_end' },
  includes: [],
  refund: [{ t: 'any_reason_days', days: 30, from: 'bought' }],
};
export const ALL: Opens = { t: 'all', items: [], schedule: 'follow' };

export const NEW_COURSE: NewCourse = {
  title: 'A made-up course',
  language: 'en',
  timezone: 'UTC',
  subject: 'other',
  purpose: 'hobby',
  learnerAge: 'adults',
  teachingKind: 'recorded',
  teacherContact: 'none',
};

/** The least each kind needs to be published. */
export const bodyFor = (kind: ItemKind): Body | undefined =>
  kind === 'section'
    ? undefined
    : kind === 'quiz'
      ? {
          blocks: [],
          questions: [
            {
              id: 'q1',
              type: 'true_false',
              text: 'Is this made up?',
              right: true,
              points: 1,
            },
          ],
          quiz: {
            pass_mark_percent: 50,
            show_answers: 'after_sending',
            shuffle: false,
          },
        }
      : {
          blocks: [{ id: 'b1', type: 'text', text: 'Made-up words.' }],
          questions: [],
        };

type Env = { DB: D1Database; LEARNING_DB: D1Database };

export async function courseWorld() {
  const dir = mkdtempSync(join(tmpdir(), 'levuche-courses-'));
  migratedD1(dir);
  const proxy = await getPlatformProxy<Env>({
    persist: { path: join(dir, 'v3') },
  });
  const env: Env = {
    // Two real databases, and a statement or batch over both groups of the
    // first is refused too.
    DB: groupedD1(proxy.env.DB),
    LEARNING_DB: proxy.env.LEARNING_DB,
  };
  let hand = day(0);
  const clock = () => new Date(hand);
  let made = 0;

  /** A page of its own, with someone who sells there. */
  async function shop(name = `shop${(made += 1)}`) {
    const workspaceId = `ws-${name}`;
    const sellerId = `seller-${name}`;
    const site = await siteStore(env.DB, { workspaceId }).create(
      `made-up-${name}`
    );
    if (!site) throw new Error('No site');
    await setSeller(env.DB, site.id, sellerId);
    const courses = courseStore(env.DB, { workspaceId }, clock);
    const sales = saleStore(env.DB, { workspaceId }, clock);
    const media = mediaStore(env.DB, { workspaceId }, clock);
    const learners = learningStore(env.LEARNING_DB, { sellerId }, clock);
    const reader = courseReader(env.DB);

    /** What must have worked, or the test's own setup is wrong. */
    const good = <T extends { ok: boolean }>(answer: T) => {
      if (!answer.ok) throw new Error(JSON.stringify(answer));
      return answer as Extract<T, { ok: true }>;
    };
    const rev = async (courseId: string) =>
      (await courses.course(courseId))!.draftRev;
    const add = async (
      courseId: string,
      input: Partial<NewItem> & { title: string }
    ) => {
      const kind = input.kind ?? 'lesson';
      return good(
        await courses.addItem(
          courseId,
          { body: bodyFor(kind), ...input, kind },
          await rev(courseId)
        )
      ).id;
    };
    const publish = async (
      courseId: string,
      more: { oldBuyers?: 'keep' | 'take' } = {}
    ) =>
      good(
        await courses.publish(courseId, {
          by: 'user-1',
          draftRev: await rev(courseId),
          ...more,
        })
      );
    const offer = async (
      courseId: string,
      name: string,
      opens: Opens = ALL,
      terms: Terms = TERMS
    ) => good(await sales.addOffer(courseId, { name, opens, terms })).id;
    /** A published course of plain lessons, with one tier for all of it. */
    const course = async (
      titles: readonly string[],
      more: Partial<NewCourse> = {}
    ) => {
      const { id } = good(
        await courses.create({ ...NEW_COURSE, ...more }, 'user-1')
      ).course;
      const items: Record<string, string> = {};
      for (const title of titles) items[title] = await add(id, { title });
      const all = await offer(id, 'Everything');
      await publish(id);
      const [run] = await sales.runs(id);
      return { id, items, all, runId: run.id };
    };

    let grants = 0;
    /** What Buildbase says of a purchase, as writeGrant takes it. */
    const grant = (
      of: { id: string; runId: string },
      offerId: string | null,
      more: Partial<GrantRead> = {}
    ): GrantRead => {
      grants += 1;
      const sourceId = more.sourceId ?? `${name}-grant-${grants}`;
      return {
        siteId: site.id,
        courseId: of.id,
        runId: of.runId,
        source: 'order',
        orderId: `order-of-${sourceId}`,
        offerId,
        termsRev: 1,
        opens: ALL,
        terms: TERMS,
        boughtAt: day(0),
        revoked: null,
        late: false,
        dispute: false,
        readAt: hand,
        timezone: 'UTC',
        ...more,
        sourceId,
      };
    };
    /** Buys: the learner of the order, or the one given, and their pass. */
    const buy = async (
      of: { id: string; runId: string },
      offerId: string | null,
      more: Partial<GrantRead> & { learnerId?: string } = {}
    ) => {
      const { learnerId: known, ...said } = more;
      const read = grant(of, offerId, said);
      const learnerId = known ?? (await learners.forOrder(read.orderId!));
      const { accessId } = await learners.writeGrant(read, learnerId);
      const pass = await learners.currentPass(learnerId, of.runId);
      return { learnerId, accessId, passId: pass!.id, grant: read };
    };
    /** Where they stand now, by the hand's time. */
    const stands = async (courseId: string, learnerId: string) =>
      standingOf(learners, (await reader.live(courseId))!, learnerId, hand);
    /** Counts again, as after anything is done. */
    const count = async (courseId: string, learnerId: string) =>
      recount(learners, (await reader.live(courseId))!, learnerId, hand);
    const mayOpen = async (
      courseId: string,
      learnerId: string,
      itemId: string
    ) =>
      (await stands(courseId, learnerId)).inside?.itemOpen(itemId).open ??
      false;

    return {
      siteId: site.id,
      workspaceId,
      sellerId,
      courses,
      sales,
      media,
      learners,
      reader,
      good,
      rev,
      add,
      publish,
      offer,
      course,
      grant,
      buy,
      stands,
      count,
      mayOpen,
    };
  }

  return {
    env,
    shop,
    jobs: learningJobs(env.LEARNING_DB, clock),
    mediaJobs: mediaJobs(env.DB, clock),
    /** Moves the hand. */
    at(moment: string) {
      hand = moment;
    },
    now: () => hand,
    /** Reads one database as it is, for what no store shows. */
    all: async <T = Record<string, unknown>>(
      db: keyof Env,
      sql: string,
      ...values: unknown[]
    ): Promise<T[]> =>
      (
        await proxy.env[db]
          .prepare(sql)
          .bind(...values)
          .all<T>()
      ).results,
    async close() {
      await proxy.dispose();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
export type CourseWorld = Awaited<ReturnType<typeof courseWorld>>;
export type Shop = Awaited<ReturnType<CourseWorld['shop']>>;
export type { Course };
