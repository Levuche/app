import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { GuideLink } from '@/components/guide-link';
import { bannerToneClasses } from '@/lib/app-ui';
import {
  type Action,
  ACTIONS,
  type Need,
  roleName,
  WHO_CAN,
} from '@/lib/permissions';

/** Who to ask when something isn't theirs to change: the owner by name. */
export function askWho(ownerName: string | null) {
  return ownerName
    ? `Ask ${ownerName}, the owner, or an admin`
    : 'Ask the owner or an admin';
}

/** The words of the read-only notice, for a status line that holds text. */
export const readOnlyWords = (ownerName: string | null, thing = 'this page') =>
  `You can look at ${thing}, but not change it. ${askWho(ownerName)} if something needs changing.`;

/**
 * The one notice for someone who can look at a page but not change it
 * (#436), on every screen a viewer can open: it says so and who to ask,
 * with the team guide beside it (#440).
 */
export function ReadOnlyNotice({
  ownerName,
  thing,
}: {
  ownerName: string | null;
  /** What they're looking at, when not the page: "this policy". */
  thing?: string;
}) {
  return (
    <div
      data-read-only-notice
      className={cn(
        'font-app text-app-body rounded-app-lg flex flex-wrap items-center gap-x-2 gap-y-1 px-4 py-3',
        bannerToneClasses.info
      )}
    >
      <p className="m-0">{readOnlyWords(ownerName, thing)}</p>
      <GuideLink guide="team" className="-ml-3" />
    </div>
  );
}

/**
 * Where a control is hidden for their role, a short line saying who can
 * (#436), from permissions.ts's WHO_CAN.
 */
export function WhoCan({
  action,
  className,
}: {
  action: Action;
  className?: string;
}) {
  return (
    <p data-who-can={action} className={className ?? 'text-lv-text-2 m-0'}>
      {WHO_CAN[action]}
    </p>
  );
}

/**
 * Their role on the page, as a small chip beside its tabs (#436). Not for
 * the owner of a page only they work on, where it would say nothing new,
 * and not on a phone, where the four tabs need the width; Settings → Team
 * says it there.
 */
export function RoleChip({
  role,
  isOwner,
  team,
}: {
  role: string;
  isOwner: boolean;
  /** Whether anyone else works on the page. */
  team: boolean;
}) {
  if (!role || (isOwner && !team)) return null;
  return (
    <span
      data-role-chip={isOwner ? 'owner' : role}
      className="bg-lv-surface-2 text-lv-text text-app-small hidden items-center rounded-full px-3 py-1 font-semibold whitespace-nowrap sm:inline-flex"
    >
      <span className="sr-only">Your role: </span>
      {roleName(role, isOwner)}
    </span>
  );
}

/**
 * Shows a control only to those who may take its action (#436), and to
 * everyone else the line saying who can, or `fallback` (null for nothing).
 * `access` is getSite's answer, so the screen and the server action it
 * calls (siteAction) ask the same question of the same list. With no
 * children it's only the line, where a control hides itself.
 */
export function Allowed({
  access,
  action,
  fallback,
  children = null,
}: {
  access: { may: (need: Need) => boolean };
  action: Action;
  fallback?: ReactNode;
  children?: ReactNode;
}) {
  if (access.may(ACTIONS[action])) return children;
  return fallback === undefined ? <WhoCan action={action} /> : fallback;
}
