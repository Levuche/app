import { LevucheLogo } from './levuche-logo';

/** A centred column for simple pages: the placeholder home, 404 and errors. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="px-gutter text-body py-page flex min-h-dvh items-center justify-center">
      <div className="max-w-form flex w-full flex-col gap-4">
        <LevucheLogo />
        {children}
      </div>
    </main>
  );
}
