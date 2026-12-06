'use client';

import type { IWorkspace } from '@buildbase/sdk';
import { PendingInvitations } from '@buildbase/sdk/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PlusIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';

/** Accepting lands on the page's Home, which says once what the role allows. */
function useLandOnPage() {
  const router = useRouter();
  return (workspace: IWorkspace) => {
    router.push(`/sites/${workspace._id}?done=joined`);
    router.refresh();
  };
}

/**
 * Invitations waiting for the signed-in person (#435), on Your pages and on
 * a page's Home: Buildbase's own list, with Accept and Decline, and nothing
 * at all when none is waiting. The invitation link itself opens Buildbase's
 * invitation screen over any page.
 */
export function InvitationsWaiting() {
  const land = useLandOnPage();
  return (
    <PendingInvitations
      hideWhenEmpty
      title="Invited to work on a page"
      description="Accept to work on it with the role you were given."
      onAccepted={land}
    />
  );
}

/**
 * Signed in with no pages yet (#435), with an invitation waiting or an
 * invitation link open (Your pages decides which on the server, and sends
 * everyone else on to make a page). Invitations come first, with making
 * their own page below; an invitation link stays here, so Buildbase's
 * invitation screen can open over it.
 */
export function NoPagesYet({ waiting }: { waiting: boolean }) {
  const land = useLandOnPage();
  return (
    <div data-no-pages-yet className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-title m-0">
        {waiting ? 'You’re invited' : 'Your pages'}
      </h1>
      {waiting ? (
        <PendingInvitations
          title={null}
          description="Accept to work on the page with the role you were given."
          onAccepted={land}
        />
      ) : null}
      <Link
        href="/new"
        className={buttonClasses(waiting ? 'outline' : 'primary', 'self-start')}
      >
        <PlusIcon />
        {waiting ? 'Or make your own page' : 'Make a page'}
      </Link>
    </div>
  );
}
