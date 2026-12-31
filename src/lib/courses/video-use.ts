/*
 * How much video a page uses, against its limits (media-limits.ts). At the
 * limit new uploads are refused and its courses take no new buyers; nobody
 * who is learning is ever stopped.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { type LearningEnv, learningDb } from './learning-db.ts';
import { learningJobs } from './learning-jobs.ts';
import {
  NEAR_PERCENT,
  PAGE_LIMITS,
  VIDEO_PRICES,
  type VideoLimits,
} from './media-limits.ts';
import { mediaJobs } from './media-store.ts';
import type { Use } from './media-view.ts';

export interface VideoUse {
  /** Kept now. */
  stored: Use;
  /** Watched by learners in 12 months, this one included. */
  watched: Use;
}

interface LimitsRow {
  siteId: string;
  storedMinutes: number | null;
  watchedMinutes: number | null;
  fileBytes: number | null;
}
const LIMITS = `SELECT site_id AS siteId, stored_minutes AS storedMinutes,
  watched_minutes AS watchedMinutes, file_bytes AS fileBytes
  FROM course_limits`;
const toLimits = (row: LimitsRow | null | undefined): VideoLimits => ({
  storedMinutes: row?.storedMinutes ?? PAGE_LIMITS.storedMinutes,
  watchedMinutes: row?.watchedMinutes ?? PAGE_LIMITS.watchedMinutes,
  fileBytes: row?.fileBytes ?? PAGE_LIMITS.fileBytes,
});

/** A page's limits: its own where the team gave it some. */
export async function limitsOf(
  db: D1Database,
  siteId: string
): Promise<VideoLimits> {
  return toLimits(
    await db
      .prepare(`${LIMITS} WHERE site_id = ?1`)
      .bind(siteId)
      .first<LimitsRow>()
  );
}

/**
 * Gives a page limits of its own; null for one means everybody's. Levuche's
 * team only: the caller checks isStaff. False for a number that isn't one.
 */
export async function setLimits(
  db: D1Database,
  siteId: string,
  limits: { [name in keyof VideoLimits]: number | null },
  by: string,
  now = new Date()
): Promise<boolean> {
  const values = [
    limits.storedMinutes,
    limits.watchedMinutes,
    limits.fileBytes,
  ];
  if (
    values.some(
      (one) => one !== null && !(Number.isSafeInteger(one) && one >= 0)
    )
  )
    return false;
  const { meta } = await db
    .prepare(
      `INSERT INTO course_limits (site_id, stored_minutes, watched_minutes, file_bytes, set_by, set_at)
       SELECT id, ?2, ?3, ?4, ?5, ?6 FROM sites WHERE id = ?1 AND status != 'deleted'
       ON CONFLICT (site_id) DO UPDATE SET
         stored_minutes = excluded.stored_minutes,
         watched_minutes = excluded.watched_minutes,
         file_bytes = excluded.file_bytes,
         set_by = excluded.set_by, set_at = excluded.set_at`
    )
    .bind(siteId, ...values, by, now.toISOString())
    .run();
  return meta.changes > 0;
}

/** "2026-02" for a day in January 2027: twelve months, this one included. */
export const yearFrom = (now: Date) =>
  new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1))
    .toISOString()
    .slice(0, 7);
export const monthOf = (now: Date) => now.toISOString().slice(0, 7);

const level = (seconds: number, limit: number): Use => {
  const minutes = Math.ceil(seconds / 60);
  return {
    minutes,
    limit,
    level:
      minutes >= limit
        ? 'full'
        : minutes * 100 >= limit * NEAR_PERCENT
          ? 'near'
          : 'ok',
  };
};

export const measure = (
  storedSeconds: number,
  watchedSeconds: number,
  limits: VideoLimits
): VideoUse => ({
  stored: level(storedSeconds, limits.storedMinutes),
  watched: level(watchedSeconds, limits.watchedMinutes),
});

/** Every page that keeps or shows video, with its use and limits. */
export async function measureAll(
  env: LearningEnv & { DB: D1Database },
  now = new Date()
): Promise<Map<string, { storedSeconds: number; use: VideoUse }>> {
  const [stored, watched, { results }] = await Promise.all([
    mediaJobs(env.DB).storedBySite(),
    learningJobs(learningDb(env)).playedSinceBySite(yearFrom(now)),
    env.DB.prepare(LIMITS).all<LimitsRow>(),
  ]);
  const own = new Map(results.map((row) => [row.siteId, row]));
  return new Map(
    [...new Set([...stored.keys(), ...watched.keys()])].map((siteId) => {
      const storedSeconds = stored.get(siteId) ?? 0;
      return [
        siteId,
        {
          storedSeconds,
          use: measure(
            storedSeconds,
            watched.get(siteId) ?? 0,
            toLimits(own.get(siteId))
          ),
        },
      ];
    })
  );
}

/**
 * Whether a page's courses take no new buyers for now, because its learners
 * have watched a year's video. Ask it before every sale, on the buy page and
 * again before paying; those who bought go on. Throws LearningDown when
 * nobody can say: wrap it in orTryAgain, as every sale is.
 */
export async function courseSalesPaused(
  env: LearningEnv & { DB: D1Database },
  siteId: string,
  now = new Date()
): Promise<boolean> {
  const [limits, seconds] = await Promise.all([
    limitsOf(env.DB, siteId),
    learningJobs(learningDb(env)).playedSince(siteId, yearFrom(now)),
  ]);
  return measure(0, seconds, limits).watched.level === 'full';
}

/** A month's video for all of Levuche in dollars, at the host's list prices. */
export const costOf = (all: { storedSeconds: number; playedSeconds: number }) =>
  (all.storedSeconds / 60) * VIDEO_PRICES.storedMinute +
  Math.max(0, all.playedSeconds / 60 - VIDEO_PRICES.freeWatchedMinutes) *
    VIDEO_PRICES.watchedMinute;
