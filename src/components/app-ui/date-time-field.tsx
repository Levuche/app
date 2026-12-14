'use client';

import { useId, useRef, useState } from 'react';
import { cn } from '@levuche/kit';
import {
  joinDateTime,
  splitDateTime,
  zoneWords,
  type Day,
} from '@/lib/app-dates';
import { DateField } from './date-field';
import { box, describedBy, ErrorIcon, FieldFrame, type Frame } from './field';
import { TimeField } from './time-field';
import { useHydrated } from './popover';

/*
 * A day and a time together (app#993), for scheduling a publish (#34),
 * showing a section between two dates (#274) or ending a discount (#263).
 * A DateField and a TimeField side by side under one label, with the time
 * zone named under them, so nobody has to guess whose 9 am it is. It posts
 * one value, YYYY-MM-DDTHH:mm, under `name`, as
 * <input type="datetime-local"> does; with no script that box is drawn.
 * A day with no time posts 00:00, or `defaultTime`.
 */

export type DateTimeFieldProps = Omit<Frame, 'valid' | 'count'> & {
  id?: string;
  name?: string;
  /** YYYY-MM-DDTHH:mm, or empty. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  min?: Day;
  max?: Day;
  isDisabled?: (day: Day) => boolean | string;
  /** The time a day gets when no time is typed. */
  defaultTime?: string;
  step?: number;
  hour12?: boolean;
  /** Name the time zone under the field; on by default. */
  zone?: boolean | string;
  weekStartsOn?: number;
  today?: Day;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
};

export function DateTimeField({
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
  defaultTime = '00:00',
  step,
  hour12,
  zone = true,
  weekStartsOn,
  today,
  required,
  disabled,
  readOnly,
}: DateTimeFieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const hydrated = useHydrated();
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  const hidden = useRef<HTMLInputElement>(null);
  const { day, time } = splitDateTime(current);
  // A time typed before a day is kept until the day comes.
  const [loneTime, setLoneTime] = useState('');
  const frame = { label, optional, hint, error, className };

  const set = (nextDay: Day | '', nextTime: string) => {
    if (!nextDay) setLoneTime(nextTime);
    const next = joinDateTime(nextDay, nextTime, defaultTime);
    if (hidden.current) hidden.current.value = next;
    if (value === undefined) setOwn(next);
    if (next !== current) onChange?.(next);
  };

  if (!hydrated)
    return (
      <FieldFrame id={id} frame={frame}>
        <input
          id={id}
          type="datetime-local"
          name={name}
          defaultValue={current.slice(0, 16)}
          min={min ? `${min}T00:00` : undefined}
          max={max ? `${max}T23:59` : undefined}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          data-date-time-field="native"
          className={box}
        />
      </FieldFrame>
    );

  const zoneLine =
    zone === false ? null : typeof zone === 'string' ? zone : zoneWords();

  return (
    <fieldset
      id={id}
      data-date-time-field
      aria-describedby={describedBy(id, frame)}
      className={cn(
        'font-app max-w-app-form m-0 grid min-w-0 gap-1 border-0 p-0',
        className
      )}
    >
      <legend className="text-app-label text-lv-text mb-1 p-0">
        {label}
        {optional ? (
          <span className="text-lv-text-3 font-normal"> (optional)</span>
        ) : null}
      </legend>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8.5rem)] items-start gap-2">
        <DateField
          label="Day"
          value={day}
          onChange={(next) => set(next, time || loneTime)}
          min={min}
          max={max}
          isDisabled={isDisabled}
          weekStartsOn={weekStartsOn}
          today={today}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
        />
        <TimeField
          label="Time"
          value={time || loneTime}
          onChange={(next) => set(day, next)}
          step={step}
          hour12={hour12}
          disabled={disabled}
          readOnly={readOnly}
        />
      </div>
      {name ? (
        <input ref={hidden} type="hidden" name={name} value={current} />
      ) : null}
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
      {zoneLine ? (
        <p className="text-app-small text-lv-text-3 m-0" data-time-zone>
          Times are in {zoneLine}
        </p>
      ) : null}
    </fieldset>
  );
}
