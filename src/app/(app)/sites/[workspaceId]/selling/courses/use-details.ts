'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Details } from '@/lib/courses/builder/actions';
import {
  type Autosave,
  autosave,
  type SaveAnswer,
  type SaveView,
} from '@/lib/courses/builder/autosave';
import {
  detailChanges,
  type DetailFields,
  type DetailName,
  detailProblems,
  fieldsOf,
  savable,
} from '@/lib/courses/builder/details';
import { leaving } from '@/lib/courses/builder/leaving';
import { saveCourse } from './actions';

const same = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * A course's details while somebody fills them in: what they typed, what is
 * wrong with it, and saving it by itself. `typed` may hold an answer that
 * isn't finished; only finished ones go to the server (builder/details.ts).
 */
export function useDetails({
  workspaceId,
  courseId,
  details,
}: {
  workspaceId: string;
  courseId: string;
  details: Details;
}) {
  const [typed, setTyped] = useState<DetailFields>(() => fieldsOf(details));
  const [view, setView] = useState<SaveView<DetailFields>>(() => ({
    value: fieldsOf(details),
    state: 'saved',
    message: null,
    clash: null,
  }));
  /** What was handed over or came back last: anything else came from others. */
  const known = useRef<DetailFields>(typed);
  const saver = useRef<Autosave<DetailFields> | null>(null);

  useEffect(() => {
    const start = fieldsOf(details);
    const one = autosave<DetailFields>({
      base: { value: start, rev: 0 },
      save: async (value, base): Promise<SaveAnswer<DetailFields>> => {
        const { changes, seen } = detailChanges(value, base.value);
        const answer = await saveCourse(workspaceId, courseId, changes, seen);
        // As typed, not as kept: a space at the end stays under the cursor.
        if (answer.ok) return { ok: true, base: { value, rev: answer.rev } };
        if ('details' in answer && 'rev' in answer)
          return {
            ok: false,
            reason: 'changed',
            base: {
              value: fieldsOf(answer.details as Details),
              rev: Number(answer.rev),
            },
          };
        return {
          ok: false,
          reason: 'no',
          message: answer.message,
          again: answer.reason === 'try-again',
        };
      },
      onView: (next) => {
        const before = known.current;
        known.current = next.value;
        setView(next);
        const theirs = [
          ...new Set([...Object.keys(before), ...Object.keys(next.value)]),
        ].filter(
          (name) =>
            !same(before[name as DetailName], next.value[name as DetailName])
        );
        if (theirs.length)
          setTyped((was) => ({
            ...was,
            ...Object.fromEntries(
              theirs.map((name) => [name, next.value[name as DetailName]])
            ),
          }));
      },
    });
    saver.current = one;
    const warn = (event: BeforeUnloadEvent) => {
      if (one.waiting()) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      // Going to another screen: what waits is sent now.
      if (one.waiting()) leaving(one.flush());
      one.stop();
    };
    // The details as they were when the screen opened; what changes later
    // comes with a save's answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, courseId]);

  const problems = useMemo(() => detailProblems(typed), [typed]);
  const set = (patch: Partial<DetailFields>) => {
    const next = { ...typed, ...patch };
    setTyped(next);
    const ready = savable(next, known.current);
    known.current = ready;
    saver.current?.change(ready);
  };
  return {
    typed,
    set,
    problems,
    state: view.state,
    message: view.message,
    clash: view.clash,
    again: () => void saver.current?.again(),
    choose: (whose: 'mine' | 'theirs') => void saver.current?.choose(whose),
  };
}
export type DetailsForm = ReturnType<typeof useDetails>;
