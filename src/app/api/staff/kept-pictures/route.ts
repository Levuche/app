// Copies of the pictures from other sites on pages published before they
// were copied at publish (kept-pictures.ts, keepLivePictures): a Levuche
// admin only, by hand, a few sites at a time. POST { after?, limit?, run? }:
// without `run: true` it only counts, fetching and writing nothing. Answers
// what it did for each site and the `after` for the next call (null when
// done).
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
  const after = typeof body.after === 'string' ? body.after : '';
  const limit =
    typeof body.limit === 'number' && Number.isInteger(body.limit)
      ? Math.min(Math.max(body.limit, 1), MAX_SITES)
      : MAX_SITES;
  const done = await keepLivePictures(asked.db, await fileBucket(), {
    by: asked.actor.userId,
    after,
    limit,
    run: body.run === true,
  });
  return answer({ run: body.run === true, ...done });
}
