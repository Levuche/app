// The sites Worker's timer for email tools: sends on the sign-ups that are
// due, and emails a page's owner and admins once when a tool stops taking
// them, and once when some were given up on. Never logs a key or a person.
import type { D1Database } from '@cloudflare/workers-types';
import {
  sendSignups,
  type SignupRun,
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

/** The words of the email about sign-ups that were given up on. */
export function gaveUpMessage(tool: EmailToolId, page: string, link: string) {
  const { name } = emailTool(tool);
  return {
    subject: `Some sign-ups on ${page} didn’t reach ${name}`,
    text: [
      `Levuche tried for about a day to add new sign-ups to your list in ${name}, and it didn’t take them. We’ve stopped trying with those.`,
      'No sign-up is lost: they’re all under Answers in Levuche. New ones are still sent.',
      `Once ${name} works again, choose Send all again here: ${link}`,
    ].join('\n\n'),
  };
}

/** The most emails of each kind one run sends. */
const TOLD_AT_ONCE = 10;

type RunSettings = SendSettings & ToolSettings & { config: EmailConfig | null };

export async function runEmailTools(
  db: D1Database,
  settings: RunSettings
): Promise<SignupRun & { told: number }> {
  const run = await sendSignups(db, settings);
  const stopped = await tellOnce(db, settings, 'stopped');
  const gaveUp = await tellOnce(db, settings, 'gaveUp');
  return { ...run, told: stopped + gaveUp };
}

/** What a team is emailed about: when it happened, and when they were told. */
const NEWS = {
  stopped: { at: 'stopped_at', told: 'told_at', label: 'email-tool-stopped' },
  gaveUp: {
    at: 'gave_up_at',
    told: 'gave_up_told_at',
    label: 'email-tool-gave-up',
  },
} as const;

/** Emails each page's owner and admins about it, once. How many pages. */
async function tellOnce(
  db: D1Database,
  settings: RunSettings,
  about: keyof typeof NEWS
) {
  const { config } = settings;
  if (!config) return 0;
  const { at, told, label } = NEWS[about];
  const now = (settings.now?.() ?? new Date()).toISOString();
  // Marked first: a run that breaks tells nobody twice. In any order, so
  // teams that can't be read never keep the others waiting.
  const { results } = await db
    .prepare(
      `UPDATE email_tools SET ${told} = ?1 WHERE id IN (
         SELECT id FROM email_tools
         WHERE ${at} IS NOT NULL AND ${told} IS NULL
           AND connected_at IS NOT NULL
         ORDER BY random() LIMIT ?2
       ) RETURNING id, site_id AS siteId, tool, ${at} AS happenedAt,
         stopped_for AS why`
    )
    .bind(now, TOLD_AT_ONCE)
    .all<{
      id: string;
      siteId: string;
      tool: EmailToolId;
      happenedAt: string;
      why: StoppedFor;
    }>();
  let pages = 0;
  for (const { id, siteId, tool, happenedAt, why } of results) {
    const answer = await tellTeam(db, { ...settings, config }, siteId, {
      label,
      key: `${label}-${id}-${happenedAt}`,
      screen: 'email-tools',
      message: (page, link) =>
        about === 'stopped'
          ? toolStoppedMessage(tool, why, page, link)
          : gaveUpMessage(tool, page, link),
    });
    if (answer === 'told') pages += 1;
    // Nobody was asked for an address, so nobody was told: the next run is.
    if (answer === 'unread')
      await db
        .prepare(
          `UPDATE email_tools SET ${told} = NULL WHERE id = ?1 AND ${told} = ?2`
        )
        .bind(id, now)
        .run();
  }
  return pages;
}
