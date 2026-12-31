import { courseFilesEnv } from '@/lib/course-files-here';
import { takeHostMessage } from '@/lib/courses/video-message';
import { videoHost } from '@/lib/courses/video/settings';
import { readBodyUpTo } from '@/lib/read-body';

/**
 * POST /api/webhooks/video: the video host's signed messages about videos in
 * lessons (docs/COURSES.md, "Files"; set up in docs/DEPLOY.md). A message
 * only says which video to look at, so one that is sent twice or late does
 * no harm. Without the Worker's keys, or MUX_WEBHOOK_SECRET, every one is
 * answered 503 and nothing is read; the nightly look finds those videos.
 * Asks no switch: videos on their way arrive while courses are off.
 */
export const dynamic = 'force-dynamic';

const MAX_BYTES = 256 * 1024;
const STATUS = {
  done: 200,
  'not-used': 200,
  // Another environment's: sending it again would not help.
  unknown: 200,
  forged: 401,
  'not-set-up': 503,
  again: 503,
} as const;

export async function POST(request: Request) {
  const say = (answer: string, status: number) =>
    Response.json(
      { answer },
      { status, headers: { 'Cache-Control': 'no-store' } }
    );
  const host = videoHost(process.env);
  if (!host) return say('not-set-up', 503);
  const body = await readBodyUpTo(request, MAX_BYTES);
  if (!body) return say('too-large', 413);
  const env = await courseFilesEnv();
  const answer = await takeHostMessage(
    { db: env.DB, bucket: env.FILES, host },
    new TextDecoder().decode(body),
    request.headers
  );
  return say(answer, STATUS[answer]);
}
