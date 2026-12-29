'use server';

import { headers } from 'next/headers';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { readAllMembers } from '@/lib/selling';
import { endTogether, type EndedTogether } from '@/lib/selling/member-notices';
import { dropStop, goingOn, itemStop } from '@/lib/selling/member-stops';
import { ORDERS_READ_MAX } from '@/lib/selling/orders-view';
import { refuseAgentHeaders } from '@/lib/selling/person-only';
import { serviceMail } from '@/lib/selling/service-mail-settings';
import { database, siteAction } from '@/lib/sites';

const HEX24 = /^[0-9a-f]{24}$/;
const quiet = (what: string, error: unknown) =>
  console.error(what, error instanceof Error ? error.name : 'unknown');

/**
 * How many people pay for a membership, before it's taken off sale (#386).
 * Read with the person's own session, which Buildbase checks again. Null
 * when it can't say.
 */
export const membersOf = siteAction(
  'sell',
  {
    workspace: (workspaceId: string, _itemId: string) => workspaceId,
    refused: () => null,
    limited: false,
  },
  async (
    { site },
    _workspaceId: string,
    itemId: string
  ): Promise<number | null> => {
    try {
      const { members } = await readAllMembers({
        serverUrl: buildbase.serverUrl,
        sessionId: await currentSessionId(),
        workspaceId: site.workspaceId,
        max: ORDERS_READ_MAX,
      });
      return goingOn(members, itemId);
    } catch (error) {
      quiet('members of a membership: read', error);
      return null;
    }
  }
);

/**
 * Ends everyone's membership of an item taken off sale, each with the
 * period they paid for (#386). A person only, as every press that changes
 * what buyers pay for. Null when it couldn't be asked for.
 */
export const endMembersOf = siteAction(
  'sell',
  {
    workspace: (workspaceId: string, _itemId: string) => workspaceId,
    refused: () => null,
    limited: false,
  },
  async (
    { site },
    _workspaceId: string,
    itemId: string
  ): Promise<EndedTogether | null> => {
    try {
      refuseAgentHeaders(await headers());
      if (!HEX24.test(itemId)) return null;
      const user = await requireUser();
      return await endTogether(
        {
          DB: await database(),
          MEMBERSHIP_EXTRAS: process.env.MEMBERSHIP_EXTRAS,
        },
        serviceMail(),
        {
          workspaceId: site.workspaceId,
          itemId,
          by: user.id,
        }
      );
    } catch (error) {
      quiet('end a membership’s members', error);
      return null;
    }
  }
);

/** It's on sale again: whoever is a member now stays one. */
export const membershipOnSale = siteAction(
  'sell',
  {
    workspace: (workspaceId: string, _itemId: string) => workspaceId,
    refused: () => false,
    limited: false,
  },
  async ({ site }, _workspaceId: string, itemId: string): Promise<boolean> => {
    try {
      await dropStop(
        { DB: await database() },
        'item-gone',
        itemStop(site.workspaceId, itemId)
      );
      return true;
    } catch (error) {
      quiet('a membership on sale again', error);
      return false;
    }
  }
);
