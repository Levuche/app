'use client';

import Link from 'next/link';

import { MENU_COOKIE } from './menu-cookie';
import { usePathname } from 'next/navigation';
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useSay } from '@/components/app-words';
import { AccountMenu } from '@/components/account-menu';
import { OfflineBanner } from '@/components/app-ui/offline';
import { GuestBanner } from '@/components/guest-banner';
import {
  CloseIcon,
  DotsIcon,
  MenuIcon,
  PublishIcon,
  SidebarIcon,
} from '@/components/app-icons';
import { useHelpPanel } from '@/components/help-panel';
import { NotificationBell } from '@/components/notification-bell';
import { LevucheIcon, logoClasses } from '@/components/levuche-logo';
import { LinkPending } from '@/components/link-pending';
import { ScreenArea } from '@/components/screen-area';
import { Tip } from '@/components/app-ui/tooltip';
import {
  SiteSwitcher,
  type SwitcherPage,
  SyncSiteWorkspace,
} from '@/components/site-switcher';
import { isHere, type PlaceMatch, screenTitle } from '@/lib/shell-places';
import { cn } from '@levuche/kit';

/** One place in the menu: a page's, the team's, or the app's own. */
export type ShellItem = PlaceMatch & {
  key: string;
  label: string;
  icon: ReactNode;
  /** A number beside it (new answers, open reports), with what it counts. */
  count?: number;
  countWords?: string;
};

/** The page that's open, as the shell shows it (shell-site.tsx). */
export type ShellPage = SwitcherPage & {
  places: ShellItem[];
  /** Sales when it isn't one of the places, lit only on its own address. */
  salesPlace: ShellItem | null;
  /** Publish, for those who may publish; `changes` lights its dot. */
  publish: { href: string; changes: boolean } | null;
  /** Their role on a page others work on too (#436). */
  roleChip: ReactNode;
};

/** Who is signed in, for the account menu at the foot of the menu. */
export type ShellAccount = {
  name: string;
  /** Empty for a guest, whose Buildbase address is a placeholder. */
  email: string;
  /** A guest (#1109): no email yet, so no Sign out and a banner. */
  guest: boolean;
  /**
   * Where a guest keeps their page: the email step (src/lib/guest.ts). Null
   * for everyone else, and for a guest with no page yet.
   */
  saveHref: string | null;
};

type Props = {
  /** The side menu folded to icons on this device (#904). */
  folded: boolean;
  page: ShellPage | null;
  /** The Levuche team's screens, for staff; null for everyone else. */
  team: ShellItem[] | null;
  /** Your pages, AI agents, Affiliate program and Help. */
  app: ShellItem[];
  account: ShellAccount;
  children: ReactNode;
};

/** A page's places that stay in the phone's tab bar; the rest are in More. */
const PHONE_TABS = ['home', 'page', 'stats', 'answers'];
/** The app's places in the tab bar away from a page. */
const PHONE_APP_TABS = ['pages', 'agents', 'help'];

const focus =
  'focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2 rail:focus-visible:outline-offset-0';

/**
 * Each of the rail's buttons and links: a 40 px square in the middle of the
 * 56 px rail, so the icons line up in one column with the same space round
 * each, and the lit place's square sits right under its icon.
 */
const railItem =
  'rail:mx-auto rail:size-app-control-lg rail:justify-center rail:px-0';
/** A thin line between the rail's groups, where the words had headings. */
const railGroup = 'rail:border-lv-line rail:mt-2 rail:border-t rail:pt-2';

/**
 * The frame every signed-in screen sits in (app#839, the AppShell board):
 *
 * - 1024 px and up: a 232 px side menu (the logo, the page switcher, the
 *   page's places, the team's for staff, then Your pages, AI agents,
 *   Affiliate program, Help and the account at the foot), and a 52 px top
 *   bar with the screen's name, the notification bell and Publish, always
 *   last.
 *   A button beside the logo folds it to the 56 px rail of icons for more room
 *   (#904), remembered on this device.
 * - 768 to 1023 px: the side menu folds to a 56 px rail of icons, and opens
 *   over the screen.
 * - Under 768 px: the top bar holds the page switcher, the bell and a
 *   small Publish, and a tab bar at the foot holds Home, Page, Stats,
 *   Answers and More, which opens the rest as a sheet.
 *
 * The screens draw their own content below the top bar. The shell's words
 * are dev's, and it draws in Inter (`font-app`) without changing the body's
 * font, so a creator's page previewed inside a screen looks as it did.
 */
