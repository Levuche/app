/*
 * This request's `courseMedia`: the page and the person from getSite, and
 * what the Worker is set up with. Server code only, for the routes and
 * actions of files in lessons, which ask everything they do through here:
 * the switch, the role, then the limit on how fast one person may go.
 */
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { savesUsedUp } from '@/lib/limiters';
import { SITE_EDIT } from '@/lib/permissions';
import { r2Signer } from '@/lib/r2-presign';
import type { SellingEnv } from '@/lib/selling/db';
import { coursesOn } from '@/lib/selling/switches';
import { appUrl } from '@/lib/site';
import { getSite, type SiteAccess } from '@/lib/sites';
import {
  type Checker,
  courseMedia,
  type CourseMedia,
  type FileQueue,
} from './courses/course-media';
import { type CourseBucket, standInScan } from './courses/file-check';
import type { LearningEnv } from './courses/learning-db';
import { type MediaRefused, refuse } from './courses/media-view';
import { videoHost } from './courses/video/settings';

export interface CourseFilesEnv extends LearningEnv, SellingEnv {
  FILES: CourseBucket;
  /** The queue courses-checker/ takes; not bound until it's deployed. */
  COURSE_FILE_QUEUE?: FileQueue;
}

export async function courseFilesEnv() {
  const { env } = await getCloudflareContext({ async: true });
  return env as unknown as CourseFilesEnv;
}

/**
 * How files are checked here. The stand-in checks nothing real, so it only
 * counts where the app is on this computer, whatever a deploy's settings
 * say; without either, no file is taken.
 */
export function checkerOf(
  queue: FileQueue | undefined,
  { checks, url }: { checks: string | undefined; url: string }
): Checker | null {
  if (checks === 'stand-in' && /^http:\/\/localhost(:\d+)?\/?$/.test(url))
    return { scan: standInScan };
  return queue ? { queue } : null;
}

type Site = Pick<SiteAccess, 'site' | 'userId'>;

/** For someone whose role was asked already (siteAction). */
export async function mediaFor(
  access: Site
): Promise<{ ok: true; media: CourseMedia } | MediaRefused> {
  const env = await courseFilesEnv();
  if (!coursesOn(process.env)) return refuse('off');
  return {
    ok: true,
    media: courseMedia({
      db: env.DB,
      env,
      bucket: env.FILES,
      workspaceId: access.site.workspaceId,
      siteId: access.site.id,
      by: access.userId,
      appUrl,
      host: videoHost(process.env),
      signer: r2Signer(),
      checker: checkerOf(env.COURSE_FILE_QUEUE, {
        checks: process.env.COURSE_FILE_CHECKS,
        url: appUrl,
      }),
    }),
  };
}

/** For a route: the page, the role, and what was asked for. */
export async function mediaHere(
  workspaceId: string,
  { limited = true }: { limited?: boolean } = {}
): Promise<{ ok: true; media: CourseMedia } | MediaRefused> {
  const access = await getSite(workspaceId);
  if (!access.can(SITE_EDIT)) return refuse('not-allowed');
  if (limited && (await savesUsedUp(access.userId))) return refuse('busy');
  return mediaFor(access);
}
