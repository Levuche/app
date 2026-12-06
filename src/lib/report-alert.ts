// An email to the Levuche team when a visitor reports a creator page (#33),
// sent through Buildbase's transactional email API with an org API key.
// Off until the owner sets both Worker secrets (docs/DEPLOY.md):
// BUILDBASE_API_TOKEN, an org API key whose role may create
// `emails_api_sends`, and REPORT_ALERT_TO, the team's inbox. At most one
// email per site a day (claimReportAlert in ./moderation.ts). The email
// names the site and the reason only: never the reporter's words, page or
// key, so nothing that could point to who reported it leaves the app.
import { buildbase } from './buildbase-config.ts';
import { siteAddress } from './handle.ts';
import {
  ALERTS_PER_DAY,
  REPORT_REASONS,
  type ReportReason,
} from './moderation.ts';
import { appUrl } from './site.ts';
import {
  type EmailConfig,
  emailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

export interface AlertConfig extends EmailConfig {
  /** The team inbox. */
  to: string;
  /** The app's address, for the link to the staff screen. */
  appUrl: string;
  /** At most this many sites alerted a day (REPORT_ALERTS_PER_DAY). */
  perDay: number;
}

/**
 * The alert's settings, or null when alerts are off. The secrets come from
 * the Worker's environment at run time; the addresses are the ones built
 * into the app (NEXT_PUBLIC_*), since a Worker's environment doesn't hold
 * the build's settings.
 */
export function alertConfig(
  env: Record<string, string | undefined> = process.env,
  urls = { serverUrl: buildbase.serverUrl, appUrl }
): AlertConfig | null {
  const email = emailConfig(env, urls.serverUrl);
  const to = env.REPORT_ALERT_TO?.trim();
  if (!email || !to || !/^[^\s@]+@[^\s@]+$/.test(to)) return null;
  const perDay = Number(env.REPORT_ALERTS_PER_DAY);
  return {
    ...email,
    to,
    appUrl: urls.appUrl.replace(/\/+$/, ''),
    perDay: Number.isInteger(perDay) && perDay > 0 ? perDay : ALERTS_PER_DAY,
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
    subject: `Page reported: ${siteAddress(input.handle)}`,
    text: [
      `A visitor reported ${siteAddress(input.handle)}: ${reason}.`,
      open,
      `See it and decide what to do: ${input.appUrl}/staff`,
      'You get one email per site a day, however many reports come in.',
    ].join('\n\n'),
  };
}

/**
 * Sends the alert (./transactional-email.ts). Never throws: a report is
 * already saved before this runs, and a failed email only logs a line with
 * Buildbase's status. `key` makes a retry of the same alert send nothing
 * twice.
 */
export function sendReportAlert(
  config: AlertConfig,
  message: { subject: string; text: string },
  key: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  return sendTransactionalEmail(
    config,
    { to: config.to, ...message },
    key,
    'report-alert-failed',
    fetchFn
  );
}
