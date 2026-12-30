'use client';

import { useGuestUpgrade } from '@buildbase/sdk/react';
import { useSay } from '@/components/app-words';
import { isAuthConfigured } from '@/lib/buildbase-config';
import { GUEST_WORDS } from '@/lib/guest';
import { EMAIL_STEP_WORDS as words } from '@/lib/guest-upgrade';
import { GuestEmailStep } from './guest-email-step';

/**
 * Save my page (Publish with `?save=1`) for a page that can't be bought yet,
 * because something on it still needs a fix (#1260): the same email and
 * code, with no checkout after. Keeping a page never waits for it to be
 * finished; only buying and publishing do. Draws nothing for anyone who
 * already has an account.
 */
export function GuestSave({ workspaceId }: { workspaceId: string }) {
  return isAuthConfigured ? <SdkGuestSave workspaceId={workspaceId} /> : null;
}

function SdkGuestSave({ workspaceId }: { workspaceId: string }) {
  const upgrade = useGuestUpgrade();
  const say = useSay();
  // Stays for the "saved" line once the guest is an account.
  if (!upgrade.isGuest && upgrade.step !== 'done') return null;
  return (
    <section
      aria-labelledby="save-page"
      data-guest-keep-page
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <h2 id="save-page" className="text-app-heading m-0 font-semibold">
        {say(GUEST_WORDS.save)}
      </h2>
      {upgrade.step === 'done' ? (
        <p className="m-0" role="status">
          {say(words.saved)}
        </p>
      ) : (
        <GuestEmailStep
          workspaceId={workspaceId}
          upgrade={upgrade}
          title={words.saveTitle}
          continueLabel={words.saveConfirm}
          autoFocus
          onDone={() => undefined}
        />
      )}
    </section>
  );
}
