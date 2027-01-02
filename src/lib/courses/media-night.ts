/*
 * The nightly look at files in lessons (sites/src/worker.ts): videos whose
 * host never told us how they went, uploads that never came, files nothing
 * shows any more, and how much video was used. Each part goes on when
 * another fails, and a part that didn't finish goes on the next night.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { noticeRecipients } from '../notice-recipients.ts';
import { postToTeamSlack } from '../team-slack.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from '../transactional-email.ts';
import type { CourseBucket } from './file-check.ts';
import { type LearningEnv, learningDb } from './learning-db.ts';
import { learningJobs } from './learning-jobs.ts';
import { ARRIVE_HOURS, COST_ALARMS, UNUSED_DAYS } from './media-limits.ts';
import {
  courseFileKey,
  courseUploadKey,
  mediaJobs,
  type RemovedMedia,
} from './media-store.ts';
import { videoUseEmail } from './video-use-email.ts';
import { HostDown, type VideoHost } from './video/host.ts';
import { dropRefused, removeAtHost, syncVideo } from './video-sync.ts';
import { costOf, monthOf, measureAll, type VideoUse } from './video-use.ts';

export interface NightParts {
  env: LearningEnv & { DB: D1Database };
  bucket: CourseBucket;
  host: VideoHost | null;
  /** For the emails to a page's owner and admins; null when they're off. */
  mail: EmailConfig | null;
  appUrl: string;
  /** The team's Slack, where it has one. */
  slack?: string;
  now?: Date;
  fetchFn?: typeof fetch;
}

/** At most this many of each a night, so a run always ends. */
const EACH_NIGHT = 200;
const HOUR = 60 * 60_000;

/**
 * Deletes the bytes of files marked as removed, then their rows. One whose
 * store doesn't answer, or that this Worker has no keys for, waits.
 */
export async function deleteRemoved(
  {
    db,
    bucket,
    host,
    clock,
  }: {
    db: D1Database;
    bucket: CourseBucket;
    host: VideoHost | null;
    clock?: () => Date;
  },
  removed: readonly RemovedMedia[]
): Promise<number> {
  const gone: string[] = [];
  for (const media of removed) {
    if (media.store !== 'r2') {
      if (host?.name !== media.store) continue;
      try {
        await removeAtHost(host, media.storeKey);
      } catch (error) {
        if (error instanceof HostDown) continue;
        throw error;
      }
    }
    const keys = [
      ...(media.store === 'r2'
        ? [courseFileKey(media.id), courseUploadKey(media.id)]
        : []),
      ...media.trackKeys,
    ];
    if (keys.length) await bucket.delete(keys);
    gone.push(media.id);
  }
  if (gone.length) await mediaJobs(db, clock).forget(gone);
  return gone.length;
}

export async function courseMediaNight(parts: NightParts) {
  const { env, bucket, host } = parts;
  const now = parts.now ?? new Date();
  const clock = () => now;
  const db = env.DB;
  const jobs = mediaJobs(db, clock);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const night = {
    asked: 0,
    neverArrived: 0,
    unused: 0,
    deleted: 0,
    warned: 0,
    failed: [] as string[],
  };
  const part = async (name: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (error) {
      night.failed.push(name);
      console.error(
        JSON.stringify({
          message: `Course files: ${name} did not finish`,
          error: error instanceof Error ? error.message : 'unknown',
        })
      );
    }
  };

  await part('videos on their way', async () => {
    const late = ago(ARRIVE_HOURS * HOUR);
    for (const media of await jobs.unsettled(ago(HOUR / 4), EACH_NIGHT)) {
      if (media.store === host?.name) {
        night.asked += 1;
        try {
          await syncVideo({ db, bucket, host, clock }, media);
        } catch (error) {
          if (!(error instanceof HostDown)) throw error;
          // It may be there for all we know: ask again tomorrow.
          continue;
        }
      } else if (media.store !== 'r2') continue;
      // Once the host has it, only the host says how it went.
      if (
        media.createdAt < late &&
        (await jobs.update(
          media.id,
          { state: 'failed', failReason: 'never-arrived' },
          ['waiting', 'uploading']
        ))
      ) {
        night.neverArrived += 1;
        if (media.store === 'r2')
          await bucket.delete(courseUploadKey(media.id));
      }
    }
  });
  if (host)
    await part('captions and refused videos', async () => {
      for (const media of await jobs.withoutCaptions(ago(72 * HOUR))) {
        night.asked += 1;
        try {
          await syncVideo({ db, bucket, host, clock }, media);
        } catch (error) {
          if (!(error instanceof HostDown)) throw error;
        }
      }
      for (const media of await jobs.failedAtHost())
        if (media.store === host.name)
          await dropRefused({ db, host, clock }, media.id, media.storeKey);
    });
  await part('unused files', async () => {
    await jobs.noteUnused();
    night.unused = await jobs.removeUnused(
      ago(UNUSED_DAYS * 24 * HOUR),
      EACH_NIGHT
    );
  });
  await part('deleting', async () => {
    night.deleted = await deleteRemoved(
      { db, bucket, host, clock },
      await jobs.toDelete(EACH_NIGHT)
    );
  });
  // Without it, between a deploy's first steps, there is nothing to count.
  if (env.LEARNING_DB)
    await part('video use', async () => {
      const learning = learningJobs(learningDb(env), clock);
      const month = monthOf(now);
      const all = await measureAll(env, now);
      for (const [siteId, { storedSeconds, use }] of all) {
        if (storedSeconds)
          await learning.setStored(siteId, month, storedSeconds);
        if (await warnPage(parts, siteId, use, month, now)) night.warned += 1;
      }
      await warnTeam(parts, await learning.videoUseOfAll(month), month, now);
    });
  return night;
}

