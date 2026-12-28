/*
 * A link card or player that an agent adds is read from its link, the way
 * the editor reads a pasted one (page-editor.tsx, #5 and #255): a card's
 * title, line, picture and icon, a player's title and cover. Only where
 * the agent sent nothing of its own, and never a reason to refuse: a link
 * that can't be read, or reads used up, adds the section as sent.
 *
 * A section that shows something from another site (blocks.ts READ_BLOCKS:
 * a GitHub profile, a channel's videos, a package) has nothing to show
 * until the app reads it, and Publish waits for it. The editor has a button
 * for that; an agent's section is read here as it's added, and again when
 * its link changes or nothing was kept yet. One that can't be read is saved
 * all the same, and the answer says why.
 */
import type { McpToolContext } from '@buildbase/sdk/mcp';
import { isPlayerBlock, notReadYet, readyProps } from '../blocks.ts';
import { linkCardDetails } from '../link-card-details.ts';
import { canFetchLink, fillLinkCard, fillPlayer } from '../link-details.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import { playerDetails } from '../player-details.ts';
import { sectionDetails } from '../section-details.ts';
import { type AgentContext, agentActor } from './tools.ts';

/** The link a new section of `kind` reads, or undefined when it reads none. */
export function linkToRead(
  kind: string,
  props: Record<string, unknown>
): string | undefined {
  const link =
    kind === 'link-card'
      ? props.href
      : isPlayerBlock(kind)
        ? (props.url ?? props.video)
        : undefined;
  return typeof link === 'string' && canFetchLink(link) ? link : undefined;
}

/**
 * `props` with what its link says filled in, or as they were. `filled` says
 * whether anything was added.
 */
export async function fillFromLink(
  ctx: McpToolContext<AgentContext>,
  siteId: string,
  kind: string,
  props: Record<string, unknown>
): Promise<{ props: Record<string, unknown>; filled: boolean }> {
  const link = linkToRead(kind, props);
  const { db, files } = ctx.custom;
  if (!link || !files) return { props, filled: false };
  const by = agentActor(ctx).userId;
  try {
    if (await linkReadsUsedUp(by)) return { props, filled: false };
    const next =
      kind === 'link-card'
        ? await linkCardDetails(db, files, { siteId, by, link }).then(
            (read) => read && fillLinkCard(props, read, '')
          )
        : await playerDetails(db, files, { siteId, by, link }).then(
            (read) => read && fillPlayer(props, read)
          );
    return next ? { props: next, filled: true } : { props, filled: false };
  } catch {
    return { props, filled: false };
  }
}

/** What an answer says when a section was read from its own site. */
export const READ_NOW =
  'What it shows was read from its own site just now. Levuche reads it again by itself while the page is live.';

/** What an answer says when it couldn't be, and what to do. */
const notReadWords = (why: string) =>
  `${why} The section is saved but has nothing to show yet, and Publish waits for it. Call update_section with its link to read it again, or remove it.`;

/** Whether a section still has to be read from its own site before it shows. */
export function needsReading(
  kind: string,
  props: Record<string, unknown>
): boolean {
  const unread = notReadYet(kind);
  return unread !== null && readyProps(kind, props).missing.includes(unread);
}

/**
 * `props` with what the section shows read from its own site, when it needs
 * it (`needsReading`). `why` says what stopped the read, for the answer.
 */
export async function readForAgent(
  ctx: McpToolContext<AgentContext>,
  siteId: string,
  kind: string,
  props: Record<string, unknown>
): Promise<{ props: Record<string, unknown>; read: boolean; why?: string }> {
  if (!needsReading(kind, props)) return { props, read: false };
  const missed = (why: string) => ({
    props,
    read: false,
    why: notReadWords(why),
  });
  const { db, files, webFetch } = ctx.custom;
  if (!files) return missed('Links can’t be read here right now.');
  const by = agentActor(ctx).userId;
  try {
    if (await linkReadsUsedUp(by))
      return missed('Too many links read at once. Wait a minute.');
    const got = await sectionDetails(kind, props, {
      db,
      bucket: files,
      siteId,
      by,
      fetch: webFetch,
    });
    if ('error' in got) return missed(got.error);
    return {
      props: {
        ...props,
        data: got.data,
        updatedAt: new Date().toISOString(),
      },
      read: true,
    };
  } catch {
    return missed('That site didn’t answer.');
  }
}

/** What a tool's answer adds about the read, if anything. */
export const readAnswer = (got: { read: boolean; why?: string }) => ({
  ...(got.read ? { read_now: READ_NOW } : {}),
  ...(got.why ? { not_read: got.why } : {}),
});
