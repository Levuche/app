/**
 * The note a selling section carries before it's on sale (#193): "Not on
 * sale yet", and "· added by your assistant" when an AI agent added it.
 * The editor's list of sections and the Publish screen's list of what
 * agents changed show it; the sale card (#189) takes over once the creator
 * picks a product. Worked out from the draft and the agents' changes
 * (agent_changes), never stored.
 */
import { isSellingBlock } from '../blocks.ts';
import type { AgentChange } from '../db.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';
import { sellOf } from './gates.ts';

/** The section's note, or null when it isn't a selling section waiting. */
export function saleNote(
  block: { type: string; props: unknown },
  addedByAgent: boolean
): string | null {
  if (!isSellingBlock(block.type) || sellOf(block.props) !== undefined)
    return null;
  const words = CREATOR_SELLING_WORDS.saleCard;
  return addedByAgent ? words.addedByAssistant : words.notOnSaleYet;
}

/** The sections an AI agent added, from the agents' changes. */
export const addedByAgents = (changes: readonly AgentChange[]) =>
  new Set(
    changes.flatMap((change) =>
      change.action === 'added' && change.blockId ? [change.blockId] : []
    )
  );
