'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  askAgain,
  mediaStatus,
  type MediaView,
  stillOnItsWay,
} from '@/lib/courses/builder/media';

const LOOK_MS = 5000;
/** The video's host is asked itself once in so many looks: a minute. */
const ASK_EVERY = 12;

/**
 * The files a lesson shows, and how each is doing. While one isn't ready
 * it's looked at every few seconds, and not while the tab is hidden.
 */
export function useFiles({
  workspaceId,
  first,
  ids,
  canEdit,
}: {
  workspaceId: string;
  first: readonly MediaView[];
  /** What the lesson shows now. */
  ids: readonly string[];
  canEdit: boolean;
}) {
  const [files, setFiles] = useState<ReadonlyMap<string, MediaView>>(
    () => new Map(first.map((one) => [one.id, one]))
  );
  /** Asked for and not there: deleted, or never this page's. */
  const [missing, setMissing] = useState<ReadonlySet<string>>(
    () => new Set(ids.filter((id) => !first.some((one) => one.id === id)))
  );
  const put = useCallback(
    (...some: MediaView[]) =>
      setFiles(
        (was) => new Map([...was, ...some.map((one) => [one.id, one] as const)])
      ),
    []
  );
  const read = useCallback(
    async (some: readonly string[]) => {
      put(...(await mediaStatus(workspaceId, some)));
    },
    [workspaceId, put]
  );

  const wanted = ids.join();
  const unknown = ids.filter((id) => !files.has(id) && !missing.has(id)).join();
  useEffect(() => {
    if (!canEdit || !unknown) return;
    let left = false;
    const some = unknown.split(',');
    void mediaStatus(workspaceId, some).then((found) => {
      // With no answer at all nothing is said: the next change asks again.
      if (left || !found.length) return;
      put(...found);
      setMissing(
        (was) =>
          new Set([
            ...was,
            ...some.filter((id) => !found.some((one) => one.id === id)),
          ])
      );
    });
    return () => {
      left = true;
    };
  }, [canEdit, unknown, workspaceId, put]);

  const going = useMemo(
    () =>
      wanted
        .split(',')
        .filter((id) => {
          const one = files.get(id);
          return one && stillOnItsWay(one);
        })
        .join(),
    [wanted, files]
  );
  const looks = useRef(0);
  useEffect(() => {
    if (!canEdit || !going) return;
    const timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const some = going.split(',');
      looks.current += 1;
      if (looks.current % ASK_EVERY === 0)
        for (const id of some)
          void askAgain(workspaceId, id).then((answer) => {
            if (answer.ok) put(answer.media);
          });
      else void read(some);
    }, LOOK_MS);
    return () => clearInterval(timer);
  }, [canEdit, going, workspaceId, read, put]);

  return useMemo(
    () => ({
      get: (id: string) => files.get(id),
      isMissing: (id: string) => missing.has(id),
      put,
      /** Reads one again now, as after its captions changed. */
      look: (id: string) => void read([id]),
    }),
    [files, missing, put, read]
  );
}
export type LessonFiles = ReturnType<typeof useFiles>;
