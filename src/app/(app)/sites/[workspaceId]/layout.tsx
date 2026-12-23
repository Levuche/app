import { AppShell } from '@/components/app-shell/app-shell';
import { getSite } from '@/lib/sites';

/**
 * The app shell (app#839) around a page's screens, with its places, its
 * state and Publish. A page that isn't theirs to open is "not found" from
 * here (#437, ../not-found.tsx), before loading.tsx starts the answer: once
 * that has begun it can no longer say 404. Buildbase is asked once, shared
 * with the shell and the screen.
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  await getSite(workspaceId, true);
  return <AppShell workspaceId={workspaceId}>{children}</AppShell>;
}
