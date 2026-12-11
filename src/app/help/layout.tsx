import Link from 'next/link';
import { LevucheLogoMark, logoClasses } from '@/components/levuche-logo';
import { buttonClasses } from '@/lib/button';

/**
 * The help guides (#37) are public: anyone can read them, signed in or
 * not, so they sit outside the signed-in (app) layout and never ask for a
 * session (docs/AUTH.md). The header keeps the app's look, with a way to
 * the dashboard, which asks a signed-out visitor to sign in.
 */
export default function HelpLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="text-app-body flex min-h-dvh flex-col">
      <header className="px-gutter border-lv-line flex h-14 items-center justify-between gap-4 border-b">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" className={logoClasses()} data-levuche-logo="">
            <LevucheLogoMark />
          </Link>
          <Link
            href="/help"
            className="text-lv-text-2 hover:text-lv-link font-semibold no-underline"
          >
            Help
          </Link>
        </div>
        <Link href="/" className={buttonClasses('outline')}>
          Dashboard
        </Link>
      </header>
      {children}
    </div>
  );
}
