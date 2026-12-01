// An email to the Levuche team when a visitor reports a creator page (#33),
// sent through Buildbase's transactional email API with an org API key.
// Off until the owner sets both Worker secrets (docs/DEPLOY.md):
// BUILDBASE_API_TOKEN, an org API key whose role may create
// `emails_api_sends`, and REPORT_ALERT_TO, the team's inbox. At most one
// email per site a day (claimReportAlert in ./moderation.ts). The email
// names the site and the reason only: never the reporter's words, page or
// key, so nothing that could point to who reported it leaves the app.
import { REPORT_REASONS, type ReportReason } from './moderation.ts';

export interface AlertConfig {
  /** Buildbase's API, as the app's sign-in uses. */
  serverUrl: string;
  /** `<orgId>:<secret>`. */
  token: string;
  /** The team inbox. */
  to: string;
  /** The app's address, for the link to the staff screen. */
  appUrl: string;
}

/** The alert's settings, or null when alerts are off. */
export function alertConfig(
  env: Record<string, string | undefined> = process.env
): AlertConfig | null {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  const to = env.REPORT_ALERT_TO?.trim();
  if (!token || !token.includes(':') || !to || !/^[^\s@]+@[^\s@]+$/.test(to))
    return null;
  return {
    serverUrl: (
      env.NEXT_PUBLIC_BUILDBASE_SERVER_URL?.trim() ||
      'https://api.console.buildbase.app'
    ).replace(/\/+$/, ''),
    token,
    to,
    appUrl: (
      env.NEXT_PUBLIC_APP_URL?.trim() || 'https://app.levuche.com'
    ).replace(/\/+$/, ''),
  };
}

/** The email: the site, the reason, how many reports are open, and where to look. */
export function alertMessage(input: {
  handle: string;
  reason: ReportReason;
  openReports: number;
  appUrl: string;
}) {
  const reason = REPORT_REASONS[input.reason];
  const open =
    input.openReports === 1
      ? 'It has 1 open report.'
      : `It has ${input.openReports} open reports.`;
  return {
    subject: `Page reported: ${input.handle}.levuche.page`,
    text: [
      `A visitor reported ${input.handle}.levuche.page: ${reason}.`,
      open,
      `See it and decide what to do: ${input.appUrl}/staff`,
      'You get one email per site a day, however many reports come in.',
    ].join('\n\n'),
  };
}

/**
 * Sends the alert. Never throws: a report is already saved before this
 * runs, and a failed email only logs a line with Buildbase's status.
 * `key` makes a retry of the same alert send nothing twice.
 */
export async function sendReportAlert(
  config: AlertConfig,
  message: { subject: string; text: string },
  key: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/v1/server/emails/send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.token}`,
          'content-type': 'application/json',
          'idempotency-key': key,
        },
        body: JSON.stringify({
          to: { email: config.to },
          subject: message.subject,
          text: message.text,
        }),
      }
    );
    if (response.ok) return true;
    console.error('report-alert-failed', response.status);
    return false;
  } catch {
    console.error('report-alert-failed', 'network');
    return false;
  }
}
