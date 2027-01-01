import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy } from 'wrangler';
import { type CourseBucket } from '../src/lib/courses/file-check.ts';
import { courseStore } from '../src/lib/courses/content-store.ts';
import { learningStore } from '../src/lib/courses/learning-store.ts';
import {
  courseFileKey,
  mediaJobs,
  mediaStore,
} from '../src/lib/courses/media-store.ts';
import type { Pass } from '../src/lib/courses/player/pass.ts';
import { playerAddress } from '../src/lib/courses/player/address.ts';
import { saleStore } from '../src/lib/courses/sale-store.ts';
import type { Opens, Terms } from '../src/lib/courses/words.ts';
import { patientD1 } from './patient-d1.mjs';

/*
 * A published course with one sound lesson, and somebody who has it, made
 * with the course stores on the database and the bucket the app and the
 * sites Worker share (e2e/database.ts). Everything is made up.
 */
type Env = {
  DB: D1Database;
  LEARNING_DB: D1Database;
  FILES: CourseBucket;
};

/** As in playwright.config.ts: the sites Worker opens what this seals. */
export const COURSE_SECRET = 'e2e-not-a-secret-e2e-not-a-secret';
export const PLAYER = 'http://localhost:3102/play';

/** A quiet tone: eight thousand samples a second, one byte each. */
function tone(seconds: number): Uint8Array {
  const samples = seconds * 8000;
  const file = new Uint8Array(44 + samples);
  const view = new DataView(file.buffer);
  const text = (at: number, words: string) =>
    file.set(new TextEncoder().encode(words), at);
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  for (let at = 0; at < samples; at++)
    file[44 + at] = 128 + Math.round(8 * Math.sin(at / 4));
  return file;
}

const VTT = 'WEBVTT\n\n00:00.000 --> 00:50.000\nMade-up words.\n';

export async function soundLesson(
  workspaceId: string,
  siteId: string,
  sellerId: string,
  { seconds = 60, persist }: { seconds?: number; persist?: string } = {}
) {
  const proxy = await getPlatformProxy<Env>(
    persist ? { persist: { path: persist } } : {}
  );
  try {
    const { FILES } = proxy.env;
    const DB = patientD1(proxy.env.DB) as D1Database;
    const LEARNING = patientD1(proxy.env.LEARNING_DB) as D1Database;
    const by = 'made-up-teacher';
    const courses = courseStore(DB, { workspaceId });
    const sales = saleStore(DB, { workspaceId });
    const files = mediaStore(DB, { workspaceId });
    const good = <T extends { ok: boolean }>(answer: T) => {
      if (!answer.ok) throw new Error(JSON.stringify(answer));
      return answer as Extract<T, { ok: true }>;
    };

    const media = await files.add({
      ...{ kind: 'audio', store: 'r2', storeKey: crypto.randomUUID() },
      ...{ fileName: 'made-up.wav', mime: 'audio/wav', by },
    });
    if (!media) throw new Error('Nobody sells on this page');
    await FILES.put(courseFileKey(media), tone(seconds));
    await mediaJobs(DB).update(media, {
      ...{ state: 'ready', check: 'clear', seconds },
    });
    const storeKey = `course-files/${media}/words`;
    await FILES.put(storeKey, new TextEncoder().encode(VTT));
    good(
      await files.saveTrack(media, {
        ...{ id: crypto.randomUUID(), kind: 'captions', language: 'en' },
        ...{ source: 'automatic', storeKey, isDefault: true },
      })
    );

    const { course } = good(
      await courses.create(
        {
          ...{ title: 'Made-up knots', language: 'en', timezone: 'UTC' },
          ...{ subject: 'other', purpose: 'hobby', learnerAge: 'adults' },
          ...{ teachingKind: 'recorded', teacherContact: 'none' },
        },
        by
      )
    );
    const rev = async () => (await courses.course(course.id))!.draftRev;
    const item = good(
      await courses.addItem(
        course.id,
        {
          kind: 'lesson',
          title: 'The first knot',
          body: { blocks: [{ id: 'b1', type: 'audio', media }], questions: [] },
          rules: {
            ...{ availability: [], required: true, preview: false },
            completion: { t: 'watched', percent: 90 },
          },
        },
        await rev()
      )
    ).id;
    const opens: Opens = { t: 'all', items: [], schedule: 'follow' };
    const terms: Terms = {
      access: { t: 'no_end' },
      includes: [],
      refund: [{ t: 'any_reason_days', days: 30, from: 'bought' }],
    };
    const offerId = good(
      await sales.addOffer(course.id, { name: 'All of it', opens, terms })
    ).id;
    good(await courses.publish(course.id, { by, draftRev: await rev() }));
    const [run] = await sales.runs(course.id);
    const version = await DB.prepare(
      'SELECT id FROM course_item_versions WHERE item_id = ?1'
    )
      .bind(item)
      .first<{ id: string }>();

    const learners = learningStore(LEARNING, { sellerId });
    const order = crypto.randomUUID();
    const learnerId = await learners.forOrder(order);
    await learners.writeGrant(
      {
        ...{ siteId, courseId: course.id, runId: run.id, offerId },
        ...{ source: 'order', sourceId: `grant-${order}`, orderId: order },
        ...{ termsRev: 1, opens, terms, revoked: null, late: false },
        ...{ dispute: false, timezone: 'UTC' },
        boughtAt: new Date(Date.now() - 60_000).toISOString(),
        readAt: new Date().toISOString(),
      },
      learnerId
    );
    const pass = await learners.currentPass(learnerId, run.id);
    if (!pass) throw new Error('Nobody has the course');

    /** What a lesson's page puts in its frame. */
    const address = (who: 'learner' | 'team', more: Partial<Pass> = {}) =>
      playerAddress({ COURSE_SECRET_1: COURSE_SECRET }, PLAYER, {
        who:
          who === 'team' ? { t: 'team' } : { t: 'learner', enrolment: pass.id },
        ...{ siteId, media, course: course.id, item, version: version!.id },
        ...{ sound: true, title: 'The first knot', accent: '#0f766e' },
        ...more,
      }).then((made) => made!);
    return { course: course.id, item, media, passId: pass.id, address };
  } finally {
    await proxy.dispose();
  }
}
