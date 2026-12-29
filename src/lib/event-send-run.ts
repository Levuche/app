// The sites Worker's timer for events to other apps: tries what's due again,
// and emails a page's owner and admins once when an address is stopped.
// Never logs an address or a person.
import type { D1Database } from '@cloudflare/workers-types';
import { eventSendsOn, sendDue, type SendSettings } from './event-sends.ts';
import { noticeRecipients } from './notice-recipients.ts';
import {
  type EmailConfig,
  sendTransactionalEmail,
} from './transactional-email.ts';

/** The words of the email about a stopped address. */
export function stoppedMessage(host: string, page: string, link: string) {
  return {
    subject: `${page} stopped sending events to ${host}`,
    text: [
      `${page} sends events to an address you gave at ${host}. That address stopped taking them, so Levuche stopped sending.`,
      'If you still want them, check the other app is switched on, then choose Start again.',
      `Open it here: ${link}`,
    ].join('\n\n'),
  };
}

/** The most emails about stopped addresses one run sends. */
const TOLD_AT_ONCE = 10;

export async function runEventSends(
  db: D1Database,
  settings: SendSettings & {
    on: string | undefined;
    config: EmailConfig | null;
  }
): Promise<{ sent: number; failed: number; told: number }> {
  if (!eventSendsOn(settings.on ?? '')) return { sent: 0, failed: 0, told: 0 };
  const run = await sendDue(db, settings);
  return { ...run, told: await tellStopped(db, settings) };
}

/** Emails each page's owner and admins about an address that stopped, once. */
async function tellStopped(
  db: D1Database,
  settings: SendSettings & { config: EmailConfig | null }
) {
  const { config } = settings;
  if (!config) return 0;
  // Marked first: a run that breaks tells nobody twice.
  const { results } = await db
    .prepare(
      `UPDATE event_addresses SET told_at = ?1 WHERE id IN (
         SELECT id FROM event_addresses
         WHERE paused_at IS NOT NULL AND told_at IS NULL
         ORDER BY paused_at LIMIT ?2
       ) RETURNING id, site_id AS siteId, url, paused_at AS pausedAt`
    )
    .bind((settings.now?.() ?? new Date()).toISOString(), TOLD_AT_ONCE)
    .all<{ id: string; siteId: string; url: string; pausedAt: string }>();
  for (const { id, siteId, url, pausedAt } of results) {
    const site = await db
      .prepare(
        `SELECT s.workspace_id AS workspaceId, h.handle FROM sites s
         JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
         WHERE s.id = ?1 AND s.status != 'deleted'`
      )
      .bind(siteId)
      .first<{ workspaceId: string; handle: string }>();
    if (!site) continue;
    const to = await noticeRecipients(
      config,
      site.workspaceId,
      settings.fetchFn,
      'event-send-stopped-members'
    );
    for (const [n, address] of to.entries())
      await sendTransactionalEmail(
        config,
        {
          to: address,
          ...stoppedMessage(
            new URL(url).hostname,
            settings.addressOf?.(site.handle) ?? site.handle,
            `${settings.appUrl.replace(/\/+$/, '')}/sites/${site.workspaceId}/other-apps`
          ),
        },
        `event-stopped-${id}-${pausedAt}-${n}`,
        'event-send-stopped-email',
        settings.fetchFn
      );
  }
  return results.length;
}