export function ShellFrame({
  folded,
  page,
  team,
  app,
  account,
  children,
}: Props) {
  const pathname = usePathname();
  const say = useSay();
  const places = page
    ? [...page.places, ...(page.salesPlace ? [page.salesPlace] : [])]
    : [];
  const title = page
    ? isHere(pathname, { href: `/sites/${page.workspaceId}/publish` })
      ? say('Publish')
      : (places.find((one) => isHere(pathname, one))?.label ?? '')
    : say(screenTitle(pathname));
  // The editor and the publish screen have their own Publish until the
  // editor moves into the shell (app#845).
  const inEditor =
    !!page && isHere(pathname, { href: `/sites/${page.workspaceId}/edit` });
  const publish =
    page?.publish && !inEditor && !isHere(pathname, page.publish)
      ? page.publish
      : null;
  // Sales joins the menu on its own address, as the old tab did, so a
  // link to it never lands on a screen with no place lit.
  const sitePlaces =
    page?.salesPlace &&
    isHere(pathname, page.salesPlace) &&
    // An editor's Courses is a place of its own, under the same address.
    !page.places.some((one) => isHere(pathname, one))
      ? [...page.places, page.salesPlace]
      : (page?.places ?? []);

  return (
    <div
      data-app-shell
      className="bg-lv-canvas flex min-h-dvh [--shell-tabbar-h:calc(3.75rem+env(safe-area-inset-bottom))] md:[--shell-tabbar-h:0px]"
    >
      <SyncSiteWorkspace />
      <SideMenu
        folded={folded}
        page={page}
        sitePlaces={sitePlaces}
        team={team}
        app={app}
        account={account}
        pathname={pathname}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          data-top-bar
          className="font-app bg-lv-surface border-lv-line md:h-app-topbar flex h-12 shrink-0 items-center gap-2 border-b px-4 md:px-6"
        >
          <SiteSwitcher page={page} variant="bar" />
          <p
            data-screen-title
            className="font-app-display text-app-title m-0 min-w-0 flex-1 truncate max-md:hidden"
          >
            {title}
          </p>
          {/* Saved, Saving… or Couldn't save, once a screen fills it: a
              fixed width, so Publish never moves (app#845). The editor says
              it beside its own Publish, and needs the room at 768 px. */}
          <span
            data-save-slot
            className={cn(
              'hidden min-w-[10ch] md:inline-flex md:justify-end',
              inEditor && 'empty:hidden'
            )}
          />
          {/* The bell is always beside Publish: the shell's below, or, in
              the editor, the one the editor puts in the slots after this. */}
          {publish ? null : (
            <NotificationBell
              // The editor's own buttons need the room on a narrow phone.
              className={inEditor ? 'max-[24rem]:hidden' : undefined}
            />
          )}
          {/* A screen's main action on a phone, Publish in the editor (#910). */}
          <div
            data-topbar-phone
            className="flex shrink-0 items-center gap-2 empty:hidden md:hidden"
          />
          {/* The screen's own actions, Help mostly (#907). */}
          <div
            data-topbar-actions
            className="hidden items-center gap-1 empty:hidden md:flex"
          />
          {page ? page.roleChip : null}
          {publish ? <NotificationBell /> : null}
          {publish ? (
            <Link
              href={publish.href}
              data-shell-publish
              className={cn(
                'bg-lv-primary text-lv-on-primary hover:bg-lv-primary-hover active:bg-lv-primary-active text-app-body-strong h-app-control rounded-app-md flex shrink-0 items-center gap-2 px-3 no-underline',
                focus
              )}
            >
              {publish.changes ? (
                <span
                  aria-hidden
                  data-changes
                  className="bg-lv-accent dark:bg-lv-on-primary size-2 shrink-0 rounded-full"
                />
              ) : (
                <PublishIcon size={16} />
              )}
              {say('Publish')}
              {publish.changes ? (
                <span className="sr-only">, {say('changes not live yet')}</span>
              ) : null}
              <LinkPending />
            </Link>
          ) : null}
        </header>
        <div className="flex flex-1 flex-col pb-[var(--shell-tabbar-h)]">
          <OfflineBanner />
          {account.guest ? <GuestBanner saveHref={account.saveHref} /> : null}
          <ScreenArea>{children}</ScreenArea>
        </div>
      </div>
      <TabBar
        page={page}
        sitePlaces={sitePlaces}
        team={team}
        app={app}
        account={account}
        pathname={pathname}
      />
    </div>
  );
}

