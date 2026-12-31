'use client';

import { useState } from 'react';
import { Radio } from '@/components/app-ui/choice';
import { SelectField, TextField } from '@/components/app-ui/field';
import type { Details } from '@/lib/courses/builder/actions';
import {
  type Finish,
  finishOf,
  type FinishWay,
  PERCENT_START,
  rulesOf,
} from '@/lib/courses/builder/finish';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { problemAt } from '@/lib/courses/builder/problems';
import { placesOf } from '@/lib/courses/opens';
import type { Completion } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { fieldNames, Picked } from './details-form';
import { SaveNotes } from './save-notes';
import { useDetails } from './use-details';

const WORDS = COURSE_WORDS.finish;
const WAYS: FinishWay[] = ['all', 'percent', 'named', 'none'];
/** How a plain lesson can be done, for the whole course at once. */
const LESSON_WAYS = ['marked', 'opened', 'watched'] as const;
const WATCHED_START = 90;

/** When somebody has finished the course, and when a lesson is done. */
export function FinishForm({
  workspaceId,
  courseId,
  details,
  items,
  canEdit,
}: {
  workspaceId: string;
  courseId: string;
  details: Details;
  items: Pick<OutlineItem, 'id' | 'parent' | 'kind' | 'title' | 'rules'>[];
  canEdit: boolean;
}) {
  const form = useDetails({ workspaceId, courseId, details });
  const { typed, set, problems } = form;
  const disabled = !canEdit;
  const saved = finishOf(typed['rules.finish'] ?? []);
  // Kept while another way is tried, so going back finds it again.
  const [kept, setKept] = useState<Finish>(
    saved ?? { way: 'all', percent: PERCENT_START, items: [] }
  );
  const finish = saved ?? { ...kept, way: null };
  const change = (patch: Partial<Finish>) => {
    const next = { ...kept, ...(saved ?? {}), ...patch };
    setKept({ ...next, items: next.items.length ? next.items : kept.items });
    set({ 'rules.finish': rulesOf(next) });
  };
  const places = placesOf(items);
  const steps = items.filter((one) => one.kind !== 'section');
  const required = steps.filter((one) =>
    places.line(one.id).every((up) => up.rules.required)
  ).length;
  const completion = typed['rules.completion'] ?? { t: 'marked' as const };
  const wrong = problems['rules.finish'];
  const pick = (
    <div className="ms-6 flex min-w-0 flex-col gap-2">
      <SelectField
        label={finish.way === 'named' ? WORDS.pick : WORDS.also}
        optional={finish.way !== 'named'}
        value=""
        disabled={disabled}
        error={problemAt(wrong, 'finish.0.items')}
        onChange={(event) =>
          change({ items: [...finish.items, event.target.value] })
        }
      >
        <option value="">{WORDS.pickOne}</option>
        {steps
          .filter((one) => !finish.items.includes(one.id))
          .map((one) => (
            <option key={one.id} value={one.id}>
              {one.title}
            </option>
          ))}
      </SelectField>
      <Picked
        values={finish.items}
        nameOf={(id) => places.get(id)?.title ?? WORDS.pickedGone}
        remove={WORDS.picked}
        disabled={disabled}
        onChange={(next) => change({ items: next })}
      />
    </div>
  );
  return (
    <div
      data-finish
      data-save={form.state}
      className="max-w-app-form flex min-w-0 flex-col gap-6"
    >
      {canEdit ? (
        <SaveNotes
          state={form.state}
          message={form.message}
          clash={form.clash && fieldNames(form.clash.names)}
          onAgain={form.again}
          onChoose={form.choose}
        />
      ) : null}
      <fieldset
        disabled={disabled}
        className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0"
      >
        <legend className="sr-only">{WORDS.intro}</legend>
        {saved ? null : <p className="text-lv-text-2 m-0">{WORDS.unknown}</p>}
        {WAYS.map((way) => (
          <div key={way} className="flex min-w-0 flex-col gap-3">
            <Radio
              name="finish"
              value={way}
              label={WORDS.main[way]}
              checked={finish.way === way}
              onChange={() =>
                change({
                  way,
                  items: way === 'named' ? kept.items : finish.items,
                })
              }
            />
            {finish.way !== way ? null : way === 'percent' ? (
              <>
                <TextField
                  label={WORDS.percent}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={100}
                  value={Number.isNaN(finish.percent) ? '' : finish.percent}
                  disabled={disabled}
                  error={problemAt(wrong, 'finish.0.percent')}
                  onChange={(event) =>
                    change({
                      percent:
                        event.target.value === ''
                          ? NaN
                          : Number(event.target.value),
                    })
                  }
                  className="ms-6 max-w-60"
                />
                {pick}
              </>
            ) : way === 'none' ? (
              <p className="text-lv-text-2 m-0 ms-6">{WORDS.noneNote}</p>
            ) : (
              pick
            )}
          </div>
        ))}
        {steps.length ? (
          <p className="text-lv-text-2 m-0" data-finish-count>
            {WORDS.count(required, steps.length - required)}
          </p>
        ) : null}
      </fieldset>
      <fieldset
        disabled={disabled}
        className="border-lv-line m-0 flex min-w-0 flex-col gap-3 border-0 border-t p-0 pt-5"
      >
        <legend className="float-start w-full p-0">
          <span className="text-lead block font-semibold">{WORDS.lesson}</span>
        </legend>
        <p className="text-lv-text-2 m-0">{WORDS.lessonIntro}</p>
        {LESSON_WAYS.map((way) => (
          <Radio
            key={way}
            name="completion"
            value={way}
            label={WORDS.completion[way]}
            checked={completion.t === way}
            onChange={() =>
              set({
                'rules.completion': (way === 'watched'
                  ? { t: way, percent: WATCHED_START }
                  : { t: way }) as Completion,
              })
            }
          />
        ))}
        {completion.t === 'watched' ? (
          <TextField
            label={WORDS.watched}
            type="number"
            inputMode="numeric"
            min={50}
            max={100}
            value={Number.isNaN(completion.percent) ? '' : completion.percent}
            disabled={disabled}
            error={problemAt(
              problems['rules.completion'],
              'completion.percent'
            )}
            onChange={(event) =>
              set({
                'rules.completion': {
                  t: 'watched',
                  percent:
                    event.target.value === ''
                      ? NaN
                      : Number(event.target.value),
                },
              })
            }
            className="ms-6 max-w-60"
          />
        ) : null}
      </fieldset>
    </div>
  );
}
