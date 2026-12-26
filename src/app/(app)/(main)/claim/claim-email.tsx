'use client';

import { useGuestUpgrade } from '@buildbase/sdk/react';
import { isAuthConfigured } from '@/lib/buildbase-config';
import { GUEST_WORDS } from '@/lib/guest';
import { GuestEmailStep } from '../../sites/[workspaceId]/guest-email-step';

/**
 * In place of Pay and claim for a guest (#1276): their email and the code
 * first, as at Buy. Once the code is taken the screen is drawn again for an
 * account, with Pay and claim. The server refuses a guest's claim on its
 * own (claimShowcase). `workspaceId` is the newest page they made, which
 * comes along if the email turns out to have an account.
 */
export function ClaimEmail({ workspaceId }: { workspaceId: string | null }) {
  return (
    <div data-claim-email-first className="flex flex-col gap-3">
      <p className="m-0 font-semibold">{GUEST_WORDS.claim}</p>
      {isAuthConfigured ? <SdkClaimEmail workspaceId={workspaceId} /> : null}
    </div>
  );
}

function SdkClaimEmail({ workspaceId }: { workspaceId: string | null }) {
  const upgrade = useGuestUpgrade();
  return (
    <GuestEmailStep
      workspaceId={workspaceId}
      upgrade={upgrade}
      continueLabel="Continue"
      onDone={() => undefined}
    />
  );
}