type MenuProps = {
  page: ShellPage | null;
  sitePlaces: ShellItem[];
  team: ShellItem[] | null;
  app: ShellItem[];
  account: ShellAccount;
  pathname: string;
};

/**
 * The side menu, from 768 px. Between 768 and 1023 px it's a rail of icons
 * (the words stay for screen readers) with a button that opens it over the
 * screen; it closes on Escape, a press outside or a new screen.
 */
function saveFold(next: boolean, setFolded: (next: boolean) => void) {
  setFolded(next);
  document.cookie = `${MENU_COOKIE}=${next ? 'folded' : 'open'}; path=/; max-age=31536000; samesite=lax`;
}

function SideMenu({
  folded: foldedAtFirst,
  page,
  sitePlaces,
  team,
  app,
  account,
  pathname,
}: MenuProps & { folded: boolean }) {
  const say = useSay();
  const [open, setOpen] = useState(false);
  const [folded, setFolded] = useState(foldedAtFirst);
  const fold = () => saveFold(!folded, setFolded);

  // "[" folds and unfolds it from 1024 px, where the fold button shows,
  // unless the person is typing.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== '[' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.defaultPrevented ||
        !window.matchMedia('(min-width: 64rem)').matches ||
        (event.target as HTMLElement | null)?.closest(
          'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
        )
      )
        return;
      event.preventDefault();
      saveFold(!folded, setFolded);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [folded]);
  const panel = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  // A new screen closes it.
  const [openedOn, setOpenedOn] = useState(pathname);
  if (open && openedOn !== pathname) {
    setOpen(false);
    setOpenedOn(pathname);
  }

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent | PointerEvent) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === 'Escape'
          : !panel.current?.contains(event.target as Node)
      ) {
        setOpen(false);
        if (event instanceof KeyboardEvent) toggle.current?.focus();
      }
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);

  return (
    <>
      <div
        className={cn(
          'md:w-app-rail hidden shrink-0 md:block',
          folded ? 'lg:w-app-rail' : 'lg:w-app-sidebar'
        )}
      >
        <aside
          ref={panel}
          data-side-menu
          data-open={open || undefined}
          data-folded={folded || undefined}
          className={cn(
            'font-app bg-lv-surface border-lv-line md:w-app-rail data-open:w-app-sidebar data-open:shadow-app-lg fixed inset-y-0 left-0 z-[var(--lv-z-sheet)] flex flex-col gap-0.5 overflow-y-auto border-r px-2 py-3 md:max-lg:not-data-open:px-1.5 lg:data-folded:px-1.5',
            folded ? 'lg:w-app-rail' : 'lg:w-app-sidebar'
          )}
        >
          <div className="rail:flex-col rail:gap-1 rail:px-0 rail:pb-2 rail:mb-2 rail:border-b rail:border-lv-line flex items-center gap-1 px-1 pb-2.5">
            <Tip label={say('Home')} side="right" whenWordsHidden>
              <Link
                href="/"
                className={cn(
                  logoClasses(),
                  'rounded-app-sm min-w-0',
                  railItem,
                  focus
                )}
                data-levuche-logo=""
              >
                <LevucheIcon />
                <span data-rail-hide>levuche</span>
              </Link>
            </Tip>
            <Tip side="right">
              <button
                ref={toggle}
                type="button"
                aria-expanded={open}
                aria-label={say(open ? 'Close menu' : 'Open menu')}
                onClick={() => {
                  setOpenedOn(pathname);
                  setOpen((now) => !now);
                }}
                className={cn(
                  'text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text size-app-control rounded-app-sm ms-auto hidden shrink-0 items-center justify-center md:max-lg:flex',
                  railItem,
                  focus
                )}
              >
                {open ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
              </button>
            </Tip>
            <Tip
              label={say(folded ? 'Unfold menu' : 'Fold menu')}
              side="right"
              keys="["
            >
              <button
                type="button"
                data-fold-menu
                aria-label={say(folded ? 'Unfold menu' : 'Fold menu')}
                aria-keyshortcuts="["
                onClick={fold}
                className={cn(
                  'text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text size-app-control rounded-app-sm ms-auto hidden shrink-0 items-center justify-center bg-transparent lg:flex',
                  railItem,
                  focus
                )}
              >
                <SidebarIcon open={folded} />
              </button>
            </Tip>
          </div>
          <SiteSwitcher page={page} variant="side" />
          {page ? (
            <nav
              aria-label={say('Your page')}
              data-site-places
              className={railGroup}
            >
              <PlaceList items={sitePlaces} pathname={pathname} look="side" />
            </nav>
          ) : null}
          {team ? (
            <nav
              aria-label="Team"
              data-team-places
              className={cn('mt-2', railGroup)}
            >
              <p
                className="text-lv-text-3 text-app-small m-0 px-2 pt-3 pb-1 font-semibold"
                data-rail-hide
              >
                Team
              </p>
              <PlaceList items={team} pathname={pathname} look="side" />
            </nav>
          ) : null}
          <div className="flex-1" />
          <nav aria-label="Levuche" data-app-places className={railGroup}>
            <PlaceList items={app} pathname={pathname} look="side" />
          </nav>
          <AccountMenu {...account} placement="side" />
        </aside>
      </div>
    </>
  );
}

