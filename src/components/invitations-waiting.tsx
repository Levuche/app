'use client';

import type { IWorkspace } from '@buildbase/sdk';
import { PendingInvitations, useMyInvitations } from '@buildbase/sdk/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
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
 * Signed in with no pages yet (#435). Someone who was invited sees their
 * invitations first, with making their own page below; anyone else goes on
 * to make a page, as before. Following an invitation link (`joining`) stays
 * here, so Buildbase's invitation screen can open over it.
 */
export function NoPagesYet({ joining }: { joining: boolean }) {
  const router = useRouter();
  const land = useLandOnPage();
  const { invitations, loading } = useMyInvitations();
  const waiting = invitations.length > 0;

  useEffect(() => {
    if (!loading && !waiting && !joining) router.replace('/new');
  }, [loading, waiting, joining, router]);

  if (!waiting && !joining)
    return (
      <p role="status" className="m-0">
        Opening…
      </p>
    );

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
