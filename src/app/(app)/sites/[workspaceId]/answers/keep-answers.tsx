'use client';

import { useActionState, useState } from 'react';
import { SelectField } from '@/components/app-ui';
import { PressOnce } from '@/components/press-once';
import { KEEP_CHOICES, KEEP_WORDS, type KeepDays } from '@/lib/answers-keep';
import { buttonClasses } from '@/lib/button';
import { keepAnswersFor, type KeepAnswersState } from './actions';

/**
 * How long the page keeps its answers (#663), for whoever may delete them:
 * until someone deletes them, or some days. Choosing a length that some
 * answers are past already asks once more, as those can't come back.
 */
export function KeepAnswers({
  workspaceId,
  kept,
}: {
  workspaceId: string;
  kept: KeepDays | null;
}) {
  const saved = kept === null ? 'never' : String(kept);
  const [picked, setPicked] = useState(saved);
  const [state, action] = useActionState<KeepAnswersState, FormData>(
    keepAnswersFor,
    null
  );
  // The question is about one length: choosing another takes it back.
  const asked =
    state && !state.ok && 'ask' in state && String(state.ask.days) === picked
      ? state.ask
      : null;
  const said = state && 'message' in state ? state : null;
  return (
    <section
      aria-labelledby="answers-keep"
      data-answers-keep={saved}
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex max-w-2xl flex-col gap-3 border"
    >
      <h2 id="answers-keep" className="text-app-heading m-0 font-semibold">
        How long answers are kept
      </h2>
      <p className="text-lv-text-2 m-0">
        Answers stay until you delete them, unless you choose a time here. Older
        ones are then deleted each night and can’t be brought back. Copies in
        your email, your spreadsheets or another tool stay there.
      </p>
      <form action={action} className="m-0 flex flex-col gap-3">
        <input type="hidden" name="workspaceId" value={workspaceId} />
        <div className="max-w-xs">
          <SelectField
            label="Delete answers"
            name="keep"
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="never">Only when I delete them</option>
            {KEEP_CHOICES.map((days) => (
              <option key={days} value={String(days)}>
                After {KEEP_WORDS[days]}
              </option>
            ))}
          </SelectField>
        </div>
        {asked ? (
          <div
            role="alert"
            data-answers-keep-ask
            className="border-lv-danger rounded-app-md flex flex-col gap-3 border p-3"
          >
            <input type="hidden" name="sure" value={asked.days} />
            <p className="m-0 font-semibold">
              {asked.older === 1
                ? `1 answer is older than ${KEEP_WORDS[asked.days]} and will be deleted tonight.`
                : `${asked.older} answers are older than ${KEEP_WORDS[asked.days]} and will be deleted tonight.`}
            </p>
            <p className="text-lv-text-2 m-0">
              Download your answers as a spreadsheet first if you want to keep a
              copy.
            </p>
            <div className="flex flex-wrap gap-2">
              <PressOnce className={buttonClasses('danger')} busy="Saving…">
                Delete after {KEEP_WORDS[asked.days]}
              </PressOnce>
              <button
                type="button"
                className={buttonClasses('quiet')}
                onClick={() => setPicked(saved)}
              >
                Keep them
              </button>
            </div>
          </div>
        ) : (
          <PressOnce
            className={buttonClasses('outline', 'self-start')}
            busy="Saving…"
            disabled={picked === saved}
          >
            Save
          </PressOnce>
        )}
      </form>
      <p role="status" className="m-0 empty:hidden" data-answers-keep-said>
        {said && !asked ? said.message : ''}
      </p>
    </section>
  );
}
