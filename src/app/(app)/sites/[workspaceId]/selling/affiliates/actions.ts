'use server';

import { AffiliatesApi, ApiVersion } from '@buildbase/sdk';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import {
  keepOwnerPrograms,
  ownerProgramsFrom,
} from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { database, siteAction } from '@/lib/sites';
import { affiliateTermsFor } from './terms';

const TIMEOUT_MS = 5000;

/**
 * Keeps which programs are the page's and which are open (app#1022), read
 * from Buildbase with the person's own session, which checks them again:
 * the join page names the page by it, and the page's footer links to its
 * affiliate page while one is open. Nothing the browser sent is kept.
 * False when it couldn't be done, so the screen can say so.
 */
export const keepPageInStep = siteAction(
  'seeSales',
  {
    workspace: (workspaceId: string) => workspaceId,
    refused: () => false,
    limited: false,
  },
  // The page comes from the guard's answer, never from the argument.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async ({ site }, _workspaceId: string): Promise<boolean> => {
    if (
      !ownerAffiliatesOn(process.env) ||
      (await affiliateTermsFor(site)) !== 'agreed'
    )
      return false;
    const sessionId = await currentSessionId();
    if (!sessionId) return false;
    try {
      const api = new AffiliatesApi({
        serverUrl: buildbase.serverUrl,
        version: ApiVersion.V1,
        sessionId,
      });
      const programs = ownerProgramsFrom(
        await api.programs(
          site.workspaceId,
          { limit: 50 },
          AbortSignal.timeout(TIMEOUT_MS)
        )
      );
      await keepOwnerPrograms(await database(), site.id, programs);
      return true;
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'A page’s affiliate programs were not read',
          status: (error as { status?: number }).status ?? null,
          error: error instanceof Error ? error.name : 'unknown',
        })
      );
      return false;
    }
  }
);
