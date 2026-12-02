/**
 * New Relic Browser: errors, page timings and slow requests from creators'
 * browsers, the same way Buildbase's own console does it (#161).
 *
 * It is off unless the three public ids are set at build time
 * (NEXT_PUBLIC_NEW_RELIC_ACCOUNT_ID, _LICENSE_KEY, _APP_ID). The license key
 * here is the browser key (NRJS-…), which New Relic means to be public; the
 * ingest license key for the Workers' export never goes in the app.
 *
 * Like Buildbase, it is not behind the cookie banner: it is set up
 * cookie-less (privacy.cookies_enabled: false), with session replay and
 * session traces off, so it stores nothing on the visitor's device.
 */

export type NewRelicRegion = 'us' | 'eu';

export interface NewRelicConfig {
  accountId: string;
  licenseKey: string;
  applicationId: string;
  region: NewRelicRegion;
}

/** Where the agent loads from, the same for every account. */
export const NEW_RELIC_SCRIPT_ORIGIN = 'https://js-agent.newrelic.com';

/** Where the agent reports to, per account region. */
export const NEW_RELIC_BEACONS: Record<NewRelicRegion, string> = {
  us: 'bam.nr-data.net',
  eu: 'bam.eu01.nr-data.net',
};

/** The hosts the CSP lets the agent report to: both regions. */
export const NEW_RELIC_CONNECT_ORIGINS = Object.values(NEW_RELIC_BEACONS).map(
  (host) => `https://${host}`
);

/**
 * Parts of the app's own addresses that are secrets: a draft's share token
 * and an upload's token. They're replaced before anything leaves the page.
 */
const OBFUSCATE = [
  { regex: '/draft/[^/?#\\s"\']+', replacement: '/draft/*' },
  { regex: '/api/uploads/[^/?#\\s"\']+', replacement: '/api/uploads/*' },
];

const clean = (value: string | undefined) => value?.trim() || undefined;

/**
 * The agent's settings from the environment, or null when any id is missing
 * or doesn't look like one, so a half-set environment loads nothing.
 */
export function newRelicConfig(env: {
  accountId?: string;
  licenseKey?: string;
  applicationId?: string;
  region?: string;
}): NewRelicConfig | null {
  const accountId = clean(env.accountId);
  const licenseKey = clean(env.licenseKey);
  const applicationId = clean(env.applicationId);
  if (!accountId || !licenseKey || !applicationId) return null;
  if (!/^\d+$/.test(accountId) || !/^\d+$/.test(applicationId)) return null;
  if (!/^[A-Za-z0-9-]+$/.test(licenseKey)) return null;
  const region = clean(env.region)?.toLowerCase() === 'eu' ? 'eu' : 'us';
  return { accountId, licenseKey, applicationId, region };
}

/**
 * The one inline script that sets the agent's config on window and then
 * adds the loader, so the loader can never run before its config.
 */
export function newRelicBootstrap(config: NewRelicConfig): string {
  const beacon = NEW_RELIC_BEACONS[config.region];
  const ids = {
    accountID: config.accountId,
    trustKey: config.accountId,
    agentID: config.applicationId,
    licenseKey: config.licenseKey,
    applicationID: config.applicationId,
  };
  const info = {
    beacon,
    errorBeacon: beacon,
    licenseKey: config.licenseKey,
    applicationID: config.applicationId,
    sa: 1,
  };
  const obfuscate = OBFUSCATE.map(
    ({ regex, replacement }) =>
      `{regex:new RegExp(${JSON.stringify(regex)},'g'),replacement:${JSON.stringify(replacement)}}`
  ).join(',');
  return [
    'window.NREUM=window.NREUM||{};',
    `NREUM.loader_config=${JSON.stringify(ids)};`,
    `NREUM.info=${JSON.stringify(info)};`,
    'NREUM.init={privacy:{cookies_enabled:false},',
    'distributed_tracing:{enabled:true},',
    'session_replay:{enabled:false},session_trace:{enabled:false},',
    `obfuscate:[${obfuscate}]};`,
    "(function(){var s=document.createElement('script');",
    `s.src='${NEW_RELIC_SCRIPT_ORIGIN}/nr-loader-spa-current.min.js';`,
    's.async=true;document.head.appendChild(s);})();',
  ].join('');
}

type Attributes = Record<string, string>;
type Agent = {
  noticeError?: (error: Error, attributes?: Attributes) => void;
};
type Scope = {
  newrelic?: Agent;
  setInterval: typeof setInterval;
  clearInterval: typeof clearInterval;
};

const RETRY_MS = 500;
const RETRY_FOR_MS = 15_000;
const MAX_QUEUED = 20;
const queued: { error: Error; attributes: Attributes }[] = [];
let timer: ReturnType<typeof setInterval> | null = null;

/**
 * Sends an error from one of the app's error pages to New Relic, with where
 * it was caught and Next.js's digest (the code the page shows the creator).
 * The agent loads after the page, so an early error waits up to 15 seconds
 * for it; with the agent off or blocked, nothing happens. Never throws.
 */
export function reportError(
  error: Error & { digest?: string },
  where: string,
  scope: Scope | undefined = typeof window === 'undefined'
    ? undefined
    : (window as unknown as Scope)
): void {
  if (!scope) return;
  try {
    const attributes: Attributes = { boundary: where };
    if (error.digest) attributes.digest = error.digest;
    if (scope.newrelic?.noticeError) {
      scope.newrelic.noticeError(error, attributes);
      return;
    }
    if (queued.length >= MAX_QUEUED) return;
    queued.push({ error, attributes });
    if (timer) return;
    const started = Date.now();
    timer = scope.setInterval(() => {
      const agent = scope.newrelic;
      if (agent?.noticeError) {
        for (const item of queued.splice(0))
          agent.noticeError(item.error, item.attributes);
      }
      if (!queued.length || Date.now() - started > RETRY_FOR_MS) {
        queued.length = 0;
        if (timer) scope.clearInterval(timer);
        timer = null;
      }
    }, RETRY_MS);
  } catch {
    // Reporting must never break the error page itself.
  }
}
