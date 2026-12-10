// Pictures of a page taken on the server (app#743), for a showcase story's
// cover and screenshots: one call to Cloudflare's browser service (Browser
// Run, formerly Browser Rendering) per screen size, through its REST API.
// Server code only.
//
// It's switched off until the owner turns it on, because the browser
// service may cost money: it needs two Worker secrets,
// SCREENSHOTS_ACCOUNT_ID (the Cloudflare account the browser runs in) and
// SCREENSHOTS_API_TOKEN (a token with only Account > Browser Rendering >
// Edit), set with `npx wrangler secret put` (docs/DEPLOY.md). Without both,
// screenshotsOpen is false and make_showcase_story saves its draft with no
// pictures, saying so. No Worker binding, no new package: nothing runs or
// costs anything while the secrets are unset.
//
// Plain TypeScript with no imports, so it's tested in node
// (src/lib/page-screenshots.test.ts) with a fetch of the test's own.

/** The three screens a story shows a page on, as showcase stories name them. */
export const SHOT_DEVICES = ['computer', 'tablet', 'phone'] as const;
export type ShotDevice = (typeof SHOT_DEVICES)[number];

/** Each screen's window, in CSS pixels, and how sharp its picture is. */
export const SHOT_SIZES: Record<
  ShotDevice,
  { width: number; height: number; deviceScaleFactor: number }
> = {
  computer: { width: 1440, height: 900, deviceScaleFactor: 1 },
  tablet: { width: 820, height: 1180, deviceScaleFactor: 2 },
  phone: { width: 390, height: 844, deviceScaleFactor: 2 },
};

export interface ScreenshotConfig {
  accountId?: string;
  token?: string;
  fetch?: typeof fetch;
}

/** The config from the environment (the app's Worker or `next start`). */
export function screenshotConfig(
  env: Record<string, string | undefined> = process.env
): ScreenshotConfig {
  return {
    accountId: env.SCREENSHOTS_ACCOUNT_ID?.trim() || undefined,
    token: env.SCREENSHOTS_API_TOKEN?.trim() || undefined,
  };
}

/** Whether the server can take pictures here: both secrets are set. */
export const screenshotsOpen = (config: ScreenshotConfig) =>
  Boolean(config.accountId && config.token);

/** Takes one picture of a page on one screen; throws ScreenshotError. */
export type Shooter = (url: string, device: ShotDevice) => Promise<Uint8Array>;

export class ScreenshotError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const API = 'https://api.cloudflare.com/client/v4';

/**
 * A shooter on Cloudflare's browser service, or null while it's switched
 * off. Each call is one browser visit: the page loads until the network is
 * quiet (fonts and pictures in), then the first screen is kept as a PNG.
 */
export function cloudflareShooter(config: ScreenshotConfig): Shooter | null {
  if (!screenshotsOpen(config)) return null;
  const run = config.fetch ?? fetch;
  return async (url, device) => {
    const response = await run(
      `${API}/accounts/${encodeURIComponent(config.accountId ?? '')}/browser-rendering/screenshot`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          url,
          viewport: SHOT_SIZES[device],
          gotoOptions: { waitUntil: 'networkidle0', timeout: 30_000 },
          screenshotOptions: { type: 'png', fullPage: false },
        }),
      }
    );
    const type = response.headers.get('content-type') ?? '';
    if (response.ok && type.startsWith('image/'))
      return new Uint8Array(await response.arrayBuffer());
    // A refusal comes as JSON: { success: false, errors: [{ message }] }.
    const said = await response
      .json()
      .then(
        (body: { errors?: { message?: string }[] }) =>
          body.errors
            ?.map((e) => e.message)
            .filter(Boolean)
            .join(' ') ?? ''
      )
      .catch(() => '');
    throw new ScreenshotError(
      response.status === 401 || response.status === 403
        ? 'Cloudflare refused the screenshots token. Ask the owner to check it has Browser Rendering Edit (docs/DEPLOY.md).'
        : response.status === 429
          ? 'Cloudflare’s browser is busy or this account has used its browser time. Try again in a minute.'
          : `Cloudflare couldn’t take the picture${said ? `: ${said}` : ` (${response.status})`}.`,
      response.status
    );
  };
}
