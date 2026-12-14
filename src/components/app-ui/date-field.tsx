'use client';

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { cn } from '@levuche/kit';
import {
  formatDay,
  isDay,
  monthOf,
  parseDay,
  todayIn,
  whyNot,
  type Day,
} from '@/lib/app-dates';
import { IconButton } from '@/components/icon-button';
import { Calendar, type CalendarMark } from './calendar';
import { box, describedBy, FieldFrame, type Frame } from './field';
import { placeUnder, togglePopover, useHydrated } from './popover';

/*
 * A labelled date field (app#993): type a date ("7 Dec", "25/12/2026",
 * "tomorrow") or pick one from the calendar under it. It posts the day as
 * YYYY-MM-DD under `name`, as <input type="date"> does, so forms and server
 * actions don't change; with no script the browser's own date box is drawn
 * in its place and posts the same. The frame (label, optional, hint, error)
 * is TextField's.
 */

export const CalendarIcon = () => (
  <svg
    aria-hidden
    viewBox="0 0 16 16"
    className="size-4 fill-none stroke-current [stroke-width:1.5] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
    <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
  </svg>
);

/** The box a date or time field's text and its button sit in. */
export const affixedBox = (error: boolean, disabled?: boolean) =>
  cn(
    'bg-lv-surface border-lv-line-strong focus-within:border-lv-focus focus-within:ring-lv-focus rounded-app-md h-app-control-lg pointer-fine:h-app-control font-app flex w-full max-w-app-form items-center overflow-hidden border transition-[border-color,box-shadow] duration-(--lv-duration-fast) focus-within:ring-1 motion-reduce:transition-none',
    !disabled && 'hover:border-lv-text-2',
    error && 'border-lv-danger ring-lv-danger ring-1',
    disabled && 'bg-lv-surface-2 border-lv-line cursor-not-allowed'
  );

/** The text inside an affixed box. */
export const affixedInput =
  'text-lv-text placeholder:text-lv-text-3 disabled:text-lv-text-3 read-only:text-lv-text-2 h-full min-w-0 flex-1 border-0 bg-transparent px-3 text-base outline-none disabled:cursor-not-allowed pointer-fine:text-app-body';

/** The floating box a calendar or a list opens in. */
export const popoverBox =
  'bg-lv-surface border-lv-line rounded-app-lg shadow-app-md text-lv-text ease-app-out fixed inset-auto z-(--lv-z-dropdown) m-0 max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-1rem)] overflow-auto border p-3 transition-[opacity,scale,display,overlay] transition-discrete duration-(--lv-duration-base) motion-reduce:transition-none starting:open:scale-[0.97] starting:open:opacity-0';

export type DateFieldProps = Omit<Frame, 'valid' | 'count'> & {
  id?: string;
  /** What the form posts the day as (YYYY-MM-DD). */
  name?: string;
  value?: Day | '';
  defaultValue?: Day | '';
  onChange?: (day: Day | '') => void;
  min?: Day;
  max?: Day;
  isDisabled?: (day: Day) => boolean | string;
  marks?: Record<Day, CalendarMark>;
  weekStartsOn?: number;
  today?: Day;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  /** Extra words for the calendar button, after "Pick a date". */
  pickLabel?: string;
  children?: ReactNode;
};

export function DateField({
  label,
  optional,
  hint,
  error,
  className,
  id: givenId,
  name,
  value,
  defaultValue = '',
  onChange,
  min,
  max,
  isDisabled,
  marks,
  weekStartsOn,
  today: givenToday,
  required,
  disabled,
  readOnly,
  placeholder = 'e.g. 7 Dec 2026',
  pickLabel,
}: DateFieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const hydrated = useHydrated();
  const [own, setOwn] = useState<Day | ''>(defaultValue);
  const current = value ?? own;
  const [text, setText] = useState(() => formatDay(current));
  const [textFor, setTextFor] = useState(current);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  // A new value from outside writes the box again.
  if (textFor !== current) {
    setTextFor(current);
    setText(formatDay(current));
  }

  const limits = { min, max, isDisabled };
  const shownError = error ?? problem;
  const frame = { label, optional, hint, error: shownError, className };

  const set = (day: Day | '') => {
    if (hidden.current) hidden.current.value = day;
    setProblem(null);
    setTextFor(day);
    setText(formatDay(day));
    if (value === undefined) setOwn(day);
    if (day !== current) onChange?.(day);
  };

  // Reads what was typed when the field is left or Enter is pressed.
  const commit = () => {
    const typed = text.trim();
    if (!typed) return set('');
    const day = parseDay(typed, givenToday ?? todayIn());
    if (!day) return setProblem('Type a date like 7 Dec 2026');
    const why = whyNot(day, limits);
    if (why) {
      setText(formatDay(day));
      return setProblem(why);
    }
    set(day);
  };

  if (!hydrated)
    return (
      <FieldFrame id={id} frame={frame}>
        <input
          id={id}
          type="date"
          name={name}
          defaultValue={current}
          min={min}
          max={max}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          data-date-field="native"
          className={box}
        />
      </FieldFrame>
    );

  const popId = `${id}-calendar`;
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && (event.altKey || !open)) {
      event.preventDefault();
      togglePopover(pop.current, true);
    } else if (event.key === 'Enter') {
      const before = current;
      commit();
      // Enter on a new date sets it; a form sends on the next Enter.
      if (text.trim() !== formatDay(before)) event.preventDefault();
    }
  };

  return (
    <FieldFrame id={id} frame={frame}>
      <div
        ref={field}
        data-date-field
        className={affixedBox(Boolean(shownError), disabled)}
      >
        <input
          ref={input}
          id={id}
          type="text"
          autoComplete="off"
          spellCheck={false}
          value={text}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          onChange={(event) => setText(event.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
          className={affixedInput}
        />
        {readOnly ? null : (
          <IconButton
            label={
              current
                ? `Change the date, ${formatDay(current, 'long')}`
                : `Pick a date${pickLabel ? ` ${pickLabel}` : ''}`
            }
            tip="Pick a date"
            icon={<CalendarIcon />}
            disabled={disabled}
            popoverTarget={popId}
            aria-haspopup="dialog"
            aria-expanded={open}
            data-date-pick
            className="h-full rounded-none"
          />
        )}
      </div>
      {name ? (
        <input ref={hidden} type="hidden" name={name} value={current} />
      ) : null}
      <div
        ref={pop}
        id={popId}
        popover="auto"
        role="dialog"
        aria-label="Pick a date"
        data-date-popover
        onToggle={(event) => {
          const isOpen =
            (event as unknown as { newState: string }).newState === 'open';
          setOpen(isOpen);
          if (isOpen)
            requestAnimationFrame(() => placeUnder(field.current, pop.current));
        }}
        className={popoverBox}
      >
        {open ? (
          <Calendar
            label="Pick a date"
            value={isDay(current) ? current : ''}
            defaultMonth={isDay(current) ? monthOf(current) : undefined}
            min={min}
            max={max}
            isDisabled={isDisabled}
            marks={marks}
            weekStartsOn={weekStartsOn}
            today={givenToday}
            autoFocus
            onSelect={(day) => {
              set(day);
              togglePopover(pop.current, false);
              input.current?.focus();
            }}
          />
        ) : null}
      </div>
    </FieldFrame>
  );
}
