'use client';

import { useId } from 'react';
import { Radio, Switch } from '@/components/app-ui/choice';
import { TextArea } from '@/components/app-ui/field';
import {
  type LessonForm,
  listed,
  type StepKind,
} from '@/lib/courses/builder/lesson';
import { problemAt } from '@/lib/courses/builder/problems';
import {
  type Completion,
  type CourseRules,
  NOTES_MAX,
  type Problem,
} from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { NumberField } from './question-form';

const WORDS = COURSE_WORDS.done;
const WATCHED_START = 90;
type Way = Exclude<Completion['t'], 'unknown'>;
/** An assignment's ways are in what it asks (task-form.tsx). */
const WAYS: Record<StepKind, readonly Way[]> = {
  lesson: ['marked', 'opened', 'watched'],
  quiz: ['passed', 'sent'],
  assignment: [],
};

/** When it counts as done, and whether it must be; free; the team's notes. */
export function DoneRules({
  kind,
  form,
  problems,
  courseWay,
  sectionFree,
  disabled,
  set,
}: {
  kind: StepKind;
  form: LessonForm;
  problems: Partial<Record<keyof LessonForm, Problem[]>>;
  /** What the course says for lessons that say nothing. */
  courseWay: CourseRules['completion'];
  /** Free by its section, so it can't be anything else here. */
  sectionFree: boolean;
  disabled: boolean;
  set: (patch: Partial<LessonForm>) => void;
}) {
  const name = useId();
  const own = form['rules.completion'];
  const films = listed(form, 'parts').some(
    (one) => one.type === 'video' || one.type === 'audio'
  );
  const mark = form['quiz.pass_mark_percent'];
  const byItself: Way =
    kind === 'lesson'
      ? courseWay && courseWay.t !== 'unknown'
        ? courseWay.t
        : 'marked'
      : mark
        ? 'passed'
        : 'sent';
  const now = own?.t ?? byItself;
  return (
    <div className="flex min-w-0 flex-col gap-5" data-done-rules>
      {WAYS[kind].length ? (
        <fieldset
          disabled={disabled}
          className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
        >
          <legend className="text-app-label mb-2 p-0 font-semibold">
            {WORDS.title}
          </legend>
          {own?.t === 'unknown' ? (
            <p className="text-lv-text-2 m-0">{WORDS.unknown}</p>
          ) : (
            <>
              <Radio
                name={name}
                label={
                  kind === 'lesson'
                    ? WORDS.course(WORDS.ways[byItself])
                    : WORDS.ways[byItself]
                }
                checked={own === undefined}
                onChange={() => set({ 'rules.completion': undefined })}
              />
              {WAYS[kind]
                .filter((way) => way !== byItself || own?.t === way)
                .map((way) => (
                  <Radio
                    key={way}
                    name={name}
                    value={way}
                    label={WORDS.ways[way]}
                    checked={own?.t === way}
                    onChange={() =>
                      set({
                        'rules.completion':
                          way === 'watched'
                            ? { t: way, percent: WATCHED_START }
                            : { t: way },
                      })
                    }
                  />
                ))}
              {own?.t === 'watched' ? (
                <NumberField
                  label={WORDS.percent}
                  value={own.percent}
                  min={50}
                  max={100}
                  whole
                  disabled={disabled}
                  error={problemAt(
                    problems['rules.completion'],
                    'completion.percent'
                  )}
                  onChange={(percent) =>
                    set({
                      'rules.completion': {
                        t: 'watched',
                        percent: percent ?? NaN,
                      },
                    })
                  }
                />
              ) : null}
              {now === 'watched' && !films ? (
                <p role="status" className="text-lv-danger m-0">
                  {WORDS.noFilm}
                </p>
              ) : now === 'passed' && !mark ? (
                <p role="status" className="text-lv-danger m-0">
                  {WORDS.noMark}
                </p>
              ) : null}
            </>
          )}
        </fieldset>
      ) : null}
      <Switch
        label={COURSE_WORDS.settings.counts}
        hint={COURSE_WORDS.settings.countsHint}
        checked={form['rules.required'] ?? true}
        disabled={disabled}
        onChange={(event) => set({ 'rules.required': event.target.checked })}
        data-setting="required"
      />
      <Switch
        label={COURSE_WORDS.settings.preview}
        hint={COURSE_WORDS.settings.previewHint}
        checked={sectionFree || (form['rules.preview'] ?? false)}
        disabled={disabled || sectionFree}
        onChange={(event) => set({ 'rules.preview': event.target.checked })}
        data-setting="preview"
      />
      <p className="text-lv-text-2 m-0">{WORDS.more}</p>
      <TextArea
        label={WORDS.notes}
        hint={WORDS.notesHint}
        optional
        rows={3}
        maxLength={NOTES_MAX}
        dir="auto"
        value={form.notes ?? ''}
        disabled={disabled}
        onChange={(event) => set({ notes: event.target.value })}
        data-notes
      />
    </div>
  );
}
