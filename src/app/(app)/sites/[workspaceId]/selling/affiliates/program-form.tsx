'use client';

import type { AffiliateProgramView } from '@buildbase/sdk/react';
import { type FormEvent, type Ref, useId, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import { DialogActions } from '@/components/app-ui/dialog';
import { SelectField, TextArea, TextField } from '@/components/app-ui/field';
import { Sheet } from '@/components/sheet';
import { formatPrice } from '@/lib/billing';
import {
  draftOfProgram,
  draftProblems,
  holdChoices,
  type JoinMode,
  LIMITS,
  NEW_PROGRAM,
  type ProgramDraft,
  type ProgramField,
  percentBpsOf,
  programInput,
  refusedFields,
  shareOf,
} from '@/lib/selling/owner-program-form';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.area.affiliates.form;
/** The sale the example under the share is worked out on: $20. */
const SALE = { amount: 2000, currency: 'usd' };
const LEAST = `${LIMITS.minPercentBps / 100}%`;
const MOST = `${LIMITS.maxPercentBps / 100}%`;
const RANGE_HINT = WORDS.percentHint(LEAST, MOST);

/**
 * Start or change a program (app#1022): only what Levuche's limits allow,
 * so nothing here is offered and then refused. A refusal Buildbase still
 * gives is said at its field, or over the buttons when it has none.
 */
export function ProgramForm({
  ref,
  id,
  program,
  saving,
  refused,
  onSave,
}: {
  ref: Ref<HTMLDialogElement>;
  id: string;
  /** The one to change; null for a new one. */
  program: AffiliateProgramView | null;
  saving: boolean;
  /** What Buildbase turned down in the last save; null when nothing. */
  refused: readonly { path: string }[] | null;
  onSave: (input: ReturnType<typeof programInput>) => Promise<void>;
}) {
  const field = useId();
  const [draft, setDraft] = useState<ProgramDraft>(
    program ? draftOfProgram(program) : NEW_PROGRAM
  );
  const [tried, setTried] = useState(false);
  const set = <K extends keyof ProgramDraft>(key: K, value: ProgramDraft[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));

  const theirs = refused ? refusedFields(refused) : [];
  const problems = new Set<ProgramField>([
    ...(tried ? draftProblems(draft) : []),
    ...theirs,
  ]);
  const share = percentBpsOf(draft.percent);
  const joins: JoinMode[] =
    // Only a program that already asks for an invitation keeps offering it:
    // the owner has no way to invite someone here.
    program?.join === 'invite'
      ? ['open', 'approval', 'invite']
      : ['open', 'approval'];

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const [first] = draftProblems(draft);
    if (first) {
      document.getElementById(`${field}-${first}`)?.focus();
      return;
    }
    if (saving) return;
    await onSave(programInput(draft, program ?? undefined));
  };

  return (
    <Sheet
      ref={ref}
      id={id}
      title={program ? WORDS.editTitle : WORDS.newTitle}
      wide
    >
      <form
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-5"
        data-owner-program-form
      >
        <TextField
          id={`${field}-name`}
          label={WORDS.name}
          hint={WORDS.nameHint}
          error={problems.has('name') ? WORDS.nameProblem : undefined}
          value={draft.name}
          maxLength={LIMITS.name}
          autoComplete="off"
          onChange={(event) => set('name', event.target.value)}
        />
        <TextField
          id={`${field}-percent`}
          label={WORDS.percent}
          suffix="%"
          inputMode="decimal"
          autoComplete="off"
          hint={
            share !== null &&
            share >= LIMITS.minPercentBps &&
            share <= LIMITS.maxPercentBps
              ? `${RANGE_HINT} ${WORDS.example(
                  formatPrice(SALE),
                  formatPrice({
                    amount: shareOf(SALE.amount, share),
                    currency: SALE.currency,
                  })
                )}`
              : RANGE_HINT
          }
          error={
            problems.has('percent')
              ? WORDS.percentProblem(LEAST, MOST)
              : undefined
          }
          value={draft.percent}
          onChange={(event) => set('percent', event.target.value)}
        />
        <SelectField
          id={`${field}-holdDays`}
          label={WORDS.hold}
          hint={WORDS.holdHint}
          error={problems.has('holdDays') ? WORDS.holdProblem : undefined}
          value={String(draft.holdDays)}
          onChange={(event) => set('holdDays', Number(event.target.value))}
        >
          {holdChoices(draft.holdDays).map((days) => (
            <option key={days} value={days}>
              {WORDS.days(days)}
            </option>
          ))}
        </SelectField>
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="text-app-label text-lv-text mb-1 p-0">
            {WORDS.join}
          </legend>
          {joins.map((mode) => (
            <Radio
              key={mode}
              name={`${field}-join`}
              value={mode}
              label={WORDS.joins[mode]}
              hint={WORDS.joinHints[mode]}
              checked={draft.join === mode}
              onChange={() => set('join', mode)}
            />
          ))}
        </fieldset>
        <TextArea
          label={WORDS.description}
          optional
          hint={WORDS.descriptionHint}
          value={draft.description}
          maxLength={LIMITS.description}
          rows={2}
          onChange={(event) => set('description', event.target.value)}
        />
        <p className="text-app-small text-lv-text-3 m-0">
          {WORDS.paid}
          {program ? ` ${WORDS.newSales}` : ''}
        </p>
        {refused && !theirs.length ? (
          <p role="alert" className="text-lv-danger m-0">
            {WORDS.failed}{' '}
            {CREATOR_SELLING_WORDS.area.affiliates.program.failed}
          </p>
        ) : null}
        <DialogActions>
          <Button
            onClick={(event) => event.currentTarget.closest('dialog')?.close()}
          >
            {WORDS.cancel}
          </Button>
          <Button
            type="submit"
            look="primary"
            loading={saving}
            data-owner-program-save
          >
            {program ? WORDS.save : WORDS.make}
          </Button>
        </DialogActions>
      </form>
    </Sheet>
  );
}
