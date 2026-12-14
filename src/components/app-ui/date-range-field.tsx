'use client';

import { useId, useRef, useState } from 'react';
import { cn } from '@levuche/kit';
import {
  addMonthsTo,
  formatRange,
  monthOf,
  presetOf,
  rangePresets,
  todayIn,
  type Day,
  type DayRange,
  type RangePreset,
} from '@/lib/app-dates';
import { Button } from './button';
import { Calendar } from './calendar';
import { CalendarIcon, affixedBox, popoverBox } from './date-field';
import { box, describedBy, ErrorIcon, type Frame } from './field';
import { placeUnder, togglePopover, useHydrated, useMedia } from './popover';

/*
 * From and to in one field (app#993), for filters such as Answers and
 * Stats. It opens presets (Last 7 days, This month…) beside a calendar: two
 * months on a computer, one on a phone. A preset applies at once; days
 * picked on the calendar apply with Apply, and Cancel or Escape leaves the
 * range as it was. It posts each end as YYYY-MM-DD under `fromName` and
 * `toName`; with no script it draws two of the browser's date boxes,
 * From and To, which post the same.
 */

export type DateRangeFieldProps = Omit<Frame, 'valid' | 'count'> & {
  id?: string;
  fromName?: string;
  toName?: string;
  value?: DayRange;
  defaultValue?: DayRange;
  onChange?: (range: DayRange) => void;
  min?: Day;
  max?: Day;
  isDisabled?: (day: Day) => boolean | string;
  /** The ready-made ranges; leave out for the usual five, [] for none. */
  presets?: RangePreset[];
  weekStartsOn?: number;
  today?: Day;
  disabled?: boolean;
  /** What the field says with no range picked. */
  placeholder?: string;
};

