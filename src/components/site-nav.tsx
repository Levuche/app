import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  HelpIcon,
  HomeIcon,
  PencilIcon,
  PublishIcon,
  ShieldIcon,
} from '@/components/app-icons';
import { cn } from '@levuche/kit';

export type SiteScreen = 'overview' | 'publish' | 'policies';

interface Item {
  screen: SiteScreen | 'edit' | 'help';
  label: string;
  href: string;
  icon: ReactNode;
}

/**
 * The menu of a site's screens (#25): a column beside the screen on a
 * desktop, a row that wraps above it on a phone or tablet. Screens that
 * come with later releases (inbox, products, sales, handle and domain) join
 * it when they're built; team and billing open Buildbase's own screens from
 * the overview's Settings.
 */
export function SiteNav({
  workspaceId,
  current,
  canEdit,
}: {
  workspaceId: string;
  current: SiteScreen;
  canEdit: boolean;
}) {
  const base = `/sites/${workspaceId}`;
  const items: Item[] = [
    { screen: 'overview', label: 'Overview', href: base, icon: <HomeIcon /> },
    ...(canEdit
      ? [
          {
            screen: 'edit' as const,
            label: 'Edit site',
            href: `${base}/edit`,
            icon: <PencilIcon />,
          },
        ]
      : []),
    {
      screen: 'publish',
      label: canEdit ? 'Publish' : 'Versions',
      href: `${base}/publish`,
      icon: <PublishIcon />,
    },
    {
      screen: 'policies',
      label: 'Policies',
      href: `${base}/policies`,
      icon: <ShieldIcon />,
    },
    { screen: 'help', label: 'Help', href: '/help', icon: <HelpIcon /> },
  ];

  return (
    <nav aria-label="Site" data-site-nav className="lg:sticky lg:top-4">
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0 lg:flex-col">
        {items.map((item) => {
          const here = item.screen === current;
          return (
            <li key={item.screen}>
              <Link
                href={item.href}
                aria-current={here ? 'page' : undefined}
                className={cn(
                  'min-h-control rounded-tile text-body inline-flex w-full items-center gap-2 px-3 no-underline transition-colors duration-150 motion-reduce:transition-none',
                  here
                    ? 'bg-lv-surface-2 text-lv-text font-bold'
                    : 'text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text font-semibold'
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * A site screen with the menu beside it: the page's own content goes in
 * `<main>`, so the skip link and landmarks stay as they were.
 */
export function SiteFrame({
  workspaceId,
  current,
  canEdit,
  narrow = false,
  children,
}: {
  workspaceId: string;
  current: SiteScreen;
  canEdit: boolean;
  /** A form screen: its column stays form width. */
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="px-gutter max-w-layout py-page mx-auto grid w-full flex-1 content-start gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start">
      <SiteNav workspaceId={workspaceId} current={current} canEdit={canEdit} />
      <main
        className={cn('flex min-w-0 flex-col gap-6', narrow && 'max-w-form')}
      >
        {children}
      </main>
    </div>
  );
}
