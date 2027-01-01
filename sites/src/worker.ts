// The sites Worker (#23): serves every published creator site at
// <handle>.levuche.page, apart from the app (docs/SITES.md, "Serving
// sites"). It reads the app's database, and writes only a short link's
// click count, the answers a form section takes (C7), the nightly
// page stats totals, the link-card refresh's drafts (#5), what live
// sections show (#253), how far the emails to buyers got (#279) and what
// search engines were last told of a site (#1620).
import { clearOldAnswers } from '../../src/lib/answers-keep';
import {
  pageLinkOf,
  sendDomainReminders,
} from '../../src/lib/domain-reminders';
import { sealSecret } from '../../src/lib/email-tool-keys';
import { runEmailTools } from '../../src/lib/email-tool-run';
import { clearOldSignupSends } from '../../src/lib/email-tools';
import { runEventSends } from '../../src/lib/event-send-run';
import { clearOldSends } from '../../src/lib/event-sends';
import { clearOldSummaries, runSummaries } from '../../src/lib/team-summaries';
import { runLinkCardRefresh } from '../../src/lib/link-card-refresh';
import { runLiveRefresh } from '../../src/lib/live-refresh';
import { twitchKey } from '../../src/lib/twitch';
import { runRollup } from '../../src/lib/page-stats-rollup';
import { loggable } from './log';
import { paidCurrency } from '../../src/lib/notice-recipients';
import { domainPriceFrom, publicAddOnsUrl } from '../../src/lib/site-price';
import { runBuyerEmails } from '../../src/lib/selling/buyer-email-run';
import { runCheckoutReminders } from '../../src/lib/selling/checkout-reminder-run';
import { appPerDay } from '../../src/lib/selling/buyer-emails';
import { clearBuyerAccess } from '../../src/lib/selling/buyer-access';
import { buyerEmailsOn } from '../../src/lib/selling/buyer-news';
import { mailFromSellerOn } from '../../src/lib/selling/mail-from';
import { runMemberNight } from '../../src/lib/selling/member-notices';
import type { CourseBucket } from '../../src/lib/courses/file-check';
import { learningDb } from '../../src/lib/courses/learning-db';
import { learningJobs } from '../../src/lib/courses/learning-jobs';
import { courseMediaNight } from '../../src/lib/courses/media-night';
import { videoHost } from '../../src/lib/courses/video/settings';
import playerFiles from '../generated/player.json';
import { eraseMissedBuyers } from './erased-buyers';
import { fillSellerIds } from './fill-seller-ids';
import { handleBase } from './locate';
import { playerPath, servePlayer } from './play';
import { render } from './render';
import { failed, serve, type SitesEnv } from './serve';
import { tellSearchEngines } from './search-engines';
import { runServiceNight } from './service-night';
import { serviceMailOf } from './service-order';
import { finish } from './visitor';

