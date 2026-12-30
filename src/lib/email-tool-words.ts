/*
 * The email tools a page can send its newsletter sign-ups on to (docs/SITES.md,
 * "Email tools"), and what a privacy policy should say about each. The one
 * list: the screen, the help and the page's own privacy text read it. No
 * imports that run, so the browser can use it too.
 *
 * `company` and `privacyUrl` are from each company's own privacy policy or
 * terms, read on 30 December 2026.
 */
import type { D1Database } from '@cloudflare/workers-types';

export interface EmailToolWords {
  id: string;
  /** What people call it. */
  name: string;
  /** The company behind it, by its legal name. */
  company: string;
  privacyUrl: string;
  /** What is sent to it and why, for the page's visitors. */
  sentence: string;
}

const sentence = (name: string, company: string) =>
  `When you sign up to our newsletter, we send your email address to ${name}, run by ${company}, which keeps our list and sends our emails.`;

export const EMAIL_TOOLS = [
  {
    id: 'mailchimp',
    name: 'Mailchimp',
    company: 'The Rocket Science Group LLC',
    privacyUrl: 'https://www.intuit.com/privacy/statement/',
    sentence: sentence('Mailchimp', 'The Rocket Science Group LLC'),
  },
  {
    id: 'kit',
    name: 'Kit',
    company: 'Kit Inc.',
    privacyUrl: 'https://kit.com/privacy',
    sentence: sentence('Kit', 'Kit Inc.'),
  },
  {
    id: 'mailerlite',
    name: 'MailerLite',
    // Which of the two depends on where the page's owner is billed.
    company: 'MailerLite Limited or MailerLite, Inc.',
    privacyUrl: 'https://www.mailerlite.com/legal/privacy-policy',
    sentence: sentence('MailerLite', 'MailerLite Limited or MailerLite, Inc.'),
  },
  {
    id: 'klaviyo',
    name: 'Klaviyo',
    company: 'Klaviyo, Inc.',
    privacyUrl: 'https://www.klaviyo.com/legal/privacy/privacy-notice',
    sentence: sentence('Klaviyo', 'Klaviyo, Inc.'),
  },
  {
    id: 'beehiiv',
    name: 'beehiiv',
    company: 'beehiiv Inc.',
    privacyUrl: 'https://www.beehiiv.com/privacy',
    sentence: sentence('beehiiv', 'beehiiv Inc.'),
  },
] as const satisfies readonly EmailToolWords[];

export type EmailToolId = (typeof EMAIL_TOOLS)[number]['id'];

export const isEmailTool = (value: unknown): value is EmailToolId =>
  EMAIL_TOOLS.some((tool) => tool.id === value);

export const emailTool = (id: EmailToolId): EmailToolWords =>
  EMAIL_TOOLS.find((tool) => tool.id === id)!;

/**
 * The ids of the tools a page's sign-ups go to, in EMAIL_TOOLS' order. One
 * that stopped counts until it's disconnected: people it already got are
 * still there, and those who sign up meanwhile go once it works again.
 */
export async function connectedEmailTools(
  db: D1Database,
  siteId: string
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT tool FROM email_tools
       WHERE site_id = ?1 AND connected_at IS NOT NULL`
    )
    .bind(siteId)
    .all<{ tool: string }>();
  const there = new Set(results.map(({ tool }) => tool));
  return EMAIL_TOOLS.filter(({ id }) => there.has(id)).map(({ id }) => id);
}

/** Those tools from one column of ids (findSite), known ones only, in order. */
export const readEmailTools = (ids: string | null | undefined) => {
  const there = new Set((ids ?? '').split(','));
  return EMAIL_TOOLS.filter(({ id }) => there.has(id)).map(({ id }) => id);
};

/**
 * What a page's visitors read about them under the Privacy policy its owner
 * wrote in Levuche, in the policies' own text format.
 */
export const emailToolsPolicy = (ids: readonly EmailToolId[]) =>
  [
    '## Where newsletter sign-ups go',
    ...ids.map((id) => {
      const { sentence, privacyUrl } = emailTool(id);
      return `${sentence} [Its privacy policy](${privacyUrl}).`;
    }),
  ].join('\n\n');
