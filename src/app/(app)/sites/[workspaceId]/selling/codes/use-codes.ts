'use client';

import { useCouponsApi, useSaaSAuth } from '@buildbase/sdk/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type CodeCoupon,
  type codeInput,
  type codeTerms,
  couponsFrom,
  readAllCodes,
} from '@/lib/selling/codes';

/** How a change ended: saved, or why not. */
export type CodeChange = 'saved' | 'taken' | 'failed';

/**
 * The page's codes with the person's own session, and changing them.
 * Buildbase's own hook reads one page of them and keeps only a sentence of
 * a refusal, so this reads them all and says when a code is taken. The
 * newest read wins, and one that fails keeps what was shown.
 */
export function useCodes(workspaceId: string) {
  const api = useCouponsApi();
  const person = useSaaSAuth().user?.id ?? null;
  const [answer, setAnswer] = useState<{
    codes: CodeCoupon[];
    done: boolean;
    failed: boolean;
  }>({ codes: [], done: false, failed: false });
  const [saving, setSaving] = useState(false);
  const last = useRef<AbortController | null>(null);

  const start = useCallback(async () => {
    if (person === null) return null;
    last.current?.abort();
    const mine = new AbortController();
    last.current = mine;
    const found = await readAllCodes(api, workspaceId, mine.signal).catch(
      () => null
    );
    return mine.signal.aborted ? null : { found };
  }, [api, workspaceId, person]);
  const show = useCallback((ended: Awaited<ReturnType<typeof start>>) => {
    if (!ended) return;
    setAnswer((now) => ({
      codes: ended.found ?? now.codes,
      done: true,
      failed: !ended.found,
    }));
  }, []);
  const refetch = useCallback(async () => show(await start()), [show, start]);
  useEffect(() => {
    void start().then(show);
    return () => last.current?.abort();
  }, [show, start]);

  /** One change at a time; the list then shows Buildbase's own answer. */
  const change = useCallback(
    async (
      send: () => Promise<(codes: CodeCoupon[]) => CodeCoupon[]>
    ): Promise<CodeChange> => {
      setSaving(true);
      try {
        const next = await send();
        setAnswer((now) => ({ ...now, codes: next(now.codes) }));
        return 'saved';
      } catch (error) {
        return (error as { code?: unknown } | null)?.code ===
          'COUPON_CODE_TAKEN'
          ? 'taken'
          : 'failed';
      } finally {
        setSaving(false);
      }
    },
    []
  );
  const create = useCallback(
    (input: ReturnType<typeof codeInput>) =>
      change(async () => {
        const made = couponsFrom([await api.create(workspaceId, input)]);
        return (codes) => [...made, ...codes];
      }),
    [api, change, workspaceId]
  );
  const update = useCallback(
    (
      id: string,
      terms: Partial<ReturnType<typeof codeTerms>> & { active?: boolean }
    ) =>
      change(async () => {
        const [now] = couponsFrom([await api.update(workspaceId, id, terms)]);
        return (codes) =>
          codes.map((one) => (one._id === id ? (now ?? one) : one));
      }),
    [api, change, workspaceId]
  );
  const remove = useCallback(
    (id: string) =>
      change(async () => {
        await api.remove(workspaceId, id);
        return (codes) => codes.filter((one) => one._id !== id);
      }),
    [api, change, workspaceId]
  );
  return { ...answer, saving, refetch, create, update, remove };
}
