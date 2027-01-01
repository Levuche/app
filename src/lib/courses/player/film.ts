/*
 * May this watcher see this film now, and what does its player need? Asked
 * when the player opens and each time its video's address ends
 * (docs/COURSES.md, "The player"). While the learners' database can't be
 * asked, somebody whose lesson page just let them in goes on.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { mayPreview } from '../access.ts';
import {
  courseNow,
  courseReader,
  type ItemVersion,
  type LiveCourse,
} from '../course-reader.ts';
import { learningDb, type LearningEnv, orTryAgain } from '../learning-db.ts';
import {
  type FilmProgress,
  learningStore,
  type PlaySession,
} from '../learning-store.ts';
import {
  type Media,
  mediaJobs,
  mediaReady,
  type Track,
  tracksOf,
} from '../media-store.ts';
import { placesOf } from '../opens.ts';
import { completionOf } from '../progress.ts';
import { standingOf } from '../standing.ts';
import { furthestIn, startAt } from './claims.ts';
import type { Pass } from './pass.ts';

export type FilmEnv = LearningEnv & { DB: D1Database };

/** What the page sends back with everything it says: who and which film. */
export interface PlayKey {
  pass: Pass;
  /** Of a learner only. */
  learner: LearnerKey | null;
}
export interface LearnerKey {
  enrolment: string;
  sellerId: string;
  /** The film's length. */
  length: number | null;
  /** Watching so much of `films` makes the lesson done; null: another rule. */
  percent: number | null;
  /** Every film of the lesson, with its length. */
  films: [media: string, length: number | null][];
}

export interface Film {
  media: Media;
  tracks: Track[];
  key: PlayKey;
  startAt: number;
  /** No further than this until all was seen; null: anywhere. */
  holdAt: number | null;
  /** The lesson's page has it done already, or nothing is kept of it. */
  done: boolean;
}

/**
 * Why there is no film:
 * - `shut`: they may not open it (any more).
 * - `again`: the lesson's page must be opened again, as its pass is another.
 * - `not-here`: no such film, or not ready.
 */
export type NoFilm = 'shut' | 'again' | 'not-here';

const plays = (media: Media | undefined): media is Media =>
  media !== undefined &&
  (media.kind === 'video' || media.kind === 'audio') &&
  mediaReady(media);

export async function filmFor(
  env: FilmEnv,
  pass: Pass,
  now: Date
): Promise<{ ok: true; film: Film } | { ok: false; why: NoFilm }> {
  const no = (why: NoFilm) => ({ ok: false, why }) as const;
  if (pass.who.t === 'team') {
    const media = (await mediaJobs(env.DB).byId(pass.media)) ?? undefined;
    if (!plays(media) || media.siteId !== pass.siteId) return no('not-here');
    return {
      ok: true,
      film: {
        media,
        tracks: await tracksOf(env.DB, [media.id]),
        key: { pass, learner: null },
        startAt: 0,
        holdAt: null,
        done: true,
      },
    };
  }

  const { course, item, version: versionId } = pass;
  if (!course || !item || !versionId) return no('not-here');
  const reader = courseReader(env.DB);
  const [live, version, shown] = await Promise.all([
    reader.live(course),
    reader.version(versionId),
    reader.mediaOf(versionId),
  ]);
  if (
    !live ||
    live.course.siteId !== pass.siteId ||
    version?.itemId !== item ||
    version.courseId !== course
  )
    return no('not-here');
  const media = shown.find((one) => one.id === pass.media);
  const outline = live.release?.outline;

  if (pass.who.t === 'preview') {
    if (
      !outline ||
      !mayPreview(
        item,
        placesOf(outline.items),
        courseNow(live.course),
        now.toISOString()
      )
    )
      return no('shut');
    if (!plays(media)) return no('not-here');
    return {
      ok: true,
      film: {
        media,
        tracks: media.tracks,
        key: { pass, learner: null },
        startAt: 0,
        holdAt: null,
        done: true,
      },
    };
  }

  const where = await orTryAgain(() =>
    whereNow(
      env,
      live,
      pass,
      (pass.who as { enrolment: string }).enrolment,
      now
    )
  );
  if (where.ok && typeof where.value === 'string') return no(where.value);
  if (!plays(media)) return no('not-here');
  const known =
    where.ok && typeof where.value === 'object' ? where.value : null;
  const placed = outline?.items.find((one) => one.id === item);
  const rule =
    placed && outline ? completionOf(placed, outline.rules) : { t: 'unknown' };
  const learner: LearnerKey = {
    enrolment: known?.enrolment ?? pass.who.enrolment,
    sellerId: live.course.sellerId,
    length: media.seconds,
    percent: 'percent' in rule ? rule.percent : null,
    films: [...new Map(shown.map((one) => [one.id, one])).values()]
      .filter((one) => one.kind === 'video' || one.kind === 'audio')
      .map((one) => [one.id, one.seconds]),
  };
  const film = known?.films.find((one) => one.mediaId === media.id);
  const done = known?.done ?? false;
  return {
    ok: true,
    film: {
      media,
      tracks: media.tracks,
      key: { pass, learner },
      startAt: film ? startAt(film.position, media.seconds) : 0,
      holdAt:
        !done && known && mustNotSkip(version, media.id)
          ? heldAt(film, media.seconds)
          : null,
      done,
    },
  };
}

/** Where this learner is, or why they may not see it. */
async function whereNow(
  env: FilmEnv,
  live: LiveCourse,
  { item }: Pass,
  enrolmentId: string,
  now: Date
): Promise<
  | NoFilm
  | {
      enrolment: string;
      films: FilmProgress[];
      done: boolean;
    }
> {
  const store = learningStore(
    learningDb(env),
    { sellerId: live.course.sellerId },
    () => now
  );
  const pass = await store.enrolment(enrolmentId);
  if (!pass || pass.courseId !== live.course.id) return 'shut';
  const { inside, enrolment } = await standingOf(
    store,
    live,
    pass.learnerId,
    now.toISOString()
  );
  if (!inside || !enrolment) return 'shut';
  // They started the course again: this page belongs to the time before.
  if (enrolment.id !== pass.id) return 'again';
  if (!inside.itemOpen(item!).open) return 'shut';
  return {
    enrolment: enrolment.id,
    films: await store.films(enrolment.id, item),
    done: inside.progress.get(item!)?.doneAt != null,
  };
}

/** The creator asked that nobody skips ahead the first time. */
const mustNotSkip = (version: ItemVersion, media: string) =>
  version.body.blocks.some(
    (one) =>
      one.type === 'video' && one.media === media && one.allow_skip === false
  );

const heldAt = (film: FilmProgress | undefined, length: number | null) => {
  const at = film ? furthestIn(film.bits) : 0;
  return length !== null && at >= length ? null : at;
};

/** Whether a player's place is this pass's own, for this film. */
export const isTheirs = (
  place: PlaySession,
  { pass, learner }: PlayKey
): boolean =>
  place.enrolmentId === learner?.enrolment &&
  place.itemId === pass.item &&
  place.mediaId === pass.media;
