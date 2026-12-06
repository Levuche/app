// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database and changes nothing in it.
import { runRollup } from '../../src/lib/page-stats-rollup';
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

/**
 * The nightly job (#460, Cron Trigger at 03:00 UTC): yesterday's page stats
 * from Analytics Engine into D1's daily totals, then the 25-month
 * clean-up. Logs one line; a failed night can be run again for its day
 * while Analytics Engine still has it (docs/SITES.md "Reading").
 */
async function nightly(env: SitesEnv) {
  const result = await runRollup(
    {
      token: env.CF_ANALYTICS_TOKEN,
      accountId: env.CF_ACCOUNT_ID || undefined,
      dataset: env.PAGE_STATS_DATASET || 'levuche_page_stats',
      apiBase: env.CF_API_BASE || undefined,
    },
    env.DB
  );
  console.log(JSON.stringify({ message: 'Page stats rollup', ...result }));
}

const worker = {
  async fetch(request: Request, env: SitesEnv): Promise<Response> {
    return finish(await answer(request, env), {
      method: request.method,
      acceptEncoding: request.headers.get('Accept-Encoding'),
    });
  },
  async scheduled(
    _controller: unknown,
    env: SitesEnv,
    context: { waitUntil(promise: Promise<unknown>): void }
  ) {
    context.waitUntil(nightly(env));
  },
};

export default worker;
