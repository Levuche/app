// One email through Buildbase's transactional email API
// (POST /api/v1/server/emails/send), with the org API key in the Worker
// secret BUILDBASE_API_TOKEN, whose API role may create `emails_api_sends`
// (docs/DEPLOY.md). Used by the team's report alert (./report-alert.ts),
// the creator's billing email (./billing-email.ts) and the own-domain
// reminders (./domain-reminders.ts). Never throws: whatever
// the email is about is already saved before it runs, and a failed send
// only logs a label and Buildbase's status, never the address or the text.
import { buildbase } from './buildbase-config.ts';

export interface EmailConfig {
  /** Buildbase's API, as the app's sign-in uses. */
  serverUrl: string;
  /** `<orgId>:<secret>`. */
  token: string;
}

/**
 * The key and server, or null when sending is off (no key, or not shaped
 * like `<orgId>:<secret>`). The key comes from the Worker's environment at
 * run time; the server address is the one built into the app.
 */
export function emailConfig(
  env: Record<string, string | undefined> = process.env,
  serverUrl = buildbase.serverUrl
): EmailConfig | null {
  const token = env.BUILDBASE_API_TOKEN?.trim();
  if (!token || !token.includes(':')) return null;
  return { serverUrl: serverUrl.replace(/\/+$/, ''), token };
}

/** An email written by the app: plain text, and the same as HTML if given. */
export interface TextEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  /**
   * A one-time sign-in link: Buildbase sends it as sign-in mail, so its link
   * goes as written, not through click tracking (which would copy the link
   * into the tracking address), and someone who unsubscribed still gets it.
   * Nothing else may set it.
   */
  signIn?: true;
  /**
   * A notice about what the person pays, such as a free trial about to be
   * charged: it reaches someone who unsubscribed. Never for anything else,
   * and only where Buildbase takes it (./selling/member-extras.ts).
   */
  mandatory?: true;
  /**
   * Who it is from, when that isn't Levuche: the name shown as the sender
   * and where a reply goes. The sending address stays Levuche's own.
   */
  fromName?: string;
  replyTo?: string;
  /**
   * Where the mailbox's own unsubscribe button posts (`List-Unsubscribe`),
   * for news to a list Levuche keeps. Buildbase's own lists don't change.
   */
  unsubscribeUrl?: string;
}

/**
 * An email from one of Levuche's Buildbase templates (Emails > Templates),
 * with its merge tags in `data`. The template's id differs between dev and
 * production, so it comes from the Worker's settings, never the code.
 */
export interface TemplateEmail {
  to: string;
  templateId: string;
  data: Record<string, string>;
}

export type Email = TextEmail | TemplateEmail;

/**
 * What Buildbase answered: its status, 0 when it couldn't be reached, and
 * the refusal's code when it gave one (such as RECIPIENT_SUPPRESSED).
 */
export interface EmailAnswer {
  status: number;
  code: string | null;
}

/** Whether Buildbase took the email. */
export const emailTaken = ({ status }: EmailAnswer) =>
  status >= 200 && status < 300;

/**
 * Sends one email and answers what Buildbase said, for a caller that must
 * tell one refusal from another. Logs nothing and never throws.
 */
export async function askToSend(
  config: EmailConfig,
  email: Email,
  key: string,
  fetchFn: typeof fetch = fetch
): Promise<EmailAnswer> {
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
        body: JSON.stringify(
          'templateId' in email
            ? {
                to: { email: email.to },
                templateId: email.templateId,
                data: email.data,
              }
            : {
                to: { email: email.to },
                subject: email.subject,
                text: email.text,
                ...(email.html ? { html: email.html } : {}),
                ...(email.signIn ? { category: 'auth' } : {}),
                ...(email.mandatory ? { mandatory: true } : {}),
                ...(email.fromName ? { fromName: email.fromName } : {}),
                ...(email.replyTo ? { replyTo: email.replyTo } : {}),
                ...(email.unsubscribeUrl
                  ? { unsubscribeUrl: email.unsubscribeUrl }
                  : {}),
              }
        ),
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (response.ok) return { status: response.status, code: null };
    const body = (await response.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    return {
      status: response.status,
      code: typeof body?.code === 'string' ? body.code : null,
    };
  } catch {
    return { status: 0, code: null };
  }
}

/**
 * Sends one email, plain text or from a template. `key` (Buildbase's
 * idempotency key) makes a retry of the same email within 24 hours send
 * nothing twice. `label` names the failure in the logs. False when
 * Buildbase refused it (such as RECIPIENT_SUPPRESSED 422 or
 * SEND_LIMIT_REACHED 429) or couldn't be reached.
 */
export async function sendTransactionalEmail(
  config: EmailConfig,
  email: Email,
  key: string,
  label: string,
  fetchFn: typeof fetch = fetch
): Promise<boolean> {
  const answer = await askToSend(config, email, key, fetchFn);
  if (emailTaken(answer)) return true;
  console.error(label, answer.status || 'network');
  return false;
}
