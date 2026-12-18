import { LevucheLogo, LevucheLogoLink } from './levuche-logo';

/**
 * A column for simple pages: the placeholder home, 404, errors and Report a
 * page. On the app's canvas like the rest of the app (#949): from the top
 * on a phone, where centring left a gap above, and centred from 768 px.
 * `logoHref` makes the logo a link (the sign-in screen's, to levuche.com).
 */
export function PageShell({
  children,
  logoHref,
}: {
  children: React.ReactNode;
  logoHref?: string;
}) {
  return (
    <main className="font-app text-app-body bg-lv-canvas flex min-h-dvh items-start justify-center p-4 pt-6 md:items-center md:p-6">
      <div className="max-w-app-form flex w-full flex-col gap-4">
        {logoHref ? <LevucheLogoLink href={logoHref} /> : <LevucheLogo />}
        {children}
      </div>
    </main>
  );
}
