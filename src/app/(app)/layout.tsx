import { ToastProvider } from '@/components/app-ui/toast';
import { HelpPanelProvider } from '@/components/help-panel';
import { requireUser } from '@/lib/buildbase';
import { GUIDE_TITLES } from '@/lib/help-guides';

/**
 * Every page in (app) is for signed-in creators, with the help panel that
 * opens a guide over any screen and the toasts any screen can show
 * (useToast, app#841). The app shell around each screen (app#839)
 * comes from (main)/layout.tsx and sites/[workspaceId]/layout.tsx, so a
 * page's screens can show its places. Each page calls requireUser() too,
 * because a layout and its page render side by side (docs/AUTH.md).
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireUser();
  return (
    <HelpPanelProvider guides={GUIDE_TITLES}>
      <ToastProvider>
        <div className="text-body flex min-h-dvh flex-col">{children}</div>
      </ToastProvider>
    </HelpPanelProvider>
  );
}
