'use client';

import {
  useSaaSAuth,
  useSaaSWorkspaces,
  WorkspaceSwitcher,
} from '@buildbase/sdk/react';
import { useParams, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef } from 'react';
import { CardIcon, UserIcon, UsersIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';

/** The workspace (site) of the page, from /sites/<workspace id>. */
const usePageWorkspace = () =>
  useParams<{ workspaceId?: string }>().workspaceId ?? null;

/**
 * Buildbase's workspace switcher, listing the creator's sites. Buildbase's
 * current workspace follows the page, so the switcher marks the right site
 * and its settings open for it; picking another site in the switcher opens
 * that site's page.
 */
export function SiteSwitcher() {
  const pageWorkspace = usePageWorkspace();
  const {
    currentWorkspace,
    workspaces,
    loaded,
    setCurrentWorkspace,
    refreshWorkspaces,
  } = useSaaSWorkspaces();
  const router = useRouter();
  const current = currentWorkspace?._id ?? null;
  const before = useRef<string | null>(null);
  const refreshedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!loaded) return;
    const previous = before.current;
    before.current = current;
    if (
      previous &&
      current &&
      current !== previous &&
      current !== pageWorkspace
    ) {
      // Picked in the switcher.
      router.push(`/sites/${current}`);
    } else if (pageWorkspace && current !== pageWorkspace) {
      // A new page, or back and forward: no navigation, no Buildbase event.
      const workspace = workspaces.find((w) => w._id === pageWorkspace);
      if (workspace) setCurrentWorkspace(workspace);
      else if (refreshedFor.current !== pageWorkspace) {
        // A site made since the list was read.
        refreshedFor.current = pageWorkspace;
        void refreshWorkspaces();
      }
    }
  }, [
    loaded,
    current,
    pageWorkspace,
    workspaces,
    setCurrentWorkspace,
    refreshWorkspaces,
    router,
  ]);

  if (loaded && workspaces.length === 0) return null;

  return (
    <WorkspaceSwitcher
      trigger={(loading, workspace) => (
        <span
          aria-busy={loading}
          className={buttonClasses('outline', 'max-w-[min(40vw,100%)]')}
        >
          <span className="min-w-0 truncate">
            {workspace && workspace._id === pageWorkspace
              ? workspace.name
              : 'Your pages'}
          </span>
        </span>
      )}
    />
  );
}

/**
 * Opens one of Buildbase's settings for the page's site, as a button with
 * words: its name and picture, its teammates, or, for those who may see
 * them, its payment and receipts (#19). Settings open for Buildbase's
 * current workspace, so the button waits until that's this site.
 */
export function SiteSettingButton({
  tab,
  children,
}: {
  tab: 'general' | 'users' | 'subscription';
  children: ReactNode;
}) {
  const pageWorkspace = usePageWorkspace();
  const { currentWorkspace } = useSaaSWorkspaces();
  const { openWorkspaceSettings } = useSaaSAuth();
  const ready = currentWorkspace?._id === pageWorkspace;
  const icon = {
    general: <UserIcon />,
    users: <UsersIcon />,
    subscription: <CardIcon />,
  }[tab];

  return (
    <button
      type="button"
      data-site-setting={tab}
      className={buttonClasses('outline', 'self-start')}
      disabled={!ready}
      aria-busy={!ready || undefined}
      onClick={() => openWorkspaceSettings(tab)}
    >
      {icon}
      {children}
    </button>
  );
}
