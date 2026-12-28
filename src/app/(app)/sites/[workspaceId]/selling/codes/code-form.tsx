'use client';

import { type FormEvent, type Ref, useId, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Checkbox, Radio } from '@/components/app-ui/choice';
import { DateTimeField } from '@/components/app-ui/date-time-field';
import { DialogActions } from '@/components/app-ui/dialog';
import { SelectField, TextField } from '@/components/app-ui/field';
import { Sheet } from '@/components/sheet';
import { todayIn } from '@/lib/app-dates';
import {
  CODE_LEAST,
  CODE_MOST,
  type CodeCoupon,
  type CodeDraft,
  type CodeProblem,
  codeProblems,
  draftOfCode,
  ITEMS_MOST,
  newCodeDraft,
  PERCENT_MOST,
  shownCode,
} from '@/lib/selling/codes';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.area.codes.form;
const LEAST = '1%';
const MOST = `${PERCENT_MOST}%`;

/** A product a code can work on. */
export interface CodeProduct {
  id: string;
  title: string;
  price: string;
}

/**
 * Make or change a discount code (#263). A code's own name and whether it
 * takes off a percentage or an amount stay as they were made, as Buildbase
 * has it, so changing one shows neither as a choice.
 */
export function CodeForm({
  ref,
  id,
  coupon,
  others,
  products,
  currencies,
  saving,
  refused,
  onSave,
}: {
  ref: Ref<HTMLDialogElement>;
  id: string;
  /** The one to change; null for a new one. */
  coupon: CodeCoupon | null;
  /** The page's other codes, as people know them. */
  others: readonly string[];
  /** What a code can work on; null while loading, and 'failed'. */
  products: readonly CodeProduct[] | 'failed' | null;
  /** The currencies the page's prices are in, the usual one first. */
  currencies: readonly string[];
  saving: boolean;
  /** Why Buildbase turned the last save down; null when it didn't. */
  refused: 'taken' | 'failed' | null;
  onSave: (draft: CodeDraft) => Promise<void>;
}) {
  const field = useId();
  const [draft, setDraft] = useState<CodeDraft>(() =>
    coupon ? draftOfCode(coupon, currencies[0]!) : newCodeDraft(currencies[0]!)
  );
  const [tried, setTried] = useState(false);
  const set = <K extends keyof CodeDraft>(key: K, value: CodeDraft[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));
  const wrong = () => codeProblems(draft, { taken: others });
  const problems = new Set<CodeProblem>([
    ...(tried ? wrong() : []),
    ...(refused === 'taken' ? (['taken'] as const) : []),
  ]);
  const currency = draft.currency.toUpperCase();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    const [first] = wrong();
    if (first) {
      const at = document.getElementById(
        `${field}-${first === 'taken' ? 'code' : first}`
      );
      // A group of boxes takes the focus at its first one.
      (at?.matches('input')
        ? at
        : at?.querySelector<HTMLElement>('input, button')
      )?.focus();
      return;
    }
    if (saving) return;
    await onSave(draft);
  };

  const pick = (item: string, on: boolean) =>
    setDraft((now) => ({
      ...now,
      itemIds: on
        ? [...new Set([...now.itemIds, item])]
        : now.itemIds.filter((one) => one !== item),
    }));
  const legend = 'text-app-label text-lv-text mb-1 p-0';
  const group = 'm-0 flex min-w-0 flex-col gap-2 border-0 p-0';
  const quiet = 'text-app-small text-lv-text-3 m-0';

  return (
    <Sheet
      ref={ref}
      id={id}
      title={coupon ? WORDS.editTitle(shownCode(coupon.code)) : WORDS.newTitle}
      wide
    >
      <form
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-5"
        data-discount-code-form
      >
        {coupon ? null : (
          <>
            <TextField
              id={`${field}-code`}
              label={WORDS.code}
              hint={WORDS.codeHint(CODE_LEAST, CODE_MOST)}
              error={
                problems.has('code')
                  ? WORDS.codeProblem(CODE_LEAST, CODE_MOST)
                  : problems.has('taken')
                    ? WORDS.takenProblem
                    : undefined
              }
              value={draft.code}
              maxLength={CODE_MOST}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) =>
                set('code', event.target.value.toUpperCase())
              }
            />
            <fieldset className={group}>
              <legend className={legend}>{WORDS.kind}</legend>
              {(['percent', 'amount'] as const).map((kind) => (
                <Radio
                  key={kind}
                  name={`${field}-kind`}
                  value={kind}
                  label={WORDS.kinds[kind]}
                  checked={draft.kind === kind}
                  onChange={() => set('kind', kind)}
                />
              ))}
            </fieldset>
          </>
        )}
        {draft.kind === 'percent' ? (
          <TextField
            id={`${field}-percent`}
            label={WORDS.percent}
            suffix="%"
            inputMode="numeric"
            autoComplete="off"
            hint={WORDS.percentHint(LEAST, MOST)}
            error={
              problems.has('percent')
                ? WORDS.percentProblem(LEAST, MOST)
                : undefined
            }
            value={draft.percent}
            onChange={(event) => set('percent', event.target.value)}
          />
        ) : (
          <>
            {!coupon && currencies.length > 1 ? (
              <SelectField
                label={WORDS.currency}
                value={draft.currency}
                onChange={(event) => set('currency', event.target.value)}
              >
                {currencies.map((one) => (
                  <option key={one} value={one}>
                    {one.toUpperCase()}
                  </option>
                ))}
              </SelectField>
            ) : null}
            <TextField
              id={`${field}-amount`}
              label={WORDS.amount(currency)}
              inputMode="decimal"
              autoComplete="off"
              hint={WORDS.amountHint}
              error={problems.has('amount') ? WORDS.amountProblem : undefined}
              value={draft.amount}
              onChange={(event) => set('amount', event.target.value)}
            />
          </>
        )}
        <fieldset className={group}>
          <legend className={legend}>{WORDS.items}</legend>
          {(['all', 'some'] as const).map((items) => (
            <Radio
              key={items}
              name={`${field}-items`}
              value={items}
              label={WORDS.itemChoices[items]}
              checked={draft.items === items}
              onChange={() => set('items', items)}
            />
          ))}
        </fieldset>
        {draft.items === 'some' ? (
          <fieldset
            id={`${field}-items`}
            className={group}
            aria-describedby={
              problems.has('items') ? `${field}-items-error` : undefined
            }
            data-discount-code-products
          >
            <legend className={legend}>{WORDS.itemsPick}</legend>
            {products === null ? (
              <p className={quiet}>{WORDS.itemsLoading}</p>
            ) : products === 'failed' ? (
              <p className={quiet}>{WORDS.itemsCantLoad}</p>
            ) : products.length ? (
              <div className="border-lv-line rounded-app-md flex max-h-56 flex-col gap-2 overflow-y-auto border p-3">
                {products.map((one) => (
                  <Checkbox
                    key={one.id}
                    label={one.title || WORDS.untitled}
                    hint={one.price || undefined}
                    checked={draft.itemIds.includes(one.id)}
                    onChange={(event) => pick(one.id, event.target.checked)}
                  />
                ))}
              </div>
            ) : (
              <p className={quiet}>{WORDS.itemsNone}</p>
            )}
            {problems.has('items') ? (
              <p
                id={`${field}-items-error`}
                role="alert"
                className="text-app-small text-lv-danger m-0"
              >
                {WORDS.itemsProblem(ITEMS_MOST)}
              </p>
            ) : null}
          </fieldset>
        ) : null}
        <TextField
          id={`${field}-uses`}
          label={WORDS.uses}
          optional
          inputMode="numeric"
          autoComplete="off"
          hint={WORDS.usesHint}
          error={problems.has('uses') ? WORDS.usesProblem : undefined}
          value={draft.uses}
          onChange={(event) => set('uses', event.target.value)}
        />
        <Checkbox
          label={WORDS.once}
          hint={WORDS.onceHint}
          checked={draft.once}
          onChange={(event) => set('once', event.target.checked)}
        />
        <DateTimeField
          label={WORDS.starts}
          optional
          hint={WORDS.startsHint}
          value={draft.startsAt}
          onChange={(value) => set('startsAt', value)}
        />
        <DateTimeField
          id={`${field}-ends`}
          label={WORDS.ends}
          optional
          hint={WORDS.endsHint}
          error={problems.has('ends') ? WORDS.endsProblem : undefined}
          value={draft.endsAt}
          min={todayIn()}
          defaultTime="23:59"
          onChange={(value) => set('endsAt', value)}
        />
        {refused === 'failed' ? (
          <p role="alert" className="text-lv-danger m-0">
            {WORDS.failed}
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
            data-discount-code-save
          >
            {coupon ? WORDS.save : WORDS.make}
          </Button>
        </DialogActions>
      </form>
    </Sheet>
  );
}
