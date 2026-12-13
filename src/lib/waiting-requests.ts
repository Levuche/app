// Agents' requests waiting on the signed-in person, or asked by their own
// agent, on one page or across their pages (#786). The pages that show them
// (Start selling, the editor, Publish, the page's overview, Your pages and
// /agents) all read them here, so each shows the same list the same way.
import { cache } from 'react';
import { agentRequests } from '@/lib/agent/requests';
import type { Seat } from '@/lib/agent/routing';
import { toConfirm, waitingItems, type WaitingItem } from '@/lib/agent/waiting';
import { bb, requireUser } from '@/lib/buildbase';
import { allowed, type Membership } from '@/lib/permissions';
import { database } from '@/lib/sites';

/** A person's place on a page, for routing, from Buildbase's answer. */
export const seatOf = (me: Membership): Seat => ({
  isOwner: me.isOwner === true,
  canSell: allowed(me, 'sell'),
});

/**
 * The signed-in person's place on a page, asked of Buildbase once per
 * request; null when they aren't on its team or Buildbase didn't answer.
 */
export const seatOn = cache(
  async (workspaceId: string | null): Promise<Seat | null> => {
    if (!workspaceId || !/^[0-9a-f]{24}$/.test(workspaceId)) return null;
    const me = await bb.workspace
      .permissions(workspaceId)
      .catch((): Membership => ({ role: '', isOwner: false }));
    return me.role ? seatOf(me) : null;
  }
);

/**
 * The waiting requests this person may see on these pages, with their seat
 * on each (given, or asked of Buildbase). Never stops the page that asks:
 * when the list can't be read, it's empty.
 */
export async function waitingRequests(
  pages: readonly { workspaceId: string; seat?: Seat | null }[]
): Promise<WaitingItem[]> {
  if (pages.length === 0) return [];
  try {
    const user = await requireUser();
    const seats = new Map<string, Seat | null>();
    await Promise.all(
      pages.map(async ({ workspaceId, seat }) => {
        seats.set(
          workspaceId,
          seat === undefined ? await seatOn(workspaceId) : seat
        );
      })
    );
    const requests = await agentRequests(await database()).waitingOn(
      pages.map((page) => page.workspaceId)
    );
    return waitingItems(requests, user.id, seats);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not read waiting agent requests',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return [];
  }
}

/** How many requests wait on this person, by page. */
export function countsByPage(items: readonly WaitingItem[]) {
  const counts = new Map<string, number>();
  for (const item of items)
    if (item.canConfirm && item.workspaceId)
      counts.set(item.workspaceId, (counts.get(item.workspaceId) ?? 0) + 1);
  return counts;
}

export { toConfirm };
