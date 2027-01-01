'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/app-ui/toast';
import {
  type Autosave,
  autosave,
  type Base,
  type SaveAnswer,
  type SaveView,
} from '@/lib/courses/builder/autosave';
import { leaving } from '@/lib/courses/builder/leaving';
import {
  formOf,
  formProblems,
  isUnfinished,
  type Lesson,
  lessonChanges,
  type LessonForm,
  listed,
  mergeLesson,
  mergeOrder,
  putIn,
  savableLesson,
  startPart,
  startQuestion,
  type StepKind,
} from '@/lib/courses/builder/lesson';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { putBackVersion, readLesson, writeLesson } from '../actions';

const same = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other);

/**
 * A lesson while somebody writes it. `typed` is what stands on the screen,
 * with parts that aren't finished; only finished ones go to the server, each
 * change by itself (builder/lesson.ts). What a teammate saved meanwhile
 * comes in beside it.
 */
export function useLesson({
  workspaceId,
  courseId,
  itemId,
  kind,
  lesson,
  rev,
  startId,
  language,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  itemId: string;
  kind: StepKind;
  lesson: Lesson;
  rev: number;
  /** For the one box an empty lesson starts with; made on the server. */
  startId: string;
  /** The course's. */
  language: string;
  canEdit: boolean;
}) {
  const toast = useToast();
  const [typed, setTyped] = useState<LessonForm>(() => {
    const form = formOf(lesson, kind);
    const list = kind === 'quiz' ? 'questions' : 'parts';
    if (!canEdit || listed(form, list).length) return form;
    // Nothing of it is kept until somebody writes in it.
    return kind === 'quiz'
      ? putIn(form, 'questions', startQuestion('one_answer', startId), null)
      : putIn(form, 'parts', startPart('text', startId), null);
  });
  const [view, setView] = useState<SaveView<LessonForm>>(() => ({
    value: formOf(lesson, kind),
    state: 'saved',
    message: null,
    clash: null,
  }));
  /** What is on the screen now, for what answers later: uploads, Undo. */
  const now = useRef(typed);
  /** What was handed over or came back last: anything else came from others. */
  const known = useRef(view.value);
  const at = useRef(rev);
  const saver = useRef<Autosave<LessonForm> | null>(null);

  const show = useCallback((next: LessonForm) => {
    now.current = next;
    setTyped(next);
  }, []);

  useEffect(() => {
    const start: Base<LessonForm> = { value: formOf(lesson, kind), rev };
    const one = autosave<LessonForm>({
      base: start,
      merge: mergeLesson,
      save: async (value, base): Promise<SaveAnswer<LessonForm>> => {
        const answer = await writeLesson(
          workspaceId,
          courseId,
          itemId,
          lessonChanges(value, base.value, kind),
          base.rev
        );
        if (answer.ok) {
          at.current = answer.rev;
          // As typed, not as kept: a space at the end stays under the cursor.
          return { ok: true, base: { value, rev: answer.rev } };
        }
        if ('lesson' in answer) {
          at.current = answer.rev;
          toast.show(COURSE_WORDS.lesson.bothIn);
          return {
            ok: false,
            reason: 'changed',
            base: { value: formOf(answer.lesson, kind), rev: answer.rev },
          };
        }
        return {
          ok: false,
          reason: 'no',
          message:
            answer.reason === 'gone'
              ? COURSE_WORDS.lesson.gone
              : 'problems' in answer &&
                  answer.problems?.some(
                    (problem) => problem.what === 'too-long' && !problem.at
                  )
                ? COURSE_WORDS.lesson.tooLong
                : answer.message,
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
          (name) => !same(before[name as 'title'], next.value[name as 'title'])
        );
        if (!theirs.length) return;
        const mine = now.current;
        show({
          ...mine,
          ...Object.fromEntries(
            theirs.map((name) => [name, next.value[name as 'title']])
          ),
          parts: mergeOrder(before.parts, mine.parts, next.value.parts),
          questions: mergeOrder(
            before.questions,
            mine.questions,
            next.value.questions
          ),
        });
      },
    });
    saver.current = one;
    const warn = (event: BeforeUnloadEvent) => {
      // What isn't finished isn't kept either.
      if (one.waiting() || isUnfinished(now.current)) event.preventDefault();
    };
    const look = async () => {
      if (document.visibilityState !== 'visible' || one.waiting()) return;
      const answer = await readLesson(
        workspaceId,
        courseId,
        itemId,
        at.current
      ).catch(() => null);
      if (!answer?.ok || !answer.lesson || one.waiting()) return;
      at.current = answer.rev;
      one.fresh({ value: formOf(answer.lesson, kind), rev: answer.rev });
    };
    // Back with the browser's Back shows what was here before: read again.
    void look();
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', look);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', look);
      if (one.waiting()) leaving(one.flush());
      one.stop();
    };
    // The lesson as it was when the screen opened; what changes later comes
    // with a save's answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, courseId, itemId]);

  /** Changes what's on the screen; what can be saved of it is. */
  const change = useCallback(
    (make: (form: LessonForm) => LessonForm) => {
      if (!canEdit) return;
      const next = make(now.current);
      if (next === now.current) return;
      show(next);
      const ready = savableLesson(next, known.current, kind);
      known.current = ready;
      saver.current?.change(ready);
    },
    [canEdit, kind, show]
  );
  const set = useCallback(
    (patch: Partial<LessonForm>) =>
      change((form) => ({ ...form, ...patch }) as LessonForm),
    [change]
  );

  /** Puts an older version in; answers what stood there, for Undo. */
  const putBack = useCallback(
    async (versionId: string): Promise<LessonForm | string> => {
      await saver.current?.flush();
      const before = now.current;
      if (!saver.current || saver.current.waiting())
        return COURSE_WORDS.refused['try-again'];
      const answer = await putBackVersion(
        workspaceId,
        courseId,
        itemId,
        versionId,
        at.current
      ).catch(() => null);
      if (!answer?.ok)
        return answer?.message ?? COURSE_WORDS.refused['try-again'];
      const read = await readLesson(workspaceId, courseId, itemId, null).catch(
        () => null
      );
      if (!read?.ok || !read.lesson) return COURSE_WORDS.refused['try-again'];
      at.current = read.rev;
      const value = formOf(read.lesson, kind);
      // All of it is another now, what wasn't finished too.
      known.current = value;
      show(value);
      saver.current.fresh({ value, rev: read.rev });
      return before;
    },
    [workspaceId, courseId, itemId, kind, show]
  );

  const problems = useMemo(() => formProblems(typed, kind), [typed, kind]);
  const where = useMemo(
    () => ({ courseId, itemId, language }),
    [courseId, itemId, language]
  );
  return {
    typed,
    canEdit,
    /** Where a file dropped on the lesson goes. */
    where,
    change,
    set,
    problems,
    putBack,
    state: view.state,
    message: view.message,
    clash: view.clash?.names ?? null,
    again: () => void saver.current?.again(),
    choose: (whose: 'mine' | 'theirs') => void saver.current?.choose(whose),
  };
}
export type LessonEdit = ReturnType<typeof useLesson>;
