/**
 * Meta's Conversions API for Levuche's own sign-ups (docs/DEPLOY.md,
 * "Meta ads: pixel and Conversions API").
 *
 * Buildbase fires `sign_up` in the browser, and its Meta Pixel sends
 * `CompleteRegistration` from there. Ad blockers and Safari's limits hide
 * some of those, and Buildbase's servers send money events only. So the app
 * sends the same sign-up to Meta from its own server, with the browser's
 * event id, and Meta counts the two as one.
 *
 * Buildbase's `user.registered` webhook can't do it: its data is the user's
 * id, email and name only, with no event id, no `_fbp` and no consent
 * (UserRegisteredWebhookData in @buildbase/sdk 1.18). So the browser hands
 * the event id to /api/conversions/sign-up the moment `sign_up` fires, and
 * that route sends it.
 *
 * Only with the visitor's yes to marketing cookies (the `bb_consent` cookie
 * the cookie banner keeps on levuche.com), only Levuche's own sign-ups, and
 * never a creator's buyers: their sales happen on levuche.page, which runs
 * no script and loads no pixel.
 *
 * Pure apart from fetch and Web Crypto, so the browser can read the consent
 * check and `npm test` covers the rest.
 */

/** The Graph API version the events go to. Meta keeps each for two years. */
export const GRAPH_API_VERSION = 'v24.0';

/** Where the browser posts the sign-up's event id. */
export const SIGN_UP_ROUTE = '/api/conversions/sign-up';

/** The cookie the SDK's cookie banner keeps the visitor's answer in. */
export const CONSENT_COOKIE = 'bb_consent';

export interface MetaConfig {
  pixelId: string;
  token: string;
  /** Events Manager's Test events code, set on dev while testing only. */
  testEventCode?: string;
}

/**
 * The pixel and its Conversions API token from the Worker's environment
 * (META_PIXEL_ID, the secret META_CAPI_TOKEN, and META_TEST_EVENT_CODE on dev
 * while testing). Null when either is missing: nothing is sent.
 */
export function metaConfig(
  env: Record<string, string | undefined> = process.env
): MetaConfig | null {
  const pixelId = env.META_PIXEL_ID?.trim() ?? '';
  const token = env.META_CAPI_TOKEN?.trim() ?? '';
  if (!/^\d{5,20}$/.test(pixelId) || !token) return null;
  const testEventCode = env.META_TEST_EVENT_CODE?.trim() || undefined;
  return { pixelId, token, testEventCode };
}

/**
 * True only when the visitor said yes to marketing cookies. The SDK writes
 * the answer as `v1.a<0|1>.m<0|1>` (docs/TRACKING-STORAGE.md in the SDK).
 * No answer, a no, or anything else is no.
 */
export function marketingConsent(value: string | null | undefined): boolean {
  if (!value) return false;
  let text = value;
  try {
    text = decodeURIComponent(value);
  } catch {
    return false;
  }
  return /^v1\.a[01]\.m1$/.test(text.trim());
}

/** One cookie's value from a Cookie header (or document.cookie). */
export function readCookie(
  header: string | null | undefined,
  name: string
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/**
 * The SDK's event ids are random strings; anything else is refused, so the
 * route never forwards text it didn't expect.
 */
export function validEventId(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_.:-]{8,128}$/.test(value)
    ? value
    : null;
}

/**
 * The page the sign-up happened on, as Meta wants it: the app's own origin
 * and the path, never the query (the sign-in's one-time code is there) or
 * the fragment. Anything not on `appOrigin` becomes the app's home.
 */
export function eventSourceUrl(value: unknown, appOrigin: string): string {
  const home = `${appOrigin}/`;
  if (typeof value !== 'string') return home;
  try {
    const url = new URL(value);
    if (url.origin !== appOrigin) return home;
    return `${url.origin}${url.pathname}`;
  } catch {
    return home;
  }
}

/** Meta's `_fbp` and `_fbc` cookies look like `fb.<n>.<time>.<value>`. */
function metaCookie(value: string | undefined): string | undefined {
  return value && /^fb\.\d\.\d{10,13}\.[\w.-]{1,512}$/.test(value)
    ? value
    : undefined;
}

/** Lower-case hex SHA-256, as Meta wants personal fields hashed. */
export async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface SignUpFacts {
  eventId: string;
  /** Unix seconds. */
  eventTime: number;
  url: string;
  userId: string;
  email?: string;
  /** The `_fbp` and `_fbc` cookies Meta's pixel set, when it loaded. */
  fbp?: string;
  fbc?: string;
  userAgent?: string;
  ip?: string;
}

/**
 * The body for `POST /<pixel>/events`: one CompleteRegistration with the
 * browser's event id. The email and user id go hashed, never plain.
 */
export async function completeRegistrationBody(
  facts: SignUpFacts,
  testEventCode?: string
) {
  const email = facts.email?.trim();
  return {
    data: [
      {
        event_name: 'CompleteRegistration',
        event_time: facts.eventTime,
        event_id: facts.eventId,
        action_source: 'website',
        event_source_url: facts.url,
        user_data: {
          em: email ? [await sha256(email)] : undefined,
          external_id: [await sha256(facts.userId)],
          fbp: metaCookie(facts.fbp),
          fbc: metaCookie(facts.fbc),
          client_user_agent: facts.userAgent || undefined,
          client_ip_address: facts.ip || undefined,
        },
      },
    ],
    ...(testEventCode ? { test_event_code: testEventCode } : {}),
  };
}

/**
 * Sends the sign-up to Meta. True when Meta took it. Never throws, and
 * never logs the token, the body or anything about the person.
 */
export async function sendCompleteRegistration(
  config: MetaConfig,
  facts: SignUpFacts,
  fetcher: typeof fetch = fetch
): Promise<boolean> {
  try {
    const res = await fetcher(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${config.pixelId}/events`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.token}`,
        },
        body: JSON.stringify(
          await completeRegistrationBody(facts, config.testEventCode)
        ),
        signal: AbortSignal.timeout(8000),
      }
    );
    if (res.ok) return true;
    console.error(
      JSON.stringify({
        message: 'Meta refused the sign-up conversion',
        status: res.status,
      })
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not send the sign-up conversion to Meta',
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
  }
  return false;
}
