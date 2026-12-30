'use client';

import {
  useSaaSAuth,
  useSaaSWorkspaces,
  WorkspaceSwitcher,
} from '@buildbase/sdk/react';
import { useParams, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  CardIcon,
  ChevronDownIcon,
  PagesIcon,
  UserIcon,
  UsersIcon,
} from '@/components/app-icons';
import { useSay } from '@/components/app-words';
import { Tip } from '@/components/app-ui/tooltip';
import { buttonClasses } from '@/lib/button';
import { openPageName } from '@/lib/shell-places';
import { cn } from '@levuche/kit';

/** The workspace (site) of the page, from /sites/<workspace id>. */
const usePageWorkspace = () =>
  useParams<{ workspaceId?: string }>().workspaceId ?? null;

/** What the switcher shows for the page that's open (app#839). */
export type SwitcherPage = {
  workspaceId: string;
  name: string;
  /** The page's state, in dev's words: "Live", "Changes not live yet". */
  state: string;
  /** Live with nothing waiting: a green dot, else an amber one. */
  live: boolean;
};

/** Up to two letters for a page with no picture: "Tamarind Table" is TT. */
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? '')
    .join('')
    .toUpperCase() || '?';

/**
 * Keeps Buildbase's current workspace on the page that's open, and opens a
 * page picked in the switcher. Once per screen: the shell draws the
 * switcher twice (the side menu, and the phone's top bar), and each would
 * otherwise open the picked page again.
 */
export function SyncSiteWorkspace() {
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
  return null;
}

/**
 * Buildbase's workspace switcher, listing the creator's sites, drawn as the
 * shell's page pill (app#839): the page's initials, its name and its state.
 * Buildbase draws the list that opens. Away from a page it says "Your
 * pages". `variant` is "side" in the side menu, whose words fold away on
 * the tablet's rail, or "bar" in the phone's top bar.
 */
export function SiteSwitcher({
  page,
  variant,
}: {
  page: SwitcherPage | null;
  variant: 'side' | 'bar';
}) {
  const pageWorkspace = usePageWorkspace();
  const { workspaces, loaded } = useSaaSWorkspaces();
  const say = useSay();

  // Whether there is a page to switch to. Before the list loads, only a
  // page that is open says so. With none, the button keeps its room and
  // stays out of sight (#688): it used to show for a moment and then go,
  // and the side menu moved up under it. Hidden this way it can't be
  // pressed, tabbed to or read out.
  const known = loaded ? workspaces.length > 0 : page !== null;

  return (
    <div
      data-site-switcher
      data-switcher-held={known ? undefined : ''}
      className={cn(
        'flex min-w-0 [&>*]:min-w-0',
        variant === 'side'
          ? 'rail:mb-0 rail:justify-center rail:[&>*]:flex-none mb-2 [&>*]:flex-1'
          : '@container flex-1 md:hidden',
        !known && '[&>*]:invisible'
      )}
    >
      <WorkspaceSwitcher
        trigger={(loading, workspace) => {
          const open = openPageName(pageWorkspace, workspace, page);
          const shown =
            open && page?.workspaceId === pageWorkspace ? page : null;
          const name = open ?? say('Your pages');
          return (
            <Tip label={name} side="right" whenWordsHidden>
              <span
                aria-busy={loading}
                data-switcher-pill
                className={cn(
                  'font-app border-lv-line bg-lv-surface text-lv-text hover:bg-lv-surface-2 rounded-app-md flex w-full min-w-0 items-center gap-2 border text-left',
                  variant === 'side'
                    ? 'rail:size-app-control-lg rail:justify-center rail:border-transparent rail:bg-transparent rail:p-0 px-2 py-1.5'
                    : 'border-transparent px-1 py-1'
                )}
              >
                <span
                  aria-hidden
                  className="bg-lv-brand-soft text-lv-on-brand-soft text-app-small rounded-app-sm flex size-8 shrink-0 items-center justify-center font-semibold"
                >
                  {open ? initials(open) : <PagesIcon size={16} />}
                </span>
                <span
                  className={cn(
                    'flex min-w-0 flex-1 flex-col',
                    // Two letters and a cut word say less than none.
                    variant !== 'side' && '@max-[7rem]:sr-only'
                  )}
                  data-rail-hide
                >
                  <span className="text-app-label truncate font-semibold">
                    {name}
                  </span>
                  {shown ? (
                    <span
                      data-page-state={shown.live ? 'live' : 'waiting'}
                      className="text-lv-text-3 text-app-small flex min-w-0 items-center gap-1"
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          shown.live ? 'bg-lv-success' : 'bg-lv-accent-strong'
                        )}
                      />
                      <span className="truncate">{shown.state}</span>
                    </span>
                  ) : null}
                </span>
                <ChevronDownIcon
                  size={16}
                  className="text-lv-text-3 shrink-0"
                  data-rail-hide=""
                />
              </span>
            </Tip>
          );
        }}
      />
    </div>
  );
}

/**
 * Opens one of Buildbase's settings for the page's site, as a button with
 * words: its name and picture, its teammates, or, for those who may see
 * them, its payment and receipts (#19). Settings open for Buildbase's
 * current workspace, so a press before that's this site is kept and opens
 * them as soon as it is. The button itself is never disabled (#702): it
 * read as switched off to a screen reader while Buildbase loaded.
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
  // The site a press came too early for: busy until Buildbase is on it.
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const pending = useRef(false);
  const waiting = !ready && askedFor !== null && askedFor === pageWorkspace;
  const icon = {
    general: <UserIcon />,
    users: <UsersIcon />,
    subscription: <CardIcon />,
  }[tab];

  useEffect(() => {
    if (!ready || !pending.current) return;
    pending.current = false;
    openWorkspaceSettings(tab);
  }, [ready, openWorkspaceSettings, tab]);

  return (
    <button
      type="button"
      data-site-setting={tab}
      className={buttonClasses('outline', 'self-start')}
      aria-busy={waiting || undefined}
      onClick={() => {
        if (ready) {
          openWorkspaceSettings(tab);
          return;
        }
        pending.current = true;
        setAskedFor(pageWorkspace);
      }}
    >
      {icon}
      {children}
    </button>
  );
}