/**
 * The phone's tab bar, under 768 px: four places and More, which opens the
 * rest (the page's other places, the team's, the app's and the account) as
 * a sheet above it. On a page, it's the page's menu, "Your page", as the
 * side menu is from 768 px; away from one, the app's.
 */
function TabBar({ page, sitePlaces, team, app, account, pathname }: MenuProps) {
  const more = useId();
  const say = useSay();
  const tabs = page
    ? sitePlaces.filter((one) => PHONE_TABS.includes(one.key))
    : app.filter((one) => PHONE_APP_TABS.includes(one.key));
  const rest = page ? sitePlaces.filter((one) => !tabs.includes(one)) : [];
  const appRest = page ? app : app.filter((one) => !tabs.includes(one));
  const sheet = useRef<HTMLDivElement>(null);

  // A new screen closes the sheet.
  useEffect(() => {
    sheet.current?.hidePopover?.();
  }, [pathname]);

  // A place picked in the sheet closes it as the screen opens.
  const closeOnLink = (event: MouseEvent) => {
    if ((event.target as HTMLElement).closest('a'))
      sheet.current?.hidePopover();
  };

  return (
    <nav
      aria-label={page ? say('Your page') : 'Levuche'}
      data-tab-bar
      className="font-app bg-lv-surface border-lv-line fixed inset-x-0 bottom-0 z-[var(--lv-z-sheet)] border-t px-1 pt-1.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <ul className="m-0 grid list-none auto-cols-fr grid-flow-col p-0">
        {tabs.map((item) => (
          <li key={item.key} className="min-w-0">
            <Place item={item} pathname={pathname} look="tab" />
          </li>
        ))}
        <li className="min-w-0">
          <button
            type="button"
            popoverTarget={more}
            className={cn(
              'text-lv-text-3 text-app-small rounded-app-sm flex min-h-11 w-full flex-col items-center justify-center gap-0.5',
              focus
            )}
          >
            <DotsIcon size={20} />
            {say('More')}
          </button>
        </li>
      </ul>
      <div
        ref={sheet}
        id={more}
        popover="auto"
        data-more-sheet
        onClick={closeOnLink}
        className="bg-lv-surface text-lv-text border-lv-line rounded-t-app-lg shadow-app-lg inset-x-0 top-auto bottom-[var(--shell-tabbar-h)] m-0 max-h-[calc(100dvh-var(--shell-tabbar-h)-3rem)] w-full max-w-none overflow-y-auto border-t p-2"
      >
        {rest.length ? (
          <PlaceList items={rest} pathname={pathname} look="sheet" />
        ) : null}
        {team ? (
          <nav aria-label="Team" data-team-places className="mt-1">
            <p className="text-lv-text-3 text-app-small m-0 px-3 pt-3 pb-1 font-semibold">
              Team
            </p>
            <PlaceList items={team} pathname={pathname} look="sheet" />
          </nav>
        ) : null}
        <nav
          aria-label={page ? 'Levuche' : say('More')}
          data-app-places
          className="border-lv-line mt-1 border-t pt-1"
        >
          <PlaceList items={appRest} pathname={pathname} look="sheet" />
        </nav>
        <div className="border-lv-line mt-1 border-t pt-1">
          <AccountMenu {...account} placement="sheet" />
        </div>
      </div>
    </nav>
  );
}

