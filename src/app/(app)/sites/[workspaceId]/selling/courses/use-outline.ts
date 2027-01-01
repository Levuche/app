'use client';

import { useEffect, useState } from 'react';
import { useToast } from '@/components/app-ui/toast';
import {
  outlineOps,
  type OutlineServer,
} from '@/lib/courses/builder/outline-ops';
import type {
  Draft,
  OutlineAnswer,
  QueueView,
} from '@/lib/courses/builder/outline-queue';
import { COURSE_WORDS } from '@/lib/courses-copy';
import {
  addLessons,
  copyLesson,
  moveLesson,
  putBackLesson,
  readOutline,
  removeLesson,
  saveLesson,
  saveLessonRules,
} from './actions';

/** An action's answer is what the queue reads, field by field. */
const asAnswer = async (answer: Promise<unknown>) =>
  (await answer) as OutlineAnswer;

const serverFor = (page: string, course: string): OutlineServer => ({
  add: (trees, to, rev) => asAnswer(addLessons(page, course, trees, to, rev)),
  copy: (id, title, rev) => asAnswer(copyLesson(page, course, id, title, rev)),
  edit: (id, changes, rev) =>
    asAnswer(saveLesson(page, course, id, changes, rev)),
  move: (id, to, rev) => asAnswer(moveLesson(page, course, id, to, rev)),
  remove: (id, rev) => asAnswer(removeLesson(page, course, id, rev)),
  putBack: (id, to, rev) => asAnswer(putBackLesson(page, course, id, to, rev)),
  rules: (rules, rev) => asAnswer(saveLessonRules(page, course, rules, rev)),
});

/**
 * A course's outline on a screen: what it shows and each change it can make
 * (outline-ops.ts). It's read again when somebody comes back to the tab, or
 * to this screen with the browser's Back.
 */
export function useOutline({
  workspaceId,
  courseId,
  draft,
}: {
  workspaceId: string;
  courseId: string;
  draft: Draft;
}) {
  const toast = useToast();
  const [view, setView] = useState<QueueView>(() => ({
    items: draft.items,
    state: 'saved',
    message: null,
    keyOf: (id) => id,
  }));
  /** What Undo takes back next, by name. */
  const [undoes, setUndoes] = useState<string | null>(null);
  const [ops] = useState(() =>
    outlineOps({
      draft,
      server: serverFor(workspaceId, courseId),
      onView: setView,
      onUndos: setUndoes,
      tell: (words, how) =>
        toast.show(words, {
          tone: how?.bad ? 'err' : 'ok',
          detail: how?.detail,
          action: how?.putBack && {
            label: COURSE_WORDS.outline.putBack,
            run: how.putBack,
          },
        }),
    })
  );

  useEffect(() => {
    let left = false;
    const look = async () => {
      if (document.visibilityState !== 'visible' || ops.waiting()) return;
      const answer = await readOutline(workspaceId, courseId, ops.rev()).catch(
        () => null
      );
      if (!left && answer?.ok && answer.draft) ops.fresh(answer.draft);
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (ops.waiting()) event.preventDefault();
    };
    void look();
    document.addEventListener('visibilitychange', look);
    window.addEventListener('beforeunload', warn);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('beforeunload', warn);
    };
  }, [workspaceId, courseId, ops]);

  return {
    items: view.items,
    state: view.state,
    message: view.message,
    keyOf: view.keyOf,
    undoes,
    ops,
  };
}
