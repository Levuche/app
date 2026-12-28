'use server';

import { ApiVersion, CouponsApi } from '@buildbase/sdk';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { codesUntil, readAllCodes } from '@/lib/selling/codes';
import { keepCodesUntil } from '@/lib/selling/codes-until';
import { discountCodesOn } from '@/lib/selling/switches';
import { database, siteAction } from '@/lib/sites';

const TIMEOUT_MS = 8000;

/**
 * Keeps until when the page has a code that works (#263), read from
 * Buildbase with the person's own session, which checks them again: its
 * buy pages ask for a code only while it has one. Nothing the browser sent
 * is kept. False when it couldn't be done, so the screen can say so.
 */
export const keepCodesInStep = siteAction(
  'seeSales',
  {
    workspace: (workspaceId: string) => workspaceId,
    refused: () => false,
    limited: false,
  },
  // The page comes from the guard's answer, never from the argument.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async ({ site }, _workspaceId: string): Promise<boolean> => {
    if (!discountCodesOn(process.env)) return false;
    const sessionId = await currentSessionId();
    if (!sessionId) return false;
    try {
      const api = new CouponsApi({
        serverUrl: buildbase.serverUrl,
        version: ApiVersion.V1,
        sessionId,
      });
      const codes = await readAllCodes(
        api,
        site.workspaceId,
        AbortSignal.timeout(TIMEOUT_MS)
      );
      await keepCodesUntil(await database(), site.id, codesUntil(codes));
      return true;
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'A page’s discount codes were not read',
          status: (error as { status?: number }).status ?? null,
          error: error instanceof Error ? error.name : 'unknown',
        })
      );
      return false;
    }
  }
);
