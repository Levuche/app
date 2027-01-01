import { UploadsProvider } from './uploads';

/**
 * Around every course screen: files on their way go on while the creator
 * moves from one screen to the next.
 */
export default async function CoursesLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  return (
    <UploadsProvider workspaceId={workspaceId}>{children}</UploadsProvider>
  );
}
