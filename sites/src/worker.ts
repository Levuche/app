// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database and changes nothing in it.
import { render } from './render';
import { failed, serve, type SitesEnv } from './serve';
import { finish } from './visitor';

async function answer(request: Request, env: SitesEnv): Promise<Response> {
  try {
    return await serve(
      request,
      env,
      render,
      (caches as unknown as { default: Cache }).default
    );
  } catch (error) {
    console.error('A site failed to load', error);
    return failed(request, env, render);
  }
}

const worker = {
  async fetch(request: Request, env: SitesEnv): Promise<Response> {
    return finish(await answer(request, env), {
      method: request.method,
      acceptEncoding: request.headers.get('Accept-Encoding'),
    });
  },
};

export default worker;
