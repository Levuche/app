/**
 * The note a selling section carries before it's on sale (#193, #188):
 * "Not on sale yet", and "· added by your assistant" when an AI agent
 * added it. Picking a product doesn't change it: only a Put on sale press
 * that still holds (the publish checks' sales, `onSale`) does. The
 * editor's list of sections and the Publish screen's list of what agents
 * changed show it. Worked out from the draft, the checks and the agents'
 * changes (agent_changes), never stored.
 */
import { isSellingBlock } from '../blocks.ts';
import type { AgentChange } from '../db.ts';
import { CREATOR_SELLING_WORDS } from '../selling-copy.ts';

/** The section's note, or null when it isn't a selling section waiting. */
export function saleNote(
  block: { type: string; props: unknown },
  addedByAgent: boolean,
  onSale = false
): string | null {
  if (!isSellingBlock(block.type) || onSale) return null;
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
