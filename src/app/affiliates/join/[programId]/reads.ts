import { AffiliatesApi, ApiVersion, referralLink } from '@buildbase/sdk';
import { buildbaseEnvironmentId } from '@levuche/kit';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import {
  type FanRow,
  fanRowFrom,
  invitedTo,
  type PublicProgram,
  readPublicProgram,
} from '@/lib/selling/affiliate-page';

/** How long Buildbase may take before the page says to try again. */
const TIMEOUT_MS = 4000;

const failed = (what: string, error: unknown) => {
  // The status only: the session id is a credential.
  console.error(
    JSON.stringify({
      message: what,
      status: (error as { status?: number }).status ?? null,
      error: error instanceof Error ? error.name : 'unknown',
    })
  );
  return 'unread' as const;
};

/** The program as anyone may read it; null when nobody new can join. */
export async function programNow(
  programId: string
): Promise<PublicProgram | null | 'unread'> {
  const orgId = buildbaseEnvironmentId(buildbase);
  if (!orgId) return null;
  try {
    return await readPublicProgram(
      { server: buildbase.serverUrl, orgId },
      programId,
      { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) }
    );
  } catch (error) {
    return failed('A program to join could not be read', error);
  }
}

/** Buildbase's affiliate calls as the signed-in person; null signed out. */
export async function asFan(): Promise<AffiliatesApi | null> {
  const sessionId = await currentSessionId();
  return sessionId
    ? new AffiliatesApi({
        serverUrl: buildbase.serverUrl,
        version: ApiVersion.V1,
        sessionId,
      })
    : null;
}

/** The signed-in person's own row in a program; null when they're not in it. */
export async function fanRow(
  programId: string
): Promise<FanRow | null | 'unread'> {
  const api = await asFan();
  if (!api) return null;
  try {
    return fanRowFrom(
      await api.mine({ programId, limit: 20 }, AbortSignal.timeout(TIMEOUT_MS)),
      programId
    );
  } catch (error) {
    return failed('A fan’s own row could not be read', error);
  }
}

/** Whether the page's owner invited this person, for a program only for those. */
export async function invited(programId: string): Promise<boolean> {
  const api = await asFan();
  if (!api) return false;
  try {
    return invitedTo(
      await api.myInvitations({ limit: 50 }, AbortSignal.timeout(TIMEOUT_MS)),
      programId
    );
  } catch (error) {
    failed('A fan’s invitations could not be read', error);
    return false;
  }
}

/** The page's address with the fan's code on it. */
export const fanLink = (home: string, code: string) => referralLink(home, code);
