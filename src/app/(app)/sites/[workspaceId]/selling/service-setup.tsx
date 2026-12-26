'use client';

import { itemDraftOf, type ItemView, useSaveItem } from '@buildbase/sdk/react';
import { type FormEvent, useId, useState } from 'react';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import {
  CHOICES,
  type DraftQuestion,
  newQuestion,
  serviceDraftOf,
  serviceDraftProblems,
  withServiceDraft,
} from '@/lib/selling/service-draft';
import {
  DEPOSIT_PERCENT,
  readService,
  SERVICE_QUESTIONS_MAX,
} from '@/lib/selling/services';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.productsTable.sheet.service;
const hint = 'text-lv-text-2 text-app-small m-0';
const KINDS = ['text', 'longText', 'choice', 'link'] as const;

/** A short id for a new price or benefit, as Buildbase's form makes them. */
const newId = (prefix: string) =>
  `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 8)}`;

/**
 * A service's deposit and questions (#348), beside Buildbase's product
 * form, which has no fields for them. Saved to the item as the signed-in
 * person, who Buildbase checks may manage selling; `canManage` only hides
 * what they couldn't do. Changing either asks for a new Put on sale press
 * (cardCurrent), so nothing here reaches buyers by itself.
 */
export function ServiceSetup({
  workspaceId,
  item,
  canManage,
  onSaved,
}: {
  workspaceId: string;
  item: ItemView;
  canManage: boolean;
  onSaved: (item: ItemView) => void;
}) {
  const id = useId();
  const { save, saving } = useSaveItem(workspaceId);
  const [draft, setDraft] = useState(() =>
    serviceDraftOf(item as unknown as Record<string, unknown>)
  );
  const [tried, setTried] = useState(false);
  const [failed, setFailed] = useState(false);
  const problems = tried ? serviceDraftProblems(draft) : null;
  const ready = readService({ ...item, typeKey: item.typeKey }) !== null;

  const change = (at: number, patch: Partial<DraftQuestion>) =>
    setDraft((was) => ({
      ...was,
      questions: was.questions.map((one, n) =>
        n === at ? { ...one, ...patch } : one
      ),
    }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setFailed(false);
    if (!canManage || saving) return;
    const next = withServiceDraft(
      itemDraftOf(item) as unknown as Record<string, unknown>,
      draft,
      { soldPriceIds: item.soldPriceIds ?? [], newId }
    );
    if (!next) return;
    const saved = await save(
      next as unknown as ReturnType<typeof itemDraftOf>,
      item._id
    ).catch(() => null);
    if (!saved) {
      setFailed(true);
      return;
    }
    setTried(false);
    setDraft(serviceDraftOf(saved as unknown as Record<string, unknown>));
    onSaved(saved);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4"
      data-service-setup
    >
      <h3 className="text-app-body m-0 font-semibold">{WORDS.title}</h3>
      <p className={hint}>{WORDS.lead}</p>
      {ready ? null : (
        <p className="m-0" role="status" data-service-not-ready>
          {WORDS.notReady}
        </p>
      )}
      <fieldset
        disabled={!canManage || saving}
        className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0"
      >
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={draft.deposit !== null}
              onChange={(event) =>
                setDraft((was) => ({
                  ...was,
                  deposit: event.target.checked
                    ? String(DEPOSIT_PERCENT.start)
                    : null,
                }))
              }
              data-service-deposit-on
            />
            {WORDS.deposit}
          </label>
          <p className={hint}>{WORDS.depositHint}</p>
          {draft.deposit === null ? null : (
            <div className="flex flex-col gap-1">
              <label htmlFor={`${id}-deposit`}>{WORDS.percent}</label>
              <input
                id={`${id}-deposit`}
                className={control}
                inputMode="numeric"
                value={draft.deposit}
                aria-invalid={problems?.deposit || undefined}
                aria-describedby={`${id}-deposit-hint`}
                onChange={(event) =>
                  setDraft((was) => ({ ...was, deposit: event.target.value }))
                }
                data-service-deposit
              />
              <p id={`${id}-deposit-hint`} className={hint}>
                {WORDS.percentProblem(
                  DEPOSIT_PERCENT.least,
                  DEPOSIT_PERCENT.most
                )}
              </p>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <h4 className="text-app-body m-0 font-semibold">{WORDS.questions}</h4>
          <p className={hint}>{WORDS.dontAsk}</p>
          {draft.questions.length ? null : <p className={hint}>{WORDS.none}</p>}
          {draft.questions.map((question, at) => {
            const field = `${id}-q${at}`;
            const problem = problems?.questions[at] ?? null;
            return (
              <fieldset
                key={question.slug ?? `new-${at}`}
                className="border-lv-line m-0 flex min-w-0 flex-col gap-2 border-0 border-t p-0 pt-3"
                data-service-question
              >
                <legend className="sr-only">{WORDS.question(at + 1)}</legend>
                <label htmlFor={`${field}-label`}>{WORDS.label}</label>
                <input
                  id={`${field}-label`}
                  className={control}
                  value={question.label}
                  maxLength={120}
                  aria-invalid={problem === 'label' || undefined}
                  aria-describedby={
                    problem === 'label' ? `${field}-label-problem` : undefined
                  }
                  onChange={(event) =>
                    change(at, { label: event.target.value })
                  }
                  data-service-question-label
                />
                {problem === 'label' ? (
                  <p id={`${field}-label-problem`} className="m-0" role="alert">
                    {WORDS.problem.label}
                  </p>
                ) : null}
                <label htmlFor={`${field}-help`}>{WORDS.help}</label>
                <input
                  id={`${field}-help`}
                  className={control}
                  value={question.help}
                  maxLength={300}
                  onChange={(event) => change(at, { help: event.target.value })}
                />
                <label htmlFor={`${field}-kind`}>{WORDS.kind}</label>
                <select
                  id={`${field}-kind`}
                  className={control}
                  value={question.kind}
                  onChange={(event) =>
                    change(at, {
                      kind: event.target.value as DraftQuestion['kind'],
                    })
                  }
                  data-service-question-kind
                >
                  {KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {WORDS.kinds[kind]}
                    </option>
                  ))}
                </select>
                {question.kind === 'choice' ? (
                  <>
                    <label htmlFor={`${field}-options`}>{WORDS.options}</label>
                    <textarea
                      id={`${field}-options`}
                      className={control}
                      rows={4}
                      value={question.options}
                      aria-invalid={problem === 'options' || undefined}
                      aria-describedby={
                        problem === 'options'
                          ? `${field}-options-problem`
                          : undefined
                      }
                      onChange={(event) =>
                        change(at, { options: event.target.value })
                      }
                      data-service-question-options
                    />
                    {problem === 'options' ? (
                      <p
                        id={`${field}-options-problem`}
                        className="m-0"
                        role="alert"
                      >
                        {WORDS.problem.options(CHOICES.least, CHOICES.most)}
                      </p>
                    ) : null}
                  </>
                ) : null}
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={question.required}
                    onChange={(event) =>
                      change(at, { required: event.target.checked })
                    }
                  />
                  {WORDS.required}
                </label>
                <button
                  type="button"
                  className={buttonClasses('outline', 'self-start')}
                  aria-label={WORDS.removeOne(
                    question.label.trim() || WORDS.question(at + 1)
                  )}
                  onClick={() =>
                    setDraft((was) => ({
                      ...was,
                      questions: was.questions.filter((_, n) => n !== at),
                    }))
                  }
                >
                  {WORDS.remove}
                </button>
              </fieldset>
            );
          })}
          {draft.questions.length < SERVICE_QUESTIONS_MAX ? (
            <button
              type="button"
              className={buttonClasses('outline', 'self-start')}
              onClick={() =>
                setDraft((was) => ({
                  ...was,
                  questions: [...was.questions, newQuestion()],
                }))
              }
              data-service-question-add
            >
              {WORDS.add}
            </button>
          ) : (
            <p className={hint}>{WORDS.full(SERVICE_QUESTIONS_MAX)}</p>
          )}
        </div>
        {failed ? (
          <p role="alert" className="m-0" data-service-failed>
            {WORDS.failed}
          </p>
        ) : null}
        {canManage ? (
          <>
            <p className={hint}>{WORDS.formFirst}</p>
            <button
              type="submit"
              className={buttonClasses('primary', 'self-start')}
              data-service-save
            >
              {saving ? WORDS.saving : WORDS.save}
            </button>
          </>
        ) : null}
      </fieldset>
    </form>
  );
}
