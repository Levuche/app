import Link from 'next/link';
import { AccountMenu } from '@/components/account-menu';
import { HelpPanelProvider } from '@/components/help-panel';
import { SiteSwitcher } from '@/components/site-switcher';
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
  const openReports = isStaff(user.id)
    ? await openReportCount(await database())
    : null;

  return (
    <HelpPanelProvider guides={GUIDES}>
      <div className="text-body flex min-h-dvh flex-col">
        <header className="px-gutter border-lv-border flex h-14 items-center justify-between gap-4 border-b">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              href="/"
              className="text-logo text-lv-brand dark:text-lv-text no-underline"
            >
              levuche
            </Link>
            <SiteSwitcher />
          </div>
          <div className="flex shrink-0 items-center gap-4">
            {openReports === null ? null : (
              <Link
                href="/staff"
                className="text-lv-link font-semibold underline-offset-4 hover:underline"
              >
                Reports ({openReports})
              </Link>
            )}
            <AccountMenu name={user.name} email={user.email} />
          </div>
        </header>
        {children}
      </div>
    </HelpPanelProvider>
  );
}
