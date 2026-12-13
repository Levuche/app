'use client';

import { useSyncExternalStore } from 'react';
import { Banner } from './banner';

const listen = (change: () => void) => {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => {
    window.removeEventListener('online', change);
    window.removeEventListener('offline', change);
  };
};

/** Whether the browser says it's online; online while drawn on the server. */
export function useOnline() {
  return useSyncExternalStore(
    listen,
    () => navigator.onLine,
    () => true
  );
}

/**
 * Says so while the browser is offline (app#842), at the top of every
 * screen in the app shell, and goes when it's back. It promises nothing
 * the app doesn't do: changes made meanwhile can't reach Levuche.
 */
export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <Banner tone="warn" title="You’re offline" className="m-4 mb-0 md:mx-6">
      Changes won’t save until you’re back online.
    </Banner>
  );
}
