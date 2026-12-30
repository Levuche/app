// The sites Worker's timer for email tools: sends on the sign-ups that are
// due, and emails a page's owner and admins once when a tool stops taking
// them. Never logs a key or a person.
import type { D1Database } from '@cloudflare/workers-types';
import {
  sendSignups,
  type StoppedFor,
  type ToolSettings,
} from './email-tools.ts';
import { emailTool, type EmailToolId } from './email-tool-words.ts';
import { tellTeam } from './event-send-run.ts';
import type { SendSettings } from './event-sends.ts';
import type { EmailConfig } from './transactional-email.ts';

const WHY: Record<StoppedFor, (tool: string) => string> = {
  key: (tool) =>
    `${tool} no longer accepts the key Levuche has. It may have ended or been deleted there.`,
  access: (tool) =>
    `The key Levuche has for ${tool} isn’t allowed to add people to your list.`,
  list: (tool) => `The list you picked in ${tool} isn’t there any more.`,
};

/** The words of the email about a tool that stopped. */
export function toolStoppedMessage(
  tool: EmailToolId,
  why: StoppedFor,
  page: string,
  link: string
) {
  const { name } = emailTool(tool);
  return {
    subject: `New sign-ups on ${page} no longer reach ${name}`,
    text: [
      WHY[why](name),
      'No sign-up is lost: they’re all under Answers in Levuche. Those of the last 30 days go to your list once it works again.',
      why === 'list'
        ? `Choose another list here: ${link}`
        : `Connect ${name} again here: ${link}`,
    ].join('\n\n'),
  };
}

/** The most emails about stopped tools one run sends. */
const TOLD_AT_ONCE = 10;

type RunSettings = SendSettings & ToolSettings & { config: EmailConfig | null };

export async function runEmailTools(
  db: D1Database,
  settings: RunSettings
): Promise<{ sent: number; failed: number; told: number }> {
  const run = await sendSignups(db, settings);
  return { ...run, told: await tellStopped(db, settings) };
}

async function tellStopped(db: D1Database, settings: RunSettings) {
  const { config } = settings;
  if (!config) return 0;
  // Marked first: a run that breaks tells nobody twice.
  const { results } = await db
    .prepare(
      `UPDATE email_tools SET told_at = ?1 WHERE id IN (
         SELECT id FROM email_tools
         WHERE stopped_at IS NOT NULL AND told_at IS NULL
           AND connected_at IS NOT NULL
         ORDER BY stopped_at LIMIT ?2
       ) RETURNING id, site_id AS siteId, tool, stopped_at AS stoppedAt,
         stopped_for AS why`
    )
    .bind((settings.now?.() ?? new Date()).toISOString(), TOLD_AT_ONCE)
    .all<{
      id: string;
      siteId: string;
      tool: EmailToolId;
      stoppedAt: string;
      why: StoppedFor;
    }>();
  for (const { id, siteId, tool, stoppedAt, why } of results)
    await tellTeam(db, { ...settings, config }, siteId, {
      label: 'email-tool-stopped',
      key: `email-tool-stopped-${id}-${stoppedAt}`,
      screen: 'email-tools',
      message: (page, link) => toolStoppedMessage(tool, why, page, link),
    });
  return results.length;
}
