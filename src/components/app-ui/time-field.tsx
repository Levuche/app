'use client';

import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '@levuche/kit';
import {
  formatTime,
  isTime,
  minutesOf,
  nearestTime,
  parseTime,
  timeSteps,
} from '@/lib/app-dates';
import { affixedBox, affixedInput, popoverBox } from './date-field';
import { box, describedBy, FieldFrame, type Frame } from './field';
import { placeUnder, togglePopover, useHydrated } from './popover';

/*
 * A labelled time field (app#993): type a time ("9", "9:30 pm", "21:30")
 * or pick one from the list under it, every `step` minutes. 24 hour as the
 * app writes times, 12 hour with `hour12`. It posts HH:mm under `name`, as
 * <input type="time"> does; with no script that box is drawn instead.
 * The list is a combobox's listbox: arrows move, Enter picks, Escape
 * closes, and focus stays in the field throughout.
 */

const ClockIcon = () => (
  <svg
    aria-hidden
    viewBox="0 0 16 16"
    className="size-4 fill-none stroke-current [stroke-width:1.5] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <circle cx="8" cy="8" r="5.75" />
    <path d="M8 4.75V8l2 1.5" />
  </svg>
);

export type TimeFieldProps = Omit<Frame, 'valid' | 'count'> & {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (time: string) => void;
  /** Minutes between times in the list; 30 by default. */
  step?: number;
  min?: string;
  max?: string;
  hour12?: boolean;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
};

export function TimeField({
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
  step = 30,
  min,
  max,
  hour12 = false,
  required,
  disabled,
  readOnly,
  placeholder,
}: TimeFieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const hydrated = useHydrated();
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const [text, setText] = useState(() => formatTime(current, hour12));
  const [textFor, setTextFor] = useState(current);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const times = timeSteps(step, min, max);

  if (textFor !== current) {
    setTextFor(current);
    setText(formatTime(current, hour12));
  }

  const shownError = error ?? problem;
  const frame = { label, optional, hint, error: shownError, className };
  const example = hour12 ? '9:30 am' : '09:30';

  const set = (time: string) => {
    if (hidden.current) hidden.current.value = time;
    setProblem(null);
    setTextFor(time);
    setText(formatTime(time, hour12));
    if (value === undefined) setOwn(time);
    if (time !== current) onChange?.(time);
  };

  const commit = () => {
    const typed = text.trim();
    if (!typed) return set('');
    const time = parseTime(typed);
    if (!time) return setProblem(`Type a time like ${example}`);
    if (min && minutesOf(time) < minutesOf(min))
      return setProblem(`Pick ${formatTime(min, hour12)} or later`);
    if (max && minutesOf(time) > minutesOf(max))
      return setProblem(`Pick ${formatTime(max, hour12)} or earlier`);
    set(time);
  };

  if (!hydrated)
    return (
      <FieldFrame id={id} frame={frame}>
        <input
          id={id}
          type="time"
          name={name}
          defaultValue={current}
          step={step * 60}
          min={min}
          max={max}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          data-time-field="native"
          className={box}
        />
      </FieldFrame>
    );

  const listId = `${id}-times`;
  const optionId = (time: string) => `${id}-t-${time.replace(':', '')}`;
  const show = (yes: boolean) => {
    if (yes && (disabled || readOnly)) return;
    togglePopover(pop.current, yes);
  };
  const scrollTo = (time: string | null) =>
    requestAnimationFrame(() =>
      time
        ? document
            .getElementById(optionId(time))
            ?.scrollIntoView({ block: 'nearest' })
        : undefined
    );
  const moveActive = (by: number) => {
    const from = active ?? nearestTime(times, current) ?? times[0];
    const at = times.indexOf(from);
    const next =
      times[Math.min(times.length - 1, Math.max(0, at + (active ? by : 0)))];
    setActive(next);
    scrollTo(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show(true);
      moveActive(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      if (open && active) {
        event.preventDefault();
        set(active);
        show(false);
      } else {
        const before = text.trim();
        commit();
        if (before !== formatTime(current, hour12)) event.preventDefault();
      }
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      show(false);
    }
  };

  return (
    <FieldFrame id={id} frame={frame}>
      <div
        ref={field}
        data-time-field
        className={affixedBox(Boolean(shownError), disabled)}
      >
        <input
          id={id}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          inputMode="text"
          value={text}
          placeholder={placeholder ?? `e.g. ${example}`}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-autocomplete="none"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active ? optionId(active) : undefined}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          onChange={(event) => {
            setText(event.target.value);
            const typed = parseTime(event.target.value);
            if (typed && open) {
              const near = nearestTime(times, typed);
              setActive(near);
              scrollTo(near);
            }
          }}
          onClick={() => show(true)}
          onBlur={() => {
            show(false);
            commit();
          }}
          onKeyDown={onKeyDown}
          className={affixedInput}
        />
        <span className="text-lv-text-2 flex pr-3" aria-hidden>
          <ClockIcon />
        </span>
      </div>
      {name ? (
        <input ref={hidden} type="hidden" name={name} value={current} />
      ) : null}
      <div
        ref={pop}
        popover="manual"
        data-time-popover
        onToggle={(event) => {
          const isOpen =
            (event as unknown as { newState: string }).newState === 'open';
          setOpen(isOpen);
          if (isOpen) {
            const near = nearestTime(
              times,
              isTime(current) ? current : '09:00'
            );
            setActive(near);
            requestAnimationFrame(() => {
              placeUnder(field.current, pop.current, 'start', true);
              scrollTo(near);
            });
          } else setActive(null);
        }}
        className={cn(popoverBox, 'max-h-64 p-1')}
      >
        <ul
          id={listId}
          role="listbox"
          aria-label="Times"
          className="m-0 list-none p-0"
        >
          {times.map((time) => (
            <li
              key={time}
              id={optionId(time)}
              role="option"
              aria-selected={time === current}
              data-time={time}
              data-active={time === active || undefined}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                set(time);
                show(false);
              }}
              className={cn(
                'text-app-body rounded-app-sm flex h-8 cursor-pointer items-center px-2 tabular-nums pointer-coarse:h-11',
                'hover:bg-lv-surface-2 data-active:bg-lv-surface-2 data-active:outline-lv-focus data-active:outline-2 data-active:-outline-offset-2',
                time === current && 'bg-lv-brand-soft text-lv-on-brand-soft'
              )}
            >
              {formatTime(time, hour12)}
            </li>
          ))}
        </ul>
      </div>
    </FieldFrame>
  );
}
