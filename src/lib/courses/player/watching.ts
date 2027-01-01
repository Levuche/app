/*
 * What a player says while it plays: it starts, it goes on, it was left
 * (docs/COURSES.md, "The player"). A learner's is held to what can be true
 * and kept, and the lesson is done when its rule says so. The team's own
 * looks and free lessons only count towards the cost. Throws what the
 * learners' database throws: wrap it in orTryAgain, and the page keeps what
 * it has and says it again later.
 */
import { courseReader } from '../course-reader.ts';
import { learningDb } from '../learning-db.ts';
import { learningJobs } from '../learning-jobs.ts';
import { learningStore } from '../learning-store.ts';
import { bitsOf, percentWatched } from '../watched.ts';
import { recount } from '../standing.ts';
import { monthOf } from '../video-use.ts';
import { canWatch, type Part, possible, readParts } from './claims.ts';
import { type FilmEnv, isTheirs, type PlayKey } from './film.ts';

export interface Said {
  /** The place this player has; null while it has none. */
  session: string | null;
  parts: Part[];
  /** Where the film is now, and how many seconds ago that was. */
  position: number;
  ago: number;
  /** The page is being left, or the film is over: the place is free again. */
  leaving: boolean;
  /** It knows the lesson is done: nothing to work out. */
  done: boolean;
}

const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-z0-9]{10,40}$/.test(value);
const amount = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : null;

/** A message as a player sends it, or null. */
export function readSaid(value: unknown): Said | null {
  if (!value || typeof value !== 'object') return null;
  const said = value as Record<string, unknown>;
  const parts = readParts(said.parts ?? []);
  const position = amount(said.position ?? 0);
  const ago = amount(said.ago ?? 0);
  if (!parts || position === null || ago === null) return null;
  return {
    session: isId(said.session) ? said.session : null,
    parts,
    position,
    ago,
    leaving: said.leaving === true,
    done: said.done === true,
  };
}

/** Without a place of its own to count from: two messages' time at most. */
const UNKNOWN_BUDGET = canWatch(15_000);

export interface Heard {
  session: string | null;
  /** False: others play in its place, and it stops. */
  goOn: boolean;
  done: boolean;
  /** True once: the whole course is finished with this. */
  finishedNow: boolean;
}

const filmOf = ({ pass, learner }: PlayKey) => ({
  itemId: pass.item!,
  mediaId: pass.media,
  seconds: learner!.length,
});

const storeOf = (env: FilmEnv, key: PlayKey, now: Date) =>
  learningStore(
    learningDb(env),
    { sellerId: key.learner!.sellerId },
    () => now
  );

const count = (env: FilmEnv, key: PlayKey, seconds: number, now: Date) =>
  seconds >= 1
    ? learningJobs(learningDb(env), () => now).addPlayed(
        key.pass.siteId,
        monthOf(now),
        seconds
      )
    : Promise.resolve();

/**
 * Somebody pressed Play. They get their old place while it's still theirs,
 * else a new one, and the oldest of three stops. What they watched before
 * there was a place, while nobody could be asked, counts from when the page
 * was made (`since`), once.
 */
export async function started(
  env: FilmEnv,
  key: PlayKey,
  said: Said,
  { now, since }: { now: Date; since: Date }
): Promise<Heard | null> {
  if (!key.learner) return { ...NOBODY, session: null };
  const store = storeOf(env, key, now);
  const place = said.session && (await store.playing(said.session));
  if (place && isTheirs(place, key) && (await store.keepPlaying(place.id)))
    return { ...NOBODY, session: place.id };
  const film = filmOf(key);
  const late =
    said.parts.length > 0 &&
    !(await store.filmStartedSince(
      key.learner.enrolment,
      film,
      since.toISOString()
    ));
  const session = await store.startPlaying(key.learner.enrolment, film);
  if (!session) return null;
  const kept = late
    ? await keep(env, key, said, canWatch(now.getTime() - since.getTime()), now)
    : NOBODY;
  return { ...kept, session, goOn: true };
}

const NOBODY = { goOn: true, done: false, finishedNow: false };

/** It goes on, paused, ended, or was left. Null: this place isn't theirs. */
export async function saw(
  env: FilmEnv,
  key: PlayKey,
  said: Said,
  now: Date
): Promise<Heard | null> {
  if (!key.learner) {
    await count(
      env,
      key,
      possible(said.parts, { length: null, budget: UNKNOWN_BUDGET }).seconds,
      now
    );
    return { ...NOBODY, session: null };
  }
  const store = storeOf(env, key, now);
  const place = said.session ? await store.playing(said.session) : null;
  if (!place || !isTheirs(place, key)) return null;
  const budget = canWatch(now.getTime() - new Date(place.seenAt).getTime());
  const kept = await keep(env, key, said, budget, now);
  let goOn = false;
  if (place.endedReason) await store.countedToNow(place.id);
  else if (said.leaving) await store.stopPlaying(place.id);
  else goOn = await store.keepPlaying(place.id);
  return { ...kept, session: place.id, goOn };
}

/** Keeps what was watched, and whether that makes the lesson done. */
async function keep(
  env: FilmEnv,
  key: PlayKey,
  said: Said,
  budget: number,
  now: Date
) {
  const learner = key.learner!;
  const store = storeOf(env, key, now);
  const film = filmOf(key);
  const { parts, seconds } = possible(said.parts, {
    length: learner.length,
    budget,
  });
  await store.saveFilm(learner.enrolment, film, {
    bits: bitsOf(parts),
    position: Math.min(said.position, learner.length ?? said.position),
    at: new Date(now.getTime() - said.ago * 1000).toISOString(),
  });
  await count(env, key, seconds, now);
  const done = { ...NOBODY };
  if (learner.percent === null || said.done)
    return { ...done, done: said.done };
  const seen = new Map(
    (await store.films(learner.enrolment, film.itemId)).map((one) => [
      one.mediaId,
      one.watchedSeconds,
    ])
  );
  const percent = percentWatched(
    learner.films.map(([id, length]) => ({
      seconds: length,
      watched: seen.get(id) ?? 0,
    }))
  );
  if (percent === null || percent < learner.percent) return done;
  const doneNow = await store.setDone(learner.enrolment, film.itemId, {
    how: 'watched',
    versionId: key.pass.version,
  });
  if (!doneNow) return { ...done, done: true };
  const pass = await store.enrolment(learner.enrolment);
  const live = pass && (await courseReader(env.DB).live(pass.courseId));
  const counted =
    live && (await recount(store, live, pass.learnerId, now.toISOString()));
  return { ...done, done: true, finishedNow: counted?.finishedNow ?? false };
}
