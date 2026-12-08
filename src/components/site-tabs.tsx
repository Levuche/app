import Link from 'next/link';
import {
  BagIcon,
  ChartIcon,
  ChatIcon,
  GearIcon,
  HomeIcon,
  PaletteIcon,
  PencilIcon,
} from '@/components/app-icons';
import { LinkPending } from '@/components/link-pending';
import { RememberPageOn } from '@/components/pages-on';
import { RoleChip } from '@/components/role-notice';
import { requireUser } from '@/lib/buildbase';
import { sellingVisible } from '@/lib/selling/switches';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { cn } from '@levuche/kit';

export type SiteTab =
  'home' | 'page' | 'brand' | 'stats' | 'answers' | 'sales' | 'settings';

const TABS: {
  tab: SiteTab;
  label: string;
  path: string;
  icon: React.ReactNode;
}[] = [
  { tab: 'home', label: 'Home', path: '', icon: <HomeIcon /> },
  { tab: 'page', label: 'Page', path: '/edit', icon: <PencilIcon /> },
  { tab: 'brand', label: 'Brand', path: '/brand', icon: <PaletteIcon /> },
  { tab: 'stats', label: 'Stats', path: '/stats', icon: <ChartIcon /> },
  { tab: 'answers', label: 'Answers', path: '/answers', icon: <ChatIcon /> },
  {
    tab: 'sales',
    label: CREATOR_SELLING_WORDS.sales.tab,
    path: '/sales',
    icon: <BagIcon />,
  },
  { tab: 'settings', label: 'Settings', path: '/settings', icon: <GearIcon /> },
];

/**
 * A site's places (#25), as tabs under the header: Home (is the page up,
 * its link, the next step), Page (the editor), Brand (the logo, colours,
 * font and background, #3), Stats (visits and clicks, #461, D6) and
 * Settings (everything set once or rarely). Answers (C7) holds what
 * visitors send through a form section. Sales (#438) lists what was bought
 * and by whom, only where selling shows and only for the owner and admins
 * (`seeSales`), so a page that doesn't sell keeps six tabs. Six places don't earn a side
 * menu; when later releases add more (products, sales), they join as tabs,
 * and past about seven a desktop gets a side menu. On a phone each tab puts
 * its icon over its name, so all six fit on a 360 px phone with no
 * sideways scroll (e2e/brand.spec.ts). Publishing is an action,
 * so it's a button on the Page tab and the next step on Home, not a tab.
 * Help is in the account menu and each screen's own guide link. Beside
 * the tabs, a chip says the person's role on a page others work on too
 * (#436). Every screen with these tabs notes that the page was open here,
 * so a removed teammate is told so (#437).
 */
export async function SiteTabs({
  workspaceId,
  current,
}: {
  workspaceId: string;
  current: SiteTab;
}) {
  const [{ site, role, isOwner, memberNames, allows }, user] =
    await Promise.all([getSite(workspaceId, true), requireUser()]);
  return (
    <nav
      aria-label="Your page"
      data-site-tabs
      className="px-gutter border-lv-border flex items-center gap-2 border-b"
    >
      <ul className="m-0 flex min-w-0 flex-1 list-none gap-1 p-0">
        {TABS.filter(
          ({ tab }) =>
            tab !== 'sales' ||
            current === 'sales' ||
            (allows('seeSales') && sellingVisible(site, process.env))
        ).map(({ tab, label, path, icon }) => {
          const here = tab === current;
          return (
            <li key={tab} className="min-w-0 flex-1 sm:flex-none">
              <Link
                href={`/sites/${workspaceId}${path}`}
                aria-current={here ? 'page' : undefined}
                data-tab={tab}
                className={cn(
                  'text-small sm:text-body relative -mb-px flex min-h-12 flex-col items-center justify-center gap-0.5 border-b-[3px] px-1 py-1 font-semibold no-underline transition-colors duration-150 motion-reduce:transition-none sm:flex-row sm:gap-2 sm:px-4 sm:py-0',
                  here
                    ? 'border-lv-primary text-lv-text font-bold'
                    : 'text-lv-text-2 hover:text-lv-text hover:border-lv-border border-transparent'
                )}
              >
                {icon}
                {label}
                {/* Beside the name on a computer; in the corner on a phone,
                    so the tab doesn't grow while the screen loads. */}
                <span className="inline-flex empty:hidden max-sm:absolute max-sm:top-1 max-sm:right-1">
                  <LinkPending />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <RememberPageOn userId={user.id} workspaceId={workspaceId} />
      <RoleChip role={role} isOwner={isOwner} team={memberNames.size > 1} />
    </nav>
  );
}
