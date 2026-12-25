import { getCloudflareContext } from '@opennextjs/cloudflare';
import { type Images, servePicture } from '@/lib/serve-picture';
import { database, fileBucket } from '@/lib/sites';

/**
 * An uploaded picture or clip at `/files/<id>` (src/lib/serve-picture.ts).
 * On app.levuche.com and app-dev.levuche.com the pictures Worker
 * (pictures/) takes this address before the app does, so a visitor's
 * picture comes from near them wherever the app runs (docs/DEPLOY.md,
 * "Pictures near the visitor"). This route answers local runs, tests and
 * pull request previews.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { env, ctx } = await getCloudflareContext({ async: true });
  return servePicture(request, id, {
    db: await database(),
    bucket: await fileBucket(),
    images: (env as unknown as { IMAGES?: Images }).IMAGES ?? null,
    cache: (globalThis as { caches?: { default?: Cache } }).caches?.default,
    later: (work) => ctx.waitUntil(work),
  });
}
