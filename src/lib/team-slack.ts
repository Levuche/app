// The Levuche team's Slack channel: a post there each time a lead's status
// changes, by a team member, by an agent for one, or by Levuche itself from
// the showcase (claimed, expired, page linked). Posts go to one Slack
// incoming webhook, set by the owner as the Worker secret
// TEAM_SLACK_WEBHOOK_URL (docs/DEPLOY.md); with none set nothing is sent.
// A post that fails is logged and dropped: it never stops the change.
// No Next.js here, so it's tested on its own (team-slack.test.ts).

import { STATUS_NAMES, type LeadActor, type LeadStatus } from './leads.ts';
import { appUrl } from './site.ts';

/** Only a whole Slack incoming webhook: anything else is never called. */
const WEBHOOK =
  /^https:\/\/hooks\.slack\.com\/services\/[^/?#\s]+\/[^/?#\s]+\/[^/?#\s]+$/;

/** How long a post may take before it's given up. */
const TIMEOUT_MS = 3_000;

export interface LeadMove {
  leadId: string;
  /** The lead's name, as on the leads screen. */
  name: string;
  from: LeadStatus;
  to: LeadStatus;
  actor: LeadActor;
  /** The reason typed with the move, or what Levuche says happened. */
  note?: string | null;
}

/** Slack's own escaping for text it shows (`&`, `<` and `>`). */
const escape = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const clip = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max - 1)}…` : value;

/** Who moved it, in words. */
function who(actor: LeadActor) {
  if (actor.via === 'system') return 'Levuche, from the showcase';
  const person = actor.name?.trim()
    ? escape(clip(actor.name.trim(), 80))
    : 'a team member';
  return actor.via === 'agent' ? `an agent for ${person}` : person;
}

/** The post for one move, in Slack's text format. */
export function leadMoveText(move: LeadMove, app = appUrl) {
  const link = `${app}/staff/leads/${encodeURIComponent(move.leadId)}`;
  const name = escape(clip(move.name.replace(/[\r\n|]+/g, ' ').trim(), 120));
  const lines = [
    `*<${link}|${name || 'A lead'}>*: ${STATUS_NAMES[move.from]} → *${STATUS_NAMES[move.to]}*`,
    `By ${who(move.actor)}`,
  ];
  const note = move.note?.trim();
  if (note) lines.push(`> ${escape(clip(note.replace(/\s+/g, ' '), 300))}`);
  return lines.join('\n');
}

/**
 * Posts text to the team's Slack channel. Answers whether Slack took it;
 * false, without a call, when no webhook is set.
 */
export async function postToTeamSlack(
  text: string,
  url = process.env.TEAM_SLACK_WEBHOOK_URL,
  send: typeof fetch = fetch
): Promise<boolean> {
  const webhook = url?.trim();
  if (!webhook || !WEBHOOK.test(webhook)) return false;
  try {
    const response = await send(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, unfurl_links: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok)
      console.error(`The team's Slack post was refused (${response.status})`);
    return response.ok;
  } catch (error) {
    // Never the URL: it's a secret.
    console.error(
      'Could not post to the team’s Slack',
      error instanceof Error ? error.name : 'error'
    );
    return false;
  }
}

/** Tells the team's Slack channel a lead moved; never throws. */
export async function tellTeamLeadMoved(
  move: LeadMove,
  url?: string,
  send?: typeof fetch
) {
  if (move.from === move.to) return false;
  return postToTeamSlack(leadMoveText(move), url, send);
}
