/*
 * A link card or player that an agent adds is read from its link, the way
 * the editor reads a pasted one (page-editor.tsx, #5 and #255): a card's
 * title, line, picture and icon, a player's title and cover. Only where
 * the agent sent nothing of its own, and never a reason to refuse: a link
 * that can't be read, or reads used up, adds the section as sent.
 */
import type { McpToolContext } from '@buildbase/sdk/mcp';
import { isPlayerBlock } from '../blocks.ts';
import { linkCardDetails } from '../link-card-details.ts';
import { canFetchLink, fillLinkCard, fillPlayer } from '../link-details.ts';
import { linkReadsUsedUp } from '../limiters.ts';
import { playerDetails } from '../player-details.ts';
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
