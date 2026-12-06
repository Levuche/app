// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database, and writes only a short link's
// click count and the answers a form section takes (C7).
import { render } from './render';
import { failed, serve, type SitesEnv } from './serve';
import { finish } from './visitor';

async function answer(
  request: Request,
  env: SitesEnv,
  ctx?: { waitUntil(work: Promise<unknown>): void }
): Promise<Response> {
  try {
    return await serve(
      request,
      env,
      render,
      (caches as unknown as { default: Cache }).default,
      (work) => ctx?.waitUntil(work)
    );
  } catch (error) {
    console.error('A site failed to load', error);
    return failed(request, env, render);
  }
}

const worker = {
  async fetch(
    request: Request,
    env: SitesEnv,
    ctx?: { waitUntil(work: Promise<unknown>): void }
  ): Promise<Response> {
    return finish(await answer(request, env, ctx), {
      method: request.method,
      acceptEncoding: request.headers.get('Accept-Encoding'),
    });
  },
};

export default worker;
