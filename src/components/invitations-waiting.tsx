'use client';

import { PendingInvitations } from '@buildbase/sdk/react';
import Link from 'next/link';
import { PlusIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';

/**
 * Invitations waiting for the signed-in person (#435), on Your pages and on
 * a page's Home: Buildbase's own list, with Accept and Decline, and nothing
 * at all when none is waiting. Accepting lands on the page's Home
 * (buildbase-provider.tsx), which says once what the role allows. The
 * invitation link itself opens Buildbase's invitation screen over any page.
 */
export function InvitationsWaiting() {
  return (
    <PendingInvitations
      hideWhenEmpty
      title="Invited to work on a page"
      description="Accept to work on it with the role you were given."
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
export function NoPagesYet({
  waiting,
  note,
}: {
  waiting: boolean;
  /** Why a guest page didn't come along (#1112), if that's why they're here. */
  note?: string | null;
}) {
  return (
    <div data-no-pages-yet className="flex max-w-2xl flex-col gap-5">
      <h1 className="font-app-display text-app-title m-0">
        {waiting ? 'You’re invited' : 'Your pages'}
      </h1>
      {note ? (
        <p role="status" className="m-0" data-moved-note>
          {note}
        </p>
      ) : null}
      {waiting ? (
        <PendingInvitations
          title={null}
          description="Accept to work on the page with the role you were given."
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