/** 80 or 100 for each of the two that's near or full. */
const levelsOf = (use: VideoUse) =>
  (['stored', 'watched'] as const).flatMap((what) =>
    use[what].level === 'ok'
      ? []
      : [{ what, percent: use[what].level === 'full' ? 100 : 80 }]
  );

/** Tells a page's owner and admins, once a month for each step. */
async function warnPage(
  { env, mail, appUrl, fetchFn }: NightParts,
  siteId: string,
  use: VideoUse,
  month: string,
  now: Date
): Promise<boolean> {
  const levels = levelsOf(use);
  if (!mail || !levels.length) return false;
  const learning = learningJobs(learningDb(env), () => now);
  const page = await env.DB.prepare(
    `SELECT workspace_id AS workspaceId FROM sites
     WHERE id = ?1 AND status != 'deleted'`
  )
    .bind(siteId)
    .first<{ workspaceId: string }>();
  if (!page) return false;
  let told = false;
  for (const { what, percent } of levels) {
    const level = `${what}-${percent}`;
    if (!(await learning.claimWarning(siteId, month, level))) continue;
    const to = await noticeRecipients(
      mail,
      page.workspaceId,
      fetchFn,
      'video-use-failed'
    );
    const email = videoUseEmail(what, percent, use[what], {
      link: `${appUrl.replace(/\/+$/, '')}/sites/${encodeURIComponent(page.workspaceId)}`,
    });
    const sent = await Promise.all(
      to.map((address, n) =>
        sendTransactionalEmail(
          mail,
          { to: address, ...email },
          `video-use-${siteId}-${month}-${level}-${n}`,
          'video-use-failed',
          fetchFn
        )
      )
    );
    if (sent.some(Boolean)) told = true;
    else await learning.giveBackWarning(siteId, month, level);
  }
  return told;
}

/**
 * Tells the team when a month's video passes a sum. An error in the log is
 * how: Cloudflare emails each new one (docs/DEPLOY.md, "Error alerts"). The
 * team's Slack hears of it too, where there is one.
 */
async function warnTeam(
  { env, slack, fetchFn }: NightParts,
  all: { storedSeconds: number; playedSeconds: number },
  month: string,
  now: Date
) {
  const learning = learningJobs(learningDb(env), () => now);
  const cost = costOf(all);
  const passed: number[] = [];
  for (const sum of COST_ALARMS)
    if (
      cost >= sum &&
      (await learning.claimWarning('team', month, `dollars-${sum}`))
    )
      passed.push(sum);
  if (!passed.length) return;
  const words = `CourseVideoCost: video in courses is at about $${Math.round(cost)} for ${month}, past $${Math.max(...passed)}. Stored: ${Math.round(all.storedSeconds / 60)} minutes. Watched: ${Math.round(all.playedSeconds / 60)} minutes.`;
  console.error(words);
  if (slack) await postToTeamSlack(words, slack, fetchFn);
}
