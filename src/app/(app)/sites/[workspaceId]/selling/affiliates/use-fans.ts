'use client';

import { useAffiliatesApi, useSaaSAuth } from '@buildbase/sdk/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  countWaitingFans,
  type FansApi,
  readAllFans,
} from '@/lib/selling/all-fans';
import {
  FANS_CHANGED,
  type FanInTable,
} from '@/lib/selling/owner-program-form';

const NONE: FanInTable[] = [];

/**
 * One read of the page's fans with the person's own session, once they're
 * signed in; the newest read wins, and one that fails keeps what was shown.
 */
function useFansRead<T>(
  workspaceId: string,
  enabled: boolean,
  read: (api: FansApi, workspaceId: string, signal: AbortSignal) => Promise<T>,
  none: T
) {
  const api = useAffiliatesApi();
  const person = useSaaSAuth().user?.id ?? null;
  const ready = enabled && person !== null;
  const [answer, setAnswer] = useState({
    data: none,
    done: false,
    failed: false,
  });
  const last = useRef<AbortController | null>(null);
  const start = useCallback(async () => {
    if (!ready) return null;
    last.current?.abort();
    const mine = new AbortController();
    last.current = mine;
    const found = await read(api, workspaceId, mine.signal).then(
      (data) => ({ data }),
      () => null
    );
    return mine.signal.aborted ? null : { found };
  }, [api, workspaceId, ready, read]);
  const show = useCallback((ended: Awaited<ReturnType<typeof start>>) => {
    if (!ended) return;
    const { found } = ended;
    setAnswer((now) => ({
      data: found ? found.data : now.data,
      done: true,
      failed: !found,
    }));
  }, []);
  const refetch = useCallback(async () => show(await start()), [show, start]);
  useEffect(() => {
    void start().then(show);
    return () => last.current?.abort();
  }, [show, start]);
  return { ...answer, refetch };
}

/** Every fan in the page's programs, those waiting for a yes first. */
export const useFans = (workspaceId: string) =>
  useFansRead(workspaceId, true, readAllFans, NONE);

/** The fans waiting for the owner's yes; 0 while unknown. */
export function useFansWaiting(workspaceId: string, enabled: boolean): number {
  const { data, refetch } = useFansRead(
    workspaceId,
    enabled,
    countWaitingFans,
    0
  );
  useEffect(() => {
    if (!enabled) return;
    const again = () => void refetch();
    window.addEventListener(FANS_CHANGED, again);
    return () => window.removeEventListener(FANS_CHANGED, again);
  }, [enabled, refetch]);
  return data;
}
