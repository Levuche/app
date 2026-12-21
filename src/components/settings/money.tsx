'use client';

import { createContext, useId, useState } from 'react';
import { presetFromTyped, presetTyped } from '@/lib/selling/tips';
import { control } from './parts';

/**
 * Settings that are amounts of money, saved in the currency's smallest
 * unit but typed as people read them (#1280): a Tip jar's Amounts. The
 * editor gives the paths and the picked product's currency; with none
 * picked yet, amounts read in two decimals, as most currencies have.
 */
export type MoneySettings = {
  paths: readonly string[];
  /** The product's currency ("usd"), or null before one is picked. */
  currency: string | null;
  help: string;
  problem: string;
};

export const MoneyFields = createContext<MoneySettings | null>(null);

/** The currency amounts are typed in when no product is picked yet. */
const UNPICKED = 'usd';

/**
 * One amount box: shows the saved minor units as people read them ("3",
 * "2.50") and saves what's typed back in minor units. Something that
 * isn't an amount stays in the box, marked, and isn't saved.
 */
export function MoneyControl({
  label,
  value,
  currency,
  problem,
  disabled,
  onChange,
}: {
  label: string;
  value: unknown;
  currency: string | null;
  problem: string;
  disabled?: boolean;
  onChange: (value: unknown) => void;
}) {
  const id = useId();
  const unit = currency ?? UNPICKED;
  // What was typed, for the value it was typed against: a value changed
  // from outside (an item moved or removed) shows as that value.
  const [kept, setKept] = useState(() => ({
    typed: presetTyped(value, unit),
    value,
  }));
  const typed = Object.is(kept.value, value)
    ? kept.typed
    : presetTyped(value, unit);
  const amount = typed.trim() === '' ? null : presetFromTyped(typed, unit);
  const wrong = typed.trim() !== '' && amount === null;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          className={`${control} max-w-32`}
          value={typed}
          disabled={disabled}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? `${id}-problem` : undefined}
          data-money-amount
          onChange={(e) => {
            const text = e.target.value;
            const next = text.trim() === '' ? '' : presetFromTyped(text, unit);
            setKept({ typed: text, value: next ?? value });
            if (next !== null) onChange(next);
          }}
        />
        {currency ? (
          <span className="text-lv-text-2">{currency.toUpperCase()}</span>
        ) : null}
      </div>
      {wrong ? (
        <p id={`${id}-problem`} className="text-app-small m-0" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
