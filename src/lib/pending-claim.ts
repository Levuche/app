import { cookies } from 'next/headers';
import { CLAIM_COOKIE } from '@/lib/claim-cookie';
import { claimableShowcase, type SharedShowcase } from '@/lib/showcase-store';
import { database } from '@/lib/sites';

/**
 * The showcase this browser pressed "Claim this page" on (#566), while its
 * share link still works and it's still a showcase that can be claimed
 * (not a permanent one); else null. Read by the
 * sign-in screen, which names the page being claimed, and by Your pages,
 * which sends a creator back to /claim first: Buildbase's own return
 * address lasts only ten minutes in the browser, and signing up with an
 * email code often takes longer, so sign-up can land anywhere.
 */
export async function pendingClaim(): Promise<SharedShowcase | null> {
  const token = (await cookies()).get(CLAIM_COOKIE)?.value;
  if (!token) return null;
  try {
    return await claimableShowcase(await database(), token);
  } catch (error) {
    // The sign-in screen must still show without the database.
    console.error(
      'Could not read the claim waiting in this browser',
      error instanceof Error ? error.name : 'unknown'
    );
    return null;
  }
}
