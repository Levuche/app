import Link from 'next/link';
import { AccountMenu } from '@/components/account-menu';
import { LevucheLogoMark, logoClasses } from '@/components/levuche-logo';
import { HelpPanelProvider } from '@/components/help-panel';
import { SiteSwitcher } from '@/components/site-switcher';
import { TeamMenu } from '@/components/team-menu';
import { requireUser } from '@/lib/buildbase';
import { GUIDES } from '@/lib/help-guides';
import { openReportCount } from '@/lib/moderation';
import { database } from '@/lib/sites';
import { isStaff } from '@/lib/staff';

/**
 * Every page in (app) is for signed-in creators: the header with their
 * sites and their account, around the page, and the help panel that opens
 * a guide over any screen. Each page calls requireUser() too, because a
 * layout and its page render side by side (docs/AUTH.md).
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const openReports = isStaff(user)
    ? await openReportCount(await database())
    : null;

  return (
    <HelpPanelProvider guides={GUIDES}>
      <div className="text-body flex min-h-dvh flex-col">
        <header className="px-gutter border-lv-border flex h-14 items-center justify-between gap-4 border-b">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/" className={logoClasses()} data-levuche-logo="">
              <LevucheLogoMark compact />
            </Link>
            {/* Buildbase wraps the switcher's button in its own element,
                which won't shrink by itself: without min-w-0 on it a long
                page name pushes it over Team and the account on a phone. */}
            <div className="flex min-w-0 [&>*]:min-w-0" data-site-switcher>
              <SiteSwitcher />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            {openReports === null ? null : (
              <TeamMenu openReports={openReports} />
            )}
            <AccountMenu name={user.name} email={user.email} />
          </div>
        </header>
        {children}
      </div>
    </HelpPanelProvider>
  );
}
