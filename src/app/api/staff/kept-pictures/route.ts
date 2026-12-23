// Copies of the pictures from other sites on pages published before they
// were copied at publish (kept-pictures.ts, keepLivePictures): a Levuche
// admin only, by hand, a few sites at a time. POST { after?, limit?, run?,
// check? }:
// - neither: only counts, fetching and writing nothing;
// - `check: true`: fetches each picture and lists those that couldn't be
//   copied, with why, writing nothing;
// - `run: true`: copies them. One that can't be copied stays on the live
//   page as it was and is listed; running again tries only those.
// Answers what it did for each site and the `after` for the next call
// (null when done).
import { answer, bodyOf, staffRequest } from '@/lib/lead-api';
import { keepLivePictures } from '@/lib/kept-pictures';
import { fileBucket } from '@/lib/sites';

export const dynamic = 'force-dynamic';

/** The most sites one call goes through. */
const MAX_SITES = 10;

export async function POST(request: Request) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  if (!asked.actor.admin)
    return answer({ error: 'Only a Levuche admin can do this.' }, 403);
  const body = (await bodyOf(request)) ?? {};
  const run = body.run === true;
  const check = body.check === true;
  if (run && check)
    return answer({ error: 'Send run or check, not both.' }, 400);
  const after = typeof body.after === 'string' ? body.after : '';
  const limit =
    typeof body.limit === 'number' && Number.isInteger(body.limit)
      ? Math.min(Math.max(body.limit, 1), MAX_SITES)
      : MAX_SITES;
  const done = await keepLivePictures(asked.db, await fileBucket(), {
    by: asked.actor.userId,
    after,
    limit,
    mode: run ? 'run' : check ? 'check' : 'count',
  });
  return answer({ run, check, ...done });
}
