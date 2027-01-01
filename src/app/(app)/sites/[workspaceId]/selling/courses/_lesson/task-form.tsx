'use client';

import { useId } from 'react';
import { Checkbox, Radio } from '@/components/app-ui/choice';
import type { LessonForm } from '@/lib/courses/builder/lesson';
import { TASK_ANSWERS, type TaskSettings } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';

const WORDS = COURSE_WORDS.task;

/** What people may send for an assignment, and whether somebody reads it. */
export function TaskForm({
  form,
  disabled,
  set,
}: {
  form: LessonForm;
  disabled: boolean;
  set: (patch: Partial<LessonForm>) => void;
}) {
  const name = useId();
  const answers: TaskSettings['answers'] = form.task?.answers ?? [
    ...TASK_ANSWERS,
  ];
  const looks =
    form['rules.completion']?.t === 'approved' ? 'approved' : 'sent';
  return (
    <div className="flex min-w-0 flex-col gap-5" data-task>
      <fieldset
        disabled={disabled}
        className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      >
        <legend className="text-app-label mb-2 p-0 font-semibold">
          {WORDS.answers}
        </legend>
        {TASK_ANSWERS.map((one) => (
          <Checkbox
            key={one}
            label={WORDS.takes[one]}
            checked={answers.includes(one)}
            onChange={(event) =>
              set({
                task: {
                  answers: TASK_ANSWERS.filter((other) =>
                    other === one
                      ? event.target.checked
                      : answers.includes(other)
                  ),
                },
              })
            }
          />
        ))}
        {answers.length ? null : (
          <p role="status" className="text-lv-danger m-0">
            {WORDS.takesNone} {COURSE_WORDS.notSaved}
          </p>
        )}
      </fieldset>
      <fieldset
        disabled={disabled}
        className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0"
      >
        <legend className="text-app-label mb-2 p-0 font-semibold">
          {WORDS.look}
        </legend>
        {(['approved', 'sent'] as const).map((one) => (
          <Radio
            key={one}
            name={name}
            label={WORDS.looks[one]}
            checked={looks === one}
            onChange={() => set({ 'rules.completion': { t: one } })}
          />
        ))}
        {looks === 'approved' ? (
          <p className="text-lv-text-2 m-0">{WORDS.looksHint}</p>
        ) : null}
      </fieldset>
    </div>
  );
}
