// The sites Worker's timer for events to other apps: tries what's due again,
// and emails a page's owner and admins once when an address is stopped.
// Never logs an address or a person.
import type { D1Database } from '@cloudflare/workers-types';
import { sendDue, type SendSettings } from './event-sends.ts';
import { readRecipients } from './notice-recipients.ts';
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
  settings: SendSettings & { config: EmailConfig | null }
): Promise<{ sent: number; failed: number; told: number }> {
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
    await tellTeam(db, { ...settings, config }, siteId, {
      label: 'event-send-stopped',
      key: `event-stopped-${id}-${pausedAt}`,
      screen: 'other-apps',
      message: (page, link) =>
        stoppedMessage(new URL(url).hostname, page, link),
    });
  }
  return results.length;
}

/**
 * Emails a page's owner and admins, read now, that something they connected
 * stopped (an address here, an email tool in email-tool-run.ts), with the
 * link to its screen. Says whether anyone was found: `nobody` for a page that
 * was deleted or a team with no address, `unread` when the team couldn't be
 * read now, so asking again later may find them.
 */
export async function tellTeam(
  db: D1Database,
  settings: SendSettings & { config: EmailConfig },
  siteId: string,
  about: {
    /** Named in the log when it fails, never with a person. */
    label: string;
    /** The same for the same stop, so nobody gets it twice. */
    key: string;
    /** Where to put it right: the end of the screen's address. */
    screen: string;
    message: (page: string, link: string) => { subject: string; text: string };
  }
): Promise<'told' | 'nobody' | 'unread'> {
  const site = await db
    .prepare(
      `SELECT s.workspace_id AS workspaceId, h.handle FROM sites s
       JOIN handles h ON h.site_id = s.id AND h.kind = 'site'
       WHERE s.id = ?1 AND s.status != 'deleted'`
    )
    .bind(siteId)
    .first<{ workspaceId: string; handle: string }>();
  if (!site) return 'nobody';
  const { config, fetchFn } = settings;
  const to = await readRecipients(
    config,
    site.workspaceId,
    fetchFn,
    `${about.label}-members`
  );
  if (!to) return 'unread';
  const words = about.message(
    settings.addressOf?.(site.handle) ?? site.handle,
    `${settings.appUrl.replace(/\/+$/, '')}/sites/${site.workspaceId}/${about.screen}`
  );
  for (const [n, address] of to.entries())
    await sendTransactionalEmail(
      config,
      { to: address, ...words },
      `${about.key}-${n}`,
      `${about.label}-email`,
      fetchFn
    );
  return to.length ? 'told' : 'nobody';
}
