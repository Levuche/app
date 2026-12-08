// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database, and writes only a short link's
// click count, the answers a form section takes (C7) and the nightly
// page stats totals.
import { runRollup } from '../../src/lib/page-stats-rollup';
import { loggable } from './log';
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
    // Never the address's query: it can hold an order's token (log.ts).
    console.error('A site failed to load', loggable(error));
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
  async scheduled(
    _controller: unknown,
    env: SitesEnv,
    context: { waitUntil(promise: Promise<unknown>): void }
  ) {
    context.waitUntil(nightly(env));
  },
};

export default worker;
