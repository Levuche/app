// The email to a page's owner when someone leaves its team (#441).
// Buildbase emails the person who left, but nobody tells the owner, who
// would otherwise only find out by opening the team list. The leave itself
// is done first (src/app/(app)/sites/[workspaceId]/leave-actions.ts), and
// this runs after the answer, so the leave stands however the email goes.
//
// The owner's address is read with the org API key, as the billing email
// does (./billing-email.ts): the app keeps no emails itself. Off when
// BUILDBASE_API_TOKEN isn't set. Never throws, and logs only the outcome,
// never an address or a name.
//
// No Next.js and relative imports only, so it's tested in plain Node
// (src/lib/team-email.test.ts).
import { creatorAddress } from './billing-email.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

/** What became of the email (logged). */
export type LeftEmailResult =
  /** Buildbase queued it (or answered a repeat of the same key). */
  | 'sent'
  /** No org API key: these emails are off. */
  | 'off'
  /** No owner address could be read, or the owner is the one who left. */
  | 'no-address'
  /** Buildbase refused the send or couldn't be reached. */
  | 'failed';

/** One line of someone's own text, short enough for a subject. */
function oneLine(value: string, max: number) {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** How the owner knows who left: their name and address, or either. */
export function whoLeft(person: {
  name?: string | null;
  email?: string | null;
}) {
  const name = oneLine(person.name ?? '', 60);
  const email = oneLine(person.email ?? '', 254);
  if (name && email && name !== email) return `${name} (${email})`;
  return name || email || 'A teammate';
}

/** The email: who left which page, and where the team is. */
export function leftMessage(input: {
  who: string;
  pageName: string;
  teamUrl: string;
}) {
  const page = oneLine(input.pageName, 80) || 'your page';
  return {
    subject: `${input.who} left ${page}`,
    text: [
      'Hi,',
      `${input.who} left the team of your page ${page}, so they can no longer open or change it. Nothing on the page changed.`,
      `To see who’s on the team, or invite someone, open the page’s Settings, then Team: ${input.teamUrl}`,
    ].join('\n\n'),
  };
}

export interface LeftEmailInput {
  workspaceId: string;
  pageName: string;
  /** The person who left, from their profile. */
  leaver: { id: string; name?: string | null; email?: string | null };
  /** The app's address, without a trailing slash. */
  appUrl: string;
  /** When they left, for the idempotency key. */
  at?: number;
}

/**
 * Tells the page's owner that someone left. Buildbase's idempotency key
 * names the page, the person and the minute, so a retry sends nothing
 * twice. Never throws.
 */
export async function tellOwnerLeft(
  input: LeftEmailInput,
  config: EmailConfig | null,
  fetchFn: typeof fetch = fetch
): Promise<LeftEmailResult> {
  let result: LeftEmailResult;
  try {
    result = await tell();
  } catch {
    result = 'failed';
  }
  console.log(JSON.stringify({ message: 'Team email: someone left', result }));
  return result;

  async function tell(): Promise<LeftEmailResult> {
    if (!config) return 'off';
    const to = await creatorAddress(config, input.workspaceId, fetchFn);
    const own = input.leaver.email?.trim().toLowerCase();
    if (!to || (own && to.toLowerCase() === own)) return 'no-address';
    const minute = Math.floor((input.at ?? Date.now()) / 60_000);
    const sent = await sendTransactionalEmail(
      config,
      {
        to,
        ...leftMessage({
          who: whoLeft(input.leaver),
          pageName: input.pageName,
          teamUrl: `${input.appUrl}/sites/${encodeURIComponent(input.workspaceId)}/settings#team`,
        }),
      },
      `team-left-${input.workspaceId}-${input.leaver.id}-${minute}`,
      'team-email-failed',
      fetchFn
    );
    return sent ? 'sent' : 'failed';
  }
}
