// Cloudflare for SaaS (#591, #593): the custom hostnames on the levuche.page
// zone that let a creator's own domain reach the sites Worker, and the DNS
// read that proves the domain is theirs first. Server code only.
//
// It needs two Worker secrets, CLOUDFLARE_SAAS_TOKEN (a token with only
// Zone > SSL and Certificates > Edit on levuche.page) and
// CLOUDFLARE_SAAS_ZONE_ID (docs/DEPLOY.md). Without them own domains are
// closed on that address. DOMAINS_STANDIN=1 (e2e/e2e.env, local dev)
// answers every call with a stand-in instead: a domain with "unverified"
// in it has no TXT record, one with "waiting" in it never gets ready, and
// any other is ready at once.
//
// Plain TypeScript with no imports beyond ./domains.ts, so it's tested in
// node (src/lib/cloudflare-saas.test.ts) with a fetch of the test's own.

import { verifyName, verifyValue } from './domains.ts';

export interface SaasConfig {
  token?: string;
  zoneId?: string;
  standIn?: boolean;
  fetch?: typeof fetch;
}

/** What the dashboard reads about a hostname. */
export interface Hostname {
  id: string;
  status: string;
  sslStatus: string;
  /** Cloudflare's own words when something is wrong, else null. */
  problem: string | null;
}

/** The config from the environment (the app's Worker or `next start`). */
export function saasConfig(
  env: Record<string, string | undefined> = process.env
) {
  return {
    token: env.CLOUDFLARE_SAAS_TOKEN?.trim() || undefined,
    zoneId: env.CLOUDFLARE_SAAS_ZONE_ID?.trim() || undefined,
    standIn: env.DOMAINS_STANDIN === '1',
  } satisfies SaasConfig;
}

/** Whether own domains can be connected on this address. */
export const domainsOpen = (config: SaasConfig) =>
  config.standIn === true || Boolean(config.token && config.zoneId);

const API = 'https://api.cloudflare.com/client/v4';
const DOH = 'https://cloudflare-dns.com/dns-query';

interface CloudflareHostname {
  id: string;
  hostname: string;
  status?: string;
  ssl?: { status?: string; validation_errors?: { message?: string }[] };
  verification_errors?: string[];
}

function read(result: CloudflareHostname): Hostname {
  const problem =
    result.ssl?.validation_errors?.find((one) => one.message)?.message ??
    result.verification_errors?.[0] ??
    null;
  return {
    id: result.id,
    status: result.status ?? 'pending',
    sslStatus: result.ssl?.status ?? 'initializing',
    problem: problem ? String(problem).slice(0, 300) : null,
  };
}

function standIn(hostname: string): Hostname {
  const waiting = hostname.includes('waiting');
  return {
    id: `standin-${hostname}`,
    status: waiting ? 'pending' : 'active',
    sslStatus: waiting ? 'pending_validation' : 'active',
    problem: null,
  };
}

/** Thrown when Cloudflare refuses or can't be reached; message is safe to log. */
export class SaasError extends Error {
  readonly code: number | null;
  constructor(message: string, code: number | null = null) {
    super(message);
    this.code = code;
  }
}

async function call<T>(
  config: SaasConfig,
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  if (!config.token || !config.zoneId)
    throw new SaasError('Own domains are not set up on this address');
  const res = await (config.fetch ?? fetch)(
    `${API}/zones/${config.zoneId}${path}`,
    {
      method,
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    }
  );
  const json = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    result?: T;
    errors?: { code?: number; message?: string }[];
  };
  if (!res.ok || json.success === false) {
    const error = json.errors?.[0];
    throw new SaasError(
      `Cloudflare answered ${res.status}: ${error?.message ?? 'no reason'}`,
      error?.code ?? null
    );
  }
  return json.result as T;
}

/**
 * Asks Cloudflare for the hostname, with a certificate it validates over
 * HTTP once the CNAME points at us. When the zone already has it (a retry
 * after a lost answer), that one is read instead. No custom_metadata: the
 * zone's plan refuses it (code 1413, Enterprise only).
 */
export async function addHostname(
  config: SaasConfig,
  hostname: string
): Promise<Hostname> {
  if (config.standIn) return standIn(hostname);
  try {
    return read(
      await call<CloudflareHostname>(config, 'POST', '/custom_hostnames', {
        hostname,
        ssl: {
          method: 'http',
          type: 'dv',
          settings: { min_tls_version: '1.2' },
        },
      })
    );
  } catch (error) {
    // 1406: "Duplicate custom hostname found".
    if (error instanceof SaasError && error.code === 1406) {
      const found = await findHostname(config, hostname);
      if (found) return found;
    }
    throw error;
  }
}

/** The zone's hostname by name, or null. */
export async function findHostname(
  config: SaasConfig,
  hostname: string
): Promise<Hostname | null> {
  if (config.standIn) return standIn(hostname);
  const list = await call<CloudflareHostname[]>(
    config,
    'GET',
    `/custom_hostnames?hostname=${encodeURIComponent(hostname)}`
  );
  const found = list.find((one) => one.hostname === hostname);
  return found ? read(found) : null;
}

/** The hostname's status now, or null when Cloudflare no longer has it. */
export async function readHostname(
  config: SaasConfig,
  id: string,
  hostname: string
): Promise<Hostname | null> {
  if (config.standIn) return standIn(hostname);
  try {
    return read(
      await call<CloudflareHostname>(
        config,
        'GET',
        `/custom_hostnames/${encodeURIComponent(id)}`
      )
    );
  } catch (error) {
    if (error instanceof SaasError && /answered 404/.test(error.message))
      return null;
    throw error;
  }
}

/** Removes the hostname; gone already counts as removed. */
export async function removeHostname(config: SaasConfig, id: string) {
  if (config.standIn) return;
  try {
    await call(config, 'DELETE', `/custom_hostnames/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof SaasError && /answered 404/.test(error.message))
      return;
    throw error;
  }
}

/**
 * Whether `_levuche.<hostname>` holds the page's TXT value, read through
 * Cloudflare's DNS over HTTPS. False when it doesn't (yet) or DNS can't be
 * read: the creator presses Check again.
 */
export async function ownsDomain(
  config: SaasConfig,
  hostname: string,
  code: string
): Promise<boolean> {
  if (config.standIn) return !hostname.includes('unverified');
  try {
    const res = await (config.fetch ?? fetch)(
      `${DOH}?name=${encodeURIComponent(verifyName(hostname))}&type=TXT`,
      {
        headers: { Accept: 'application/dns-json' },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) return false;
    const body = (await res.json()) as { Answer?: { data?: string }[] };
    const want = verifyValue(code);
    return (body.Answer ?? []).some(
      (answer) =>
        typeof answer.data === 'string' &&
        answer.data.replace(/"\s*"/g, '').replace(/"/g, '').trim() === want
    );
  } catch {
    return false;
  }
}
