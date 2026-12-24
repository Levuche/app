/*
 * A fan asked to join a page's own affiliate program whose owner says yes
 * to each person (app#1022): the owner and admins hear of it by email, so
 * nobody waits unseen. Buildbase's `affiliate.joined` says who joined; only
 * the program and whether they wait are read here, never the person, and
 * nothing is kept. A program that isn't a Levuche page's own (Levuche's
 * affiliate program) tells nobody. Buildbase queues one email for one key,
 * so an event sent again sends nothing twice. Never throws. Relative
 * imports only.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { siteAddress } from '../handle.ts';
import { noticeRecipients } from '../notice-recipients.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from '../transactional-email.ts';
import { isProgramId } from './owner-affiliates.ts';
import { sellingTabPath } from './tabs.ts';

export const FAN_JOINED = 'affiliate.joined';

export interface FanWaiting {
  eventId: string;
  programId: string;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** The program someone waits to join, or null when nobody waits. */
export function fanWaitingFrom(parsed: unknown): FanWaiting | null {
  const body = record(parsed);
  const affiliate = record(record(body.data).affiliate);
  return body.event === FAN_JOINED &&
    typeof body.id === 'string' &&
    affiliate.status === 'pending' &&
    isProgramId(affiliate.programId)
    ? { eventId: body.id, programId: affiliate.programId }
    : null;
}

/** The email: which page, what to do and where. */
export const fanWaitingMessage = (handle: string, url: string) => ({
  subject: `Someone wants to share ${siteAddress(handle)}`,
  text: [
    'Hi,',
    `Someone asked to join the affiliate program on your page ${siteAddress(handle)}. They can’t earn until you say yes.`,
    `See who it is and answer them in Levuche: ${url}`,
  ].join('\n\n'),
});

export type FanWaitingResult =
  'sent' | 'off' | 'no-page' | 'no-address' | 'failed';

/** Tells the page's owner and admins that a fan waits for their yes. */
export async function tellFanWaiting(
  db: D1Database,
  waiting: FanWaiting,
  {
    config,
    appUrl,
    fetchFn = fetch,
  }: { config: EmailConfig | null; appUrl: string; fetchFn?: typeof fetch }
): Promise<FanWaitingResult> {
  let result: FanWaitingResult;
  try {
    result = await tell();
  } catch {
    result = 'failed';
  }
  console.log(
    JSON.stringify({
      message: 'Email to a page’s owner: a fan waits',
      id: waiting.eventId,
      result,
    })
  );
  return result;

  async function tell(): Promise<FanWaitingResult> {
    if (!config) return 'off';
    const page = await db
      .prepare(
        `SELECT s.workspace_id AS workspaceId, h.handle
         FROM owner_programs p
         JOIN sites s ON s.id = p.site_id AND s.status != 'deleted'
         JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE p.program_id = ?1`
      )
      .bind(waiting.programId)
      .first<{ workspaceId: string; handle: string }>();
    if (!page) return 'no-page';
    const to = await noticeRecipients(
      config,
      page.workspaceId,
      fetchFn,
      'fan-waiting-failed'
    );
    if (!to.length) return 'no-address';
    const message = fanWaitingMessage(
      page.handle,
      `${appUrl}${sellingTabPath(page.workspaceId, 'affiliates')}?state=pending`
    );
    let sent = false;
    for (const [n, address] of to.entries())
      if (
        await sendTransactionalEmail(
          config,
          { to: address, ...message },
          `fan-waiting-${waiting.eventId}-${n}`,
          'fan-waiting-failed',
          fetchFn
        )
      )
        sent = true;
    return sent ? 'sent' : 'failed';
  }
}