export function DateRangeField({
  label,
  optional,
  hint,
  error,
  className,
  id: givenId,
  fromName = 'from',
  toName = 'to',
  value,
  defaultValue = {},
  onChange,
  min,
  max,
  isDisabled,
  presets: givenPresets,
  weekStartsOn,
  today: givenToday,
  disabled,
  placeholder = 'Any day',
}: DateRangeFieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const hydrated = useHydrated();
  const wide = useMedia('(min-width: 800px)');
  const [own, setOwn] = useState<DayRange>(defaultValue);
  const current = value ?? own;
  const [draft, setDraft] = useState<DayRange>(current);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const fromInput = useRef<HTMLInputElement>(null);
  const toInput = useRef<HTMLInputElement>(null);
  const today = givenToday ?? todayIn();
  const presets = givenPresets ?? rangePresets(today);
  const frame = { label, optional, hint, error, className };
  const words = formatRange(current);

  const apply = (range: DayRange) => {
    if (fromInput.current) fromInput.current.value = range.from ?? '';
    if (toInput.current) toInput.current.value = range.to ?? '';
    if (value === undefined) setOwn(range);
    onChange?.(range);
    togglePopover(pop.current, false);
    field.current?.focus();
  };

  const notes = (
    <>
      {error ? (
        <p
          id={`${id}-error`}
          className="text-app-small text-lv-danger m-0 flex items-start gap-1"
        >
          <ErrorIcon />
          <span>{error}</span>
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-app-small text-lv-text-3 m-0">
          {hint}
        </p>
      ) : null}
    </>
  );

  if (!hydrated)
    return (
      <fieldset
        className={cn(
          'font-app max-w-app-form m-0 grid min-w-0 gap-1 border-0 p-0',
          className
        )}
        data-date-range="native"
        aria-describedby={describedBy(id, frame)}
      >
        <legend className="text-app-label text-lv-text mb-1 p-0">
          {label}
          {optional ? (
            <span className="text-lv-text-3 font-normal"> (optional)</span>
          ) : null}
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['From', fromName, current.from],
              ['To', toName, current.to],
            ] as const
          ).map(([end, name, day]) => (
            <label key={end} className="grid min-w-0 gap-1">
              <span className="text-app-small text-lv-text-2">{end}</span>
              <input
                type="date"
                name={name}
                defaultValue={day ?? ''}
                min={min}
                max={max}
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                className={box}
              />
            </label>
          ))}
        </div>
        {notes}
      </fieldset>
    );

  const popId = `${id}-range`;
  const picked = presetOf(presets, draft);
  const firstMonth = () => {
    const end = draft.to ?? draft.from ?? today;
    if (!wide) return monthOf(draft.from ?? end);
    const before = addMonthsTo(monthOf(end), -1);
    return draft.from && monthOf(draft.from) < before
      ? monthOf(draft.from)
      : before;
  };

  return (
    <div className={cn('font-app max-w-app-form grid gap-1', className)}>
      <label
        id={`${id}-label`}
        htmlFor={id}
        className="text-app-label text-lv-text"
      >
        {label}
        {optional ? (
          <span className="text-lv-text-3 font-normal"> (optional)</span>
        ) : null}
      </label>
      <button
        ref={field}
        id={id}
        type="button"
        disabled={disabled}
        popoverTarget={popId}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={describedBy(id, frame)}
        data-date-range
        data-invalid={error ? true : undefined}
        className={cn(
          affixedBox(Boolean(error), disabled),
          'focus-visible:border-lv-focus focus-visible:ring-lv-focus cursor-pointer gap-2 px-3 text-left focus-visible:ring-1 focus-visible:outline-none'
        )}
      >
        <span
          id={`${id}-value`}
          className={cn(
            'pointer-fine:text-app-body min-w-0 flex-1 truncate text-base',
            words ? 'text-lv-text' : 'text-lv-text-3'
          )}
        >
          {words || placeholder}
        </span>
        <span className="text-lv-text-2 flex">
          <CalendarIcon />
        </span>
      </button>
      <input
        ref={fromInput}
        type="hidden"
        name={fromName}
        value={current.from ?? ''}
      />
      <input
        ref={toInput}
        type="hidden"
        name={toName}
        value={current.to ?? ''}
      />
      {notes}
      <div
        ref={pop}
        id={popId}
        popover="auto"
        role="dialog"
        aria-label="Pick days"
        data-date-range-popover
        onToggle={(event) => {
          const isOpen =
            (event as unknown as { newState: string }).newState === 'open';
          setOpen(isOpen);
          if (isOpen) {
            setDraft(current);
            requestAnimationFrame(() => placeUnder(field.current, pop.current));
          }
        }}
        className={popoverBox}
      >
        {open ? (
          <div className="flex flex-col gap-3 sm:flex-row">
            {presets.length ? (
              <div
                role="group"
                aria-label="Ready-made ranges"
                className="flex flex-wrap gap-1 sm:w-36 sm:flex-col sm:flex-nowrap"
              >
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={picked?.id === preset.id}
                    data-preset={preset.id}
                    onClick={() => apply(preset.range)}
                    className={cn(
                      'text-app-body rounded-app-sm h-app-control-sm focus-visible:outline-lv-focus cursor-pointer border px-2 text-left whitespace-nowrap transition-colors duration-(--lv-duration-fast) focus-visible:outline-2 focus-visible:outline-offset-1 motion-reduce:transition-none max-sm:rounded-full max-sm:px-3 pointer-coarse:h-11',
                      picked?.id === preset.id
                        ? 'bg-lv-brand-soft text-lv-on-brand-soft border-transparent'
                        : 'text-lv-text hover:bg-lv-surface-2 border-lv-line sm:border-transparent'
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            ) : null}
            <Calendar
              mode="range"
              label="Pick days"
              range={draft}
              onRangeChange={setDraft}
              months={wide ? 2 : 1}
              defaultMonth={firstMonth()}
              min={min}
              max={max}
              isDisabled={isDisabled}
              weekStartsOn={weekStartsOn}
              today={today}
              autoFocus
              footer={
                <div className="border-lv-line flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                  <p
                    className="text-app-small text-lv-text-2 m-0 min-w-0"
                    role="status"
                    data-range-words
                  >
                    {draft.from && !draft.to
                      ? 'Now pick the last day'
                      : formatRange(draft) || 'Pick the first day'}
                  </p>
                  <div className="flex gap-2">
                    {current.from || current.to ? (
                      <Button look="ghost" onClick={() => apply({})}>
                        Clear
                      </Button>
                    ) : null}
                    <Button
                      look="ghost"
                      onClick={() => {
                        togglePopover(pop.current, false);
                        field.current?.focus();
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      look="primary"
                      disabled={!draft.from || !draft.to}
                      onClick={() => apply(draft)}
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
