import { Skeleton } from '@/components/app-ui/loading';

/**
 * What a screen shows from the press that opens it until it's ready: its
 * title's place and a few cards, in grey. The shell around it stays, so the
 * menu still works. Nothing shows for the first 300 ms, as everywhere
 * (app-ui/loading.tsx), so a quick screen doesn't flash; that wait is CSS,
 * because this also shows before the app's JavaScript has loaded.
 */
export function ScreenLoading() {
  return (
    <main
      aria-busy="true"
      data-screen-loading
      className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6"
    >
      <p role="status" className="sr-only">
        Loading…
      </p>
      <div
        aria-hidden
        className="flex animate-[lv-appear_1ms_linear_300ms_backwards] flex-col gap-6"
      >
        <Skeleton className="h-8 w-40 max-w-full" />
        {['h-32', 'h-48', 'h-32'].map((height, i) => (
          <div
            key={i}
            className={`border-lv-line rounded-app-lg flex flex-col gap-3 border p-4 ${height}`}
          >
            <Skeleton className="h-5 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        ))}
      </div>
    </main>
  );
}
