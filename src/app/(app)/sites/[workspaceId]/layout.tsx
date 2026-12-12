import { AppShell } from '@/components/app-shell/app-shell';

/**
 * The app shell (app#839) around a page's screens, with its places, its
 * state and Publish. A page that isn't theirs to open gets the shell with
 * no page in it, and its own "not found" inside (#437).
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return <AppShell workspaceId={workspaceId}>{children}</AppShell>;
}
