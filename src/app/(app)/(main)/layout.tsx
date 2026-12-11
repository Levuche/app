import { AppShell } from '@/components/app-shell/app-shell';

/** The app shell (app#839) around the screens that aren't one page's. */
export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <AppShell>{children}</AppShell>;
}
