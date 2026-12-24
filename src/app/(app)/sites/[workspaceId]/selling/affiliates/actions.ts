'use server';

import { AffiliatesApi, ApiVersion } from '@buildbase/sdk';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { siteAddress } from '@/lib/handle';
import {
  keepOwnerPrograms,
  type OwnerProgram,
  ownerProgramsFrom,
} from '@/lib/selling/owner-affiliates';
import { PROGRAM_PATH } from '@/lib/selling/affiliate-page';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { database, siteAction } from '@/lib/sites';
import { affiliateTermsFor } from './terms';

const TIMEOUT_MS = 5000;

export type JoinLinks =
  | {
      ok: true;
      programs: OwnerProgram[];
      /** The programs' own page on the creator's address. */
      page: string;
    }
  | { ok: false; error: string };

/**
 * The page's own programs, for their links to join (app#1022), read from
 * Buildbase with the person's own session, which checks them again. Which
 * page each program is for is kept from that answer (`owner_programs`), so
 * the join page can name the page: nothing the browser sent is.
 */
export const joinLinks = siteAction(
  'seeSales',
  {
    workspace: (workspaceId: string) => workspaceId,
    refused: (whoCan): JoinLinks => ({ ok: false, error: whoCan }),
    limited: false,
  },
  // The page comes from the guard's answer, never from the argument.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async ({ site }, _workspaceId: string): Promise<JoinLinks> => {
    const failed: JoinLinks = { ok: false, error: '' };
    if (
      !ownerAffiliatesOn(process.env) ||
      (await affiliateTermsFor(site)) !== 'agreed'
    )
      return failed;
    const sessionId = await currentSessionId();
    if (!sessionId) return failed;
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
      return {
        ok: true,
        programs,
        page: `https://${siteAddress(site.handle)}/${PROGRAM_PATH}`,
      };
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'A page’s affiliate programs were not read',
          status: (error as { status?: number }).status ?? null,
          error: error instanceof Error ? error.name : 'unknown',
        })
      );
      return failed;
    }
  }
);
