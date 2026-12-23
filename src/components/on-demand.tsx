'use client';

import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';

type Module<P> = { default: ComponentType<P> };

/** A part of a screen whose code is downloaded only once it's needed. */
export type OnDemand<P> = ((props: P) => ReactNode) & {
  /** Downloads it ahead of time, so it then draws with no wait. */
  load: () => Promise<void>;
};

/**
 * A part most visits never open, or not on their first view, drawn as
 * `Waiting` until its code has arrived: `onDemand(() => import('./big').then((m) => m.Big), Waiting)`.
 * Once loaded (or loaded ahead with `load`), it draws at once. When the
 * download fails (no connection, or a new release took the old file away),
 * it says so in its own place, so the rest of the screen, and what was
 * typed in it, stays.
 */
export function onDemand<P extends object>(
  get: () => Promise<ComponentType<P>>,
  Waiting: ComponentType<P>
): OnDemand<P> {
  let here: Module<P> | null = null;
  const load = () =>
    get().then((part) => {
      here = { default: part };
      return here;
    });
  const Part = lazy((): Promise<Module<P>> => {
    // Loaded ahead: answered at once, not a promise's moment later, which
    // React would fill with `Waiting`.
    if (here) return atOnce(here);
    return load().catch(() => ({ default: NotLoaded }));
  });
  const Drawn = (props: P) => (
    <Suspense fallback={<Waiting {...props} />}>
      <Part {...props} />
    </Suspense>
  );
  return Object.assign(Drawn, {
    // A failure here is quiet: the part tries again when it's drawn.
    load: () =>
      load().then(
        () => {},
        () => {}
      ),
  });
}

/** What `lazy` reads of a promise, already answered. */
const atOnce = <T,>(value: T) =>
  ({ then: (done: (value: T) => void) => done(value) }) as Promise<T>;

function NotLoaded() {
  return (
    <p role="alert" className="text-lv-danger text-app-small m-0 font-medium">
      This part couldn’t load. Check your connection, then reload the page.
    </p>
  );
}