async function answer(
  request: Request,
  env: SitesEnv,
  ctx?: { waitUntil(work: Promise<unknown>): void }
): Promise<Response> {
  // The lesson player stands apart from every creator's page.
  const player = playerPath(new URL(request.url), env);
  if (player !== null) return servePlayer(request, env, playerFiles, player);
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

const NIGHTLY_CRON = '0 3 * * *';

/**
 * The nightly job (#460, Cron Trigger at 03:00 UTC): yesterday's page stats
 * from Analytics Engine into D1's daily totals, then the 25-month
 * clean-up, then the own-domain reminder emails (#590,
 * src/lib/domain-reminders.ts), then orders of custom work (#395,
 * ./service-night.ts), then memberships (#385,
 * src/lib/selling/member-notices.ts), then buyers Buildbase
 * erased (./erased-buyers.ts), then rows without a seller
 * (./fill-seller-ids.ts).
 * Logs one line each; a failed night can be run again for its day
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
  const addOns = await publicAddOns(env);
  const reminders = await sendDomainReminders(env.DB, {
    config: mailConfig(env),
    soonTemplateId: env.DOMAIN_SOON_TEMPLATE_ID?.trim() || undefined,
    endedTemplateId: env.DOMAIN_ENDED_TEMPLATE_ID?.trim() || undefined,
    appUrl: env.APP_URL || 'https://app.levuche.com',
    pathHost: env.SITES_PATH_HOST?.trim().toLowerCase() || undefined,
    price: domainPriceFrom(addOns),
    // Someone who paid in another currency renews in it.
    priceFor: async (workspaceId) => {
      const config = mailConfig(env);
      const currency = config && (await paidCurrency(config, workspaceId));
      return currency ? domainPriceFrom(addOns, currency) : null;
    },
  });
  console.log(
    JSON.stringify({ message: 'Own-domain reminders', ...reminders })
  );
  // Custom work (#395): requests due soon or late, emails that didn't go,
  // checkouts nobody paid, and answers kept long enough.
  console.log(
    JSON.stringify({
      message: 'Service orders',
      ...(await runServiceNight(env)),
    })
  );
  // Memberships (#385): payments to come, pages that are gone, and emails
  // that didn't go. Only where pages sell.
  if (env.SELLING === 'on')
    console.log(
      JSON.stringify({
        message: 'Memberships',
        ...(await runMemberNight(env, serviceMailOf(env))),
      })
    );
  // Buyers Buildbase erased and the webhook didn't hear of (#1572).
  console.log(
    JSON.stringify({
      message: 'Erased buyers',
      ...(await eraseMissedBuyers(env, mailConfig(env))),
    })
  );
  // Rows of a sale that don't name their seller yet.
  console.log(
    JSON.stringify({
      message: 'Sellers of rows',
      ...(await fillSellerIds(env)),
    })
  );
  // Used links and ended sign-ins of buyers (#381) that no longer matter.
  const cleared = await clearBuyerAccess(env.DB).catch((error: unknown) => ({
    failed: error instanceof Error ? error.name : 'unknown',
  }));
  console.log(JSON.stringify({ message: 'Buyer sign-ins', ...cleared }));
  // Form answers older than their page keeps them (#663).
  const old = await clearOldAnswers(env.DB).catch((error: unknown) => ({
    failed: error instanceof Error ? error.name : 'unknown',
  }));
  console.log(JSON.stringify({ message: 'Old form answers', ...old }));
  // What was sent to other apps, kept 30 days (src/lib/event-sends.ts).
  const sends = await clearOldSends(env.DB).catch(() => 'failed');
  console.log(JSON.stringify({ message: 'Old event sends', cleared: sends }));
  const signups = await clearOldSignupSends(env.DB).catch(() => 'failed');
  console.log(JSON.stringify({ message: 'Old email sends', cleared: signups }));
  const summaries = await clearOldSummaries(env.DB).catch(() => 'failed');
  console.log(JSON.stringify({ message: 'Old summaries', cleared: summaries }));
}

/**
 * Files in lessons (docs/COURSES.md, "Files"), beside the nightly job:
 * videos no message told us of, unused files, how much video was used, and
 * players that closed. It
 * asks no switch, since people who have a course keep it.
 */
async function courseFiles(env: SitesEnv) {
  // Places of players that closed: kept a day, for what they still tell.
  if (env.LEARNING_DB)
    await learningJobs(learningDb(env))
      .sweepPlaying(new Date(Date.now() - 86_400_000).toISOString())
      .catch((error: unknown) =>
        console.error('Old players were not cleared', loggable(error))
      );
  if (!env.FILES) return;
  const night = await courseMediaNight({
    env,
    bucket: env.FILES as unknown as CourseBucket,
    host: videoHost({
      MUX_TOKEN_ID: env.MUX_TOKEN_ID,
      MUX_TOKEN_SECRET: env.MUX_TOKEN_SECRET,
      MUX_SIGNING_KEY_ID: env.MUX_SIGNING_KEY_ID,
      MUX_SIGNING_KEY: env.MUX_SIGNING_KEY,
    }),
    mail: mailConfig(env),
    appUrl: env.APP_URL || 'https://app.levuche.com',
    slack: env.TEAM_SLACK_WEBHOOK_URL,
  });
  console.log(JSON.stringify({ message: 'Course files', ...night }));
}

/**
 * The link-card refresh's own Cron Trigger (#5), half an hour after the
 * nightly job: it reads link cards' pages again and brings their drafts up
 * to date (src/lib/link-card-refresh.ts). A run of its own, so its database
 * calls don't share a Worker run's limit with the stats rollup.
 */
const LINK_CARD_CRON = '30 3 * * *';

async function linkCardNight(env: SitesEnv) {
  if (!env.FILES) {
    console.log(
      JSON.stringify({ message: 'Link-card refresh', skipped: 'no-bucket' })
    );
    return;
  }
  const cards = await runLinkCardRefresh({
    db: env.DB,
    bucket: env.FILES,
    appUrl: env.APP_URL || 'https://app.levuche.com',
  }).catch((error: unknown) => ({
    failed: error instanceof Error ? error.message : 'unknown',
  }));
  console.log(JSON.stringify({ message: 'Link-card refresh', ...cards }));
}

/**
 * Emails to buyers (#279), every five minutes: reminders of checkouts left
 * unpaid (src/lib/selling/checkout-reminder-run.ts), then up to RUN_MAX
 * copies of the emails creators sent (src/lib/selling/buyer-email-run.ts). Quiet when
 * nothing went, so the logs aren't full of empty runs.
 */
const BUYER_EMAIL_CRON = '*/5 * * * *';

async function buyerEmails(env: SitesEnv) {
  const settings = {
    on: buyerEmailsOn(env) && env.SELLING === 'on',
    config: mailConfig(env),
    appUrl: env.APP_URL || 'https://app.levuche.com',
    perDay: appPerDay(env.BUYER_EMAILS_PER_DAY),
    oneClick: mailFromSellerOn(env),
  };
  // First, being few and due at a time of their own.
  const reminded = await runCheckoutReminders(env, {
    ...settings,
    pageBase: (handle) => handleBase(handle, env),
  });
  if (reminded.sent || reminded.skipped || reminded.failed)
    console.log(JSON.stringify({ message: 'Checkout reminders', ...reminded }));
  const result = await runBuyerEmails(env, settings);
  if (result.sent || result.skipped || result.failed)
    console.log(JSON.stringify({ message: 'Emails to buyers', ...result }));
}

/**
 * Events to other apps, with the same five-minute timer: the sends whose
 * next try is due (src/lib/event-send-run.ts). Quiet when nothing was.
 */
async function eventSends(env: SitesEnv) {
  const pathHost = env.SITES_PATH_HOST?.trim().toLowerCase() || undefined;
  const run = await runEventSends(env.DB, {
    appUrl: env.APP_URL || 'https://app.levuche.com',
    addressOf: (handle) => pageLinkOf(handle, pathHost),
    config: mailConfig(env),
  }).catch((error: unknown) => ({
    stopped: error instanceof Error ? error.name : 'unknown',
  }));
  if (Object.values(run).some(Boolean))
    console.log(JSON.stringify({ message: 'Events to other apps', ...run }));
}

/**
 * Sign-ups to pages' email tools, with the same five-minute timer: the ones
 * whose next try is due (src/lib/email-tool-run.ts). Quiet when nothing was.
 */
async function emailTools(env: SitesEnv) {
  const pathHost = env.SITES_PATH_HOST?.trim().toLowerCase() || undefined;
  const run = await runEmailTools(env.DB, {
    secret: sealSecret(env),
    appUrl: env.APP_URL || 'https://app.levuche.com',
    addressOf: (handle) => pageLinkOf(handle, pathHost),
    config: mailConfig(env),
  }).catch((error: unknown) => ({
    stopped: error instanceof Error ? error.name : 'unknown',
  }));
  if (Object.values(run).some(Boolean))
    console.log(JSON.stringify({ message: 'Email tools', ...run }));
}

/**
 * Summary emails to pages' teams, with the same five-minute timer: a few
 * pages at a time each morning (src/lib/team-summaries.ts).
 */
async function teamSummaries(env: SitesEnv) {
  const pathHost = env.SITES_PATH_HOST?.trim().toLowerCase() || undefined;
  const run = await runSummaries(env, {
    on: env.TEAM_SUMMARIES,
    config: mailConfig(env),
    appUrl: env.APP_URL || 'https://app.levuche.com',
    addressOf: (handle) => pageLinkOf(handle, pathHost),
  }).catch((error: unknown) => ({
    stopped: error instanceof Error ? error.name : 'unknown',
  }));
  if (Object.values(run).some(Boolean))
    console.log(JSON.stringify({ message: 'Team summaries', ...run }));
}

/**
 * Live sections (#253), every 15 minutes: the newest videos, posts,
 * episodes, stars and downloads on live pages, each read again every few
 * hours (src/lib/live-refresh.ts). Quiet when nothing was due.
 */
const LIVE_CRON = '*/15 * * * *';

async function liveSections(env: SitesEnv) {
  if (!env.FILES) return;
  const run = await runLiveRefresh({
    db: env.DB,
    bucket: env.FILES,
    appUrl: env.APP_URL || 'https://app.levuche.com',
    token: env.GITHUB_TOKEN,
    twitch: twitchKey({ ...env }),
  }).catch((error: unknown) => ({
    stopped: error instanceof Error ? error.message : 'unknown',
  }));
  if (Object.values(run).some(Boolean))
    console.log(JSON.stringify({ message: 'Live sections', ...run }));
}

/**
 * Tells search engines which pages changed (search-engines.ts), with the
 * same timer, apart from the live sections so neither stops the other.
 */
async function searchEngines(env: SitesEnv) {
  const run = await tellSearchEngines(env).catch((error: unknown) => ({
    failed: error instanceof Error ? error.message : 'unknown',
  }));
  if (Object.values(run).some(Boolean))
    console.log(JSON.stringify({ message: 'Search engines told', ...run }));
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

/** Buildbase's public add-on list, for a domain year's price, or null. */
async function publicAddOns(env: SitesEnv): Promise<unknown> {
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
    return response.ok ? await response.json() : null;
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
    controller: { cron?: string },
    env: SitesEnv,
    context: { waitUntil(promise: Promise<unknown>): void }
  ) {
    if (controller.cron === LIVE_CRON) context.waitUntil(searchEngines(env));
    if (controller.cron === BUYER_EMAIL_CRON) {
      context.waitUntil(eventSends(env));
      context.waitUntil(emailTools(env));
      context.waitUntil(teamSummaries(env));
    }
    if (controller.cron === NIGHTLY_CRON) context.waitUntil(courseFiles(env));
    context.waitUntil(
      controller.cron === BUYER_EMAIL_CRON
        ? buyerEmails(env)
        : controller.cron === LIVE_CRON
          ? liveSections(env)
          : controller.cron === LINK_CARD_CRON
            ? linkCardNight(env)
            : nightly(env)
    );
  },
};

export default worker;
