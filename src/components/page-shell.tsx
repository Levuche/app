import { LevucheLogo } from './levuche-logo';

/** A centred column for simple pages: the placeholder home, 404 and errors. */
export function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="font-app text-app-body flex min-h-dvh items-center justify-center p-4 md:p-6">
      <div className="max-w-app-form flex w-full flex-col gap-4">
        <LevucheLogo />
        {children}
      </div>
    </main>
  );
}