type Look = 'side' | 'tab' | 'sheet';

function PlaceList({
  items,
  pathname,
  look,
}: {
  items: ShellItem[];
  pathname: string;
  look: Look;
}) {
  return (
    <ul className="m-0 grid list-none gap-px p-0">
      {items.map((item) => (
        <li key={item.key} className="min-w-0">
          <Place item={item} pathname={pathname} look={look} />
        </li>
      ))}
    </ul>
  );
}

/**
 * One place: a link with its icon and name, lit (aria-current) on its own
 * screens. Help opens the help panel over the screen, as the account menu
 * did; a new tab still gets the Help page.
 */
function Place({
  item,
  pathname,
  look,
}: {
  item: ShellItem;
  pathname: string;
  look: Look;
}) {
  const help = useHelpPanel();
  const isHelp = item.key === 'help';
  const here = !isHelp && isHere(pathname, item);
  const link = (
    <Link
      href={item.href}
      aria-current={here ? 'page' : undefined}
      aria-haspopup={isHelp && help ? 'dialog' : undefined}
      data-place={item.key}
      onPointerEnter={isHelp ? () => help?.fetchGuides() : undefined}
      onClick={(event) => {
        if (
          !isHelp ||
          !help ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        help.openHelp(undefined, event.currentTarget);
      }}
      className={cn(
        'no-underline transition-colors duration-[var(--lv-duration-fast)] motion-reduce:transition-none',
        focus,
        look === 'tab'
          ? 'text-lv-text-3 aria-[current=page]:text-lv-text text-app-small rounded-app-sm relative flex min-h-11 flex-col items-center justify-center gap-0.5 px-0.5 text-center [&_svg]:size-5'
          : cn(
              'text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text aria-[current=page]:bg-lv-surface-3 aria-[current=page]:text-lv-text text-app-label rounded-app-sm flex items-center gap-2.5 px-2 [&_svg]:size-[18px] [&_svg]:shrink-0',
              look === 'side'
                ? cn('h-app-control relative', railItem)
                : 'min-h-11 px-3'
            )
      )}
    >
      {item.icon}
      <span
        className="min-w-0 truncate"
        data-rail-hide={look === 'side' || undefined}
      >
        {item.label}
      </span>
      {item.count && look === 'side' ? (
        <span
          aria-hidden
          data-rail-dot
          className="bg-lv-accent rail:block absolute end-1.5 top-1.5 hidden size-2 rounded-full"
        />
      ) : null}
      {item.count ? (
        <span
          data-count
          data-rail-hide={look === 'side' || undefined}
          className={cn(
            'bg-lv-accent text-lv-on-accent text-app-small min-w-5 rounded-full px-1.5 text-center font-semibold tabular-nums',
            look === 'tab' ? 'absolute top-0 left-1/2 ms-2' : 'ms-auto'
          )}
        >
          <span className="sr-only">, </span>
          {item.count}
          {item.countWords ? (
            <span className="sr-only"> {item.countWords}</span>
          ) : null}
        </span>
      ) : null}
      <span className="rail:absolute rail:end-0.5 rail:top-0.5 inline-flex empty:hidden">
        <LinkPending />
      </span>
    </Link>
  );
  // In the folded menu only the icon shows, so its name comes on hover.
  return look === 'side' ? (
    <Tip label={item.label} side="right" whenWordsHidden>
      {link}
    </Tip>
  ) : (
    link
  );
}
