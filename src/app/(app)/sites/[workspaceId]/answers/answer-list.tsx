'use client';

import { useActionState, useState } from 'react';
import { TrashIcon } from '@/components/app-icons';
import { IconButton } from '@/components/icon-button';
import { LocalTime, useLocalTimeWords } from '@/components/local-time';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { type DeleteAnswersState, deleteAnswers } from './actions';

/** One answer as the list draws it: what the server already worked out. */
export interface ListedAnswer {
  id: string;
  createdAt: string;
  isNew: boolean;
  section: string;
  /** Where it was sent from, as "maya.levuche.page/book". */
  from: string;
  rows: { label: string; text: string }[];
}

const badge =
  'inline-flex items-center rounded-full px-2.5 py-0.5 text-app-small font-semibold';
const tick = 'size-[22px] shrink-0 cursor-pointer accent-[var(--lv-primary)]';

/**
 * An answer's tick box, named by when it was sent in the creator's own
 * time, the same words the card shows (#703): it used to read GMT.
 */
function AnswerTick({
  sentAt,
  checked,
  onChange,
}: {
  sentAt: string;
  checked: boolean;
  onChange: () => void;
}) {
  const when = useLocalTimeWords(sentAt);
  return (
    <input
      type="checkbox"
      className={`${tick} mt-0.5`}
      checked={checked}
      onChange={onChange}
      aria-label={`Select the answer sent ${when}`}
      data-answer-tick
    />
  );
}

/**
 * The answers on one page of the Answers tab, each a card. With `canDelete`
 * (app:audience:manage), each has a tick box and a delete button, and the
 * ticked ones can be deleted together after one confirm.
 */
export function AnswerList({
  workspaceId,
  answers,
  canDelete,
}: {
  workspaceId: string;
  answers: ListedAnswer[];
  canDelete: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [confirming, setConfirming] = useState<string[] | null>(null);
  // Once deleted, nothing stays ticked and the confirm closes.
  const [state, action] = useActionState<DeleteAnswersState, FormData>(
    async (previous, form) => {
      const next = await deleteAnswers(previous, form);
      if (next?.ok) {
        setPicked([]);
        setConfirming(null);
      }
      return next;
    },
    null
  );
  const shown = new Set(answers.map((one) => one.id));
  const ticked = picked.filter((id) => shown.has(id));
  const all = answers.length > 0 && ticked.length === answers.length;
  const toggle = (id: string) =>
    setPicked((now) =>
      now.includes(id) ? now.filter((one) => one !== id) : [...now, id]
    );
  const asking = confirming?.length ?? 0;
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {canDelete ? (
        <div
          className="flex min-h-11 flex-wrap items-center justify-between gap-3"
          data-answers-toolbar
        >
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
            <input
              type="checkbox"
              className={tick}
              checked={all}
              onChange={() =>
                setPicked(all ? [] : answers.map((one) => one.id))
              }
              data-answers-all
            />
            Select all on this page
          </label>
          {ticked.length ? (
            <button
              type="button"
              className={buttonClasses('danger')}
              onClick={() => setConfirming(ticked)}
              data-answers-delete-picked
            >
              <TrashIcon />
              Delete {ticked.length}
            </button>
          ) : null}
        </div>
      ) : null}
      {asking ? (
        <form
          action={action}
          role="alertdialog"
          aria-labelledby="answers-confirm"
          data-answers-confirm
          className="border-lv-danger bg-lv-surface rounded-app-lg p-card flex flex-col gap-3 border"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          {confirming?.map((id) => (
            <input key={id} type="hidden" name="id" value={id} />
          ))}
          <p id="answers-confirm" className="m-0 font-semibold">
            {asking === 1
              ? 'Delete this answer? It can’t be brought back.'
              : `Delete ${asking} answers? They can’t be brought back.`}
          </p>
          <p className="text-lv-text-2 m-0">
            Download your answers as a spreadsheet first if you want to keep a
            copy.
          </p>
          <div className="flex flex-wrap gap-2">
            <PressOnce className={buttonClasses('danger')} busy="Deleting…">
              {asking === 1 ? 'Delete it' : `Delete ${asking}`}
            </PressOnce>
            <button
              type="button"
              className={buttonClasses('quiet')}
              onClick={() => setConfirming(null)}
            >
              Keep {asking === 1 ? 'it' : 'them'}
            </button>
          </div>
        </form>
      ) : null}
      {state ? (
        <p
          role="status"
          data-answers-outcome
          className={
            state.ok
              ? 'text-lv-success m-0 font-semibold'
              : 'text-lv-danger m-0'
          }
        >
          {state.message}
        </p>
      ) : null}
      <ol className="m-0 flex list-none flex-col gap-3 p-0">
        {answers.map((one) => {
          const on = ticked.includes(one.id);
          return (
            <li
              key={one.id}
              data-answer
              data-answer-id={one.id}
              className={`bg-lv-surface rounded-app-md flex gap-3 border p-4 transition-colors motion-reduce:transition-none ${on ? 'border-lv-link' : 'border-lv-line'}`}
            >
              {canDelete ? (
                <AnswerTick
                  sentAt={one.createdAt}
                  checked={on}
                  onChange={() => toggle(one.id)}
                />
              ) : null}
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {one.isNew ? (
                        <span
                          className={`${badge} bg-lv-accent-soft text-lv-on-accent-soft`}
                          data-answer-new
                        >
                          New
                        </span>
                      ) : null}
                      <span
                        className={`${badge} bg-lv-surface-2 text-lv-text`}
                        data-answer-section
                      >
                        {one.section}
                      </span>
                    </div>
                    <p className="text-app-small text-lv-text-2 m-0 [overflow-wrap:anywhere]">
                      <LocalTime iso={one.createdAt} /> · from {one.from}
                    </p>
                  </div>
                  {canDelete ? (
                    <IconButton
                      label="Delete this answer"
                      tip="Delete"
                      icon={<TrashIcon />}
                      className="-me-2 -mt-2 shrink-0"
                      onClick={() => setConfirming([one.id])}
                      data-answer-delete
                    />
                  ) : null}
                </div>
                <dl className="m-0 grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(8rem,max-content)_1fr]">
                  {one.rows.map((row, n) => (
                    <div key={n} className="contents">
                      <dt className="text-lv-text-2 font-semibold">
                        {row.label}
                      </dt>
                      <dd className="m-0 mb-1 [overflow-wrap:anywhere] whitespace-pre-line sm:mb-0">
                        {row.text || '—'}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
