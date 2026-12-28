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
  codeDates,
  type CodeDraft,
  type CodeProblem,
  codeProblems,
  cleanCode,
  draftOfCode,
  ITEMS_MOST,
  leastCharge,
  newCodeDraft,
  PERCENT_MOST,
  shownCode,
} from '@/lib/selling/codes';
import { formatPrice } from '@/lib/billing';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { CodeChange } from './use-codes';

const WORDS = CREATOR_SELLING_WORDS.area.codes.form;
const LEAST = '1%';
const MOST = `${PERCENT_MOST}%`;

/** A product a code can work on. */
export interface CodeProduct {
  id: string;
  title: string;
  price: string;
  currency: string;
}

/**
 * A day or time typed that its field couldn't take, or a time with no day:
 * the draft doesn't have it, so saving would leave it out unsaid.
 */
function unreadMoment(form: HTMLFormElement) {
  for (const field of form.querySelectorAll('[data-date-time-field]')) {
    const refused = field.querySelector<HTMLElement>(
      'input[aria-invalid="true"]'
    );
    if (refused) return { at: refused, field: field.id, noDay: false };
    const day = field.querySelector<HTMLInputElement>(
      '[data-date-field] input'
    );
    const time = field.querySelector<HTMLInputElement>(
      '[data-time-field] input'
    );
    if (day && !day.value.trim() && time?.value.trim())
      return { at: day, field: field.id, noDay: true };
  }
  return null;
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
  titles,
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
  /** The names of all the page's products, by id. */
  titles: ReadonlyMap<string, string>;
  /** The currencies the page's prices are in, the usual one first. */
  currencies: readonly string[];
  saving: boolean;
  /** Whether the last save failed for no reason we can name. */
  refused: boolean;
  onSave: (draft: CodeDraft) => Promise<CodeChange>;
}) {
  const field = useId();
  const [typed, setDraft] = useState<CodeDraft>(() =>
    coupon ? draftOfCode(coupon, currencies[0]!) : newCodeDraft(currencies[0]!)
  );
  const [tried, setTried] = useState(false);
  const set = <K extends keyof CodeDraft>(key: K, value: CodeDraft[K]) =>
    setDraft((now) => ({ ...now, [key]: value }));
  // The products may come after the form opened, and their currency with them.
  const draft: CodeDraft =
    coupon || currencies.includes(typed.currency)
      ? typed
      : { ...typed, currency: currencies[0]! };
  // A currency nobody has read yet can't be guessed for an amount.
  const amountWaits = !coupon && !Array.isArray(products);
  const wrong = () => codeProblems(draft, { taken: others });
  // A code Buildbase has already, for as long as it's the one typed.
  const [has, setHas] = useState<string | null>(null);
  const [noDay, setNoDay] = useState<string | null>(null);
  const problems = new Set<CodeProblem>(tried ? wrong() : []);
  const currency = draft.currency.toUpperCase();
  const left = formatPrice({
    amount: leastCharge(draft.currency),
    currency: draft.currency,
  });
  const offered = Array.isArray(products)
    ? products.filter(
        (one) => draft.kind === 'percent' || one.currency === draft.currency
      )
    : [];
  // Picked before, and no code works on it now: shown, to be unticked.
  const gone = draft.itemIds.filter(
    (one) => !offered.some(({ id }) => id === one)
  );

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const unread = unreadMoment(event.currentTarget);
    setNoDay(unread?.noDay ? unread.field : null);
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
    if (unread) {
      unread.at.focus();
      return;
    }
    if (saving || (amountWaits && draft.kind === 'amount')) return;
    // Nothing is wrong now. Once it's saved the code is in the list, and
    // the closing form would say that it's taken.
    setTried(false);
    if ((await onSave(draft)) !== 'taken') return;
    setHas(cleanCode(draft.code));
    document.getElementById(`${field}-code`)?.focus();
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
                    : has && has === cleanCode(draft.code)
                      ? WORDS.refusedCode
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
                  disabled={kind === 'amount' && amountWaits}
                  hint={
                    kind !== 'amount' || !amountWaits
                      ? undefined
                      : products === null
                        ? WORDS.itemsLoading
                        : WORDS.itemsCantLoad
                  }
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
            hint={WORDS.percentHint(LEAST, MOST, left)}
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
              hint={WORDS.amountHint(left)}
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
            ) : offered.length || gone.length ? (
              <div className="border-lv-line rounded-app-md flex max-h-56 flex-col gap-2 overflow-y-auto border p-3">
                {offered.map((one) => (
                  <Checkbox
                    key={one.id}
                    label={one.title || WORDS.untitled}
                    hint={one.price || undefined}
                    checked={draft.itemIds.includes(one.id)}
                    onChange={(event) => pick(one.id, event.target.checked)}
                  />
                ))}
                {gone.map((one) => (
                  <Checkbox
                    key={one}
                    label={titles.get(one) || WORDS.untitled}
                    hint={WORDS.itemGone}
                    checked
                    onChange={() => pick(one, false)}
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
          hint={
            coupon && !coupon.perBuyerOnce && coupon.redeemed > 0
              ? WORDS.onceLaterHint
              : WORDS.onceHint
          }
          checked={draft.once}
          onChange={(event) => set('once', event.target.checked)}
        />
        <DateTimeField
          id={`${field}-starts`}
          label={WORDS.starts}
          optional
          hint={WORDS.startsHint}
          error={noDay === `${field}-starts` ? WORDS.dayProblem : undefined}
          value={draft.startsAt}
          // Not one that started already, which stays as it is.
          min={
            coupon &&
            codeDates(coupon).some((one) => one.edge === 'startsAt' && one.past)
              ? undefined
              : todayIn()
          }
          onChange={(value) => set('startsAt', value)}
        />
        <DateTimeField
          id={`${field}-ends`}
          label={WORDS.ends}
          optional
          hint={WORDS.endsHint}
          error={
            noDay === `${field}-ends`
              ? WORDS.dayProblem
              : problems.has('ends')
                ? WORDS.endsProblem
                : undefined
          }
          value={draft.endsAt}
          min={todayIn()}
          defaultTime="23:59"
          onChange={(value) => set('endsAt', value)}
        />
        {refused ? (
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
