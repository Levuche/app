import { AppShell } from '@/components/app-shell/app-shell';
import SiteNotFound from './[workspaceId]/not-found';

/**
 * A page that isn't theirs to open (#437): the shell with no page in it,
 * and the same words inside as for a screen of a page that isn't there.
 * Here rather than in [workspaceId], because its layout is what answers.
 */
export default function PageNotFound() {
  return (
    <AppShell>
      <SiteNotFound />
    </AppShell>
  );
}
