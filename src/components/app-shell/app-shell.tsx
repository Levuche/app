import {
  BotIcon,
  CardIcon,
  ChatIcon,
  FlagIcon,
  FunnelIcon,
  GiftIcon,
  HelpIcon,
  PagesIcon,
  StarIcon,
  TrendIcon,
} from '@/components/app-icons';
import { cookies } from 'next/headers';
import { RememberPageOn } from '@/components/pages-on';
import { requireUser } from '@/lib/buildbase';
import { agentsOn } from '@/lib/buildbase-config';
import { openReportCount } from '@/lib/moderation';
import { TEAM_PLACES } from '@/lib/shell-places';
import { database } from '@/lib/sites';
import { isGuest, shownEmail, shownName } from '@/lib/guest';
import { guestSaveHref } from '@/lib/guest-save-href';
import { isStaff } from '@/lib/staff';
import { sayHere } from '@/lib/app-words/here';
import { MENU_COOKIE } from './menu-cookie';
import { type ShellItem, ShellFrame } from './shell-frame';
import { shellSite } from './shell-site';

const TEAM_ICONS: Record<(typeof TEAM_PLACES)[number]['key'], React.ReactNode> =
  {
    leads: <FunnelIcon />,
    showcases: <StarIcon />,
    reports: <FlagIcon />,
    growth: <TrendIcon />,
    tools: <ChatIcon />,
    ai: <BotIcon />,
    cost: <CardIcon />,
  };

/**
 * The frame around every signed-in screen (app#839): the side menu, the top
 * bar and, on a phone, the tab bar (shell-frame.tsx). `workspaceId` is the
 * page open at /sites/<id>, whose places, state and Publish it shows; the
 * team's screens show for staff only (src/lib/staff.ts), Reports and
 * pauses with its open count, as the Team menu did.
 */
export async function AppShell({
  workspaceId,
  children,
}: {
  workspaceId?: string;
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const staff = isStaff(user);
  const [page, openReports] = await Promise.all([
    workspaceId ? shellSite(workspaceId) : null,
    staff ? database().then(openReportCount) : null,
  ]);

  const team: ShellItem[] | null =
    openReports === null
      ? null
      : TEAM_PLACES.map((place) => ({
          ...place,
          icon: TEAM_ICONS[place.key],
          ...(place.key === 'reports' && openReports > 0
            ? { count: openReports, countWords: 'open' }
            : {}),
        }));

  const say = await sayHere();
  const app: ShellItem[] = [
    {
      key: 'pages',
      label: say('Your pages'),
      href: '/',
      exact: true,
      icon: <PagesIcon />,
    },
    ...(agentsOn
      ? [
          {
            key: 'agents',
            label: say('AI assistants'),
            href: '/agents',
            icon: <BotIcon />,
          },
        ]
      : []),
    // Only while the program is set up: with none, the screen offers
    // nothing to join (src/lib/affiliate-program.ts).
    ...(process.env.NEXT_PUBLIC_AFFILIATE_PROGRAM_ID?.trim()
      ? [
          {
            key: 'affiliates',
            label: say('Affiliate program'),
            href: '/affiliates',
            icon: <GiftIcon />,
          },
        ]
      : []),
    { key: 'help', label: say('Help'), href: '/help', icon: <HelpIcon /> },
  ];

  // Folded on this device (#904): a cookie, so the first paint is right.
  const folded = (await cookies()).get(MENU_COOKIE)?.value === 'folded';

  return (
    <ShellFrame
      folded={folded}
      page={page}
      team={team}
      app={app}
      account={{
        name: shownName(user),
        email: shownEmail(user),
        // A guest (#1109): the banner, and Save my page for Sign out.
        guest: isGuest(user),
        saveHref: await guestSaveHref(page ? workspaceId : null),
      }}
    >
      {/* Every screen of a page notes that it was open here, so a removed
          teammate is told so (#437). */}
      {page ? (
        <RememberPageOn userId={page.userId} workspaceId={page.workspaceId} />
      ) : null}
      {children}
    </ShellFrame>
  );
}
