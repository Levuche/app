// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database, and writes only a short link's
// click count, the answers a form section takes (C7) and the nightly
// page stats totals.
import { sendDomainReminders } from '../../src/lib/domain-reminders';
import { runRollup } from '../../src/lib/page-stats-rollup';
import { loggable } from './log';
import { domainPriceFrom, publicAddOnsUrl } from '../../src/lib/site-price';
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
 * clean-up, then the own-domain reminder emails (#590,
 * src/lib/domain-reminders.ts). Logs one line each; a failed night can be run again for its day
 * while Analytics Engine still has it (docs/SITES.md "Reading").
 */
async function nightly(env: SitesEnv) {
  // A failed rollup is logged and the night goes on: the domain reminders
  // below must still go out, and a missed day can be run again.
  const result = await runRollup(
    {
      token: env.CF_ANALYTICS_TOKEN,
      accountId: env.CF_ACCOUNT_ID || undefined,
      dataset: env.PAGE_STATS_DATASET || 'levuche_page_stats',
      apiBase: env.CF_API_BASE || undefined,
    },
    env.DB
  ).catch((error: unknown) => ({
    ok: false as const,
    reason: 'write-failed',
    error: error instanceof Error ? error.message : 'unknown',
  }));
  console.log(JSON.stringify({ message: 'Page stats rollup', ...result }));
  const reminders = await sendDomainReminders(env.DB, {
    config: mailConfig(env),
    soonTemplateId: env.DOMAIN_SOON_TEMPLATE_ID?.trim() || undefined,
    endedTemplateId: env.DOMAIN_ENDED_TEMPLATE_ID?.trim() || undefined,
    appUrl: env.APP_URL || 'https://app.levuche.com',
    pathHost: env.SITES_PATH_HOST?.trim().toLowerCase() || undefined,
    price: await domainPrice(env),
  });
  console.log(
    JSON.stringify({ message: 'Own-domain reminders', ...reminders })
  );
}

const DEFAULT_SERVER = 'https://api.console.buildbase.app';

/** The org API key and server for emails, or null when they're off. */
function mailConfig(env: SitesEnv) {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  if (!token || !token.includes(':')) return null;
  return {
    serverUrl: (env.BUILDBASE_SERVER_URL?.trim() || DEFAULT_SERVER).replace(
      /\/+$/,
      ''
    ),
    token,
  };
}

/** A domain year's price from Buildbase's public add-on list, or null. */
async function domainPrice(env: SitesEnv) {
  const orgId = env.BUILDBASE_ORG_ID?.trim();
  if (!orgId) return null;
  try {
    const response = await fetch(
      publicAddOnsUrl(
        env.BUILDBASE_SERVER_URL?.trim() || DEFAULT_SERVER,
        orgId,
        env.BUILDBASE_ENVIRONMENT?.trim() || undefined
      ),
      {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      }
    );
    return response.ok ? domainPriceFrom(await response.json()) : null;
  } catch {
    return null;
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
  async scheduled(
    _controller: unknown,
    env: SitesEnv,
    context: { waitUntil(promise: Promise<unknown>): void }
  ) {
    context.waitUntil(nightly(env));
  },
};

export default worker;
