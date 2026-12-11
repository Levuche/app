'use client';

import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '@levuche/kit';
import { describedIds } from '@/lib/app-ui';

/*
 * Fields (app#840): a label that's always shown, a 32 px box (44 px and
 * 16 px text on touch, so phones don't zoom), and a hint or error under it.
 * An error starts with an icon and says how to fix it; aria-invalid and
 * aria-describedby point a screen reader at it.
 */
export const fieldBox =
  'font-app bg-lv-surface text-lv-text border-lv-line-strong placeholder:text-lv-text-3 hover:border-lv-text-2 focus:border-lv-focus focus:ring-lv-focus aria-invalid:border-lv-danger aria-invalid:ring-lv-danger read-only:bg-lv-surface-2 read-only:border-lv-line disabled:bg-lv-surface-2 disabled:text-lv-text-3 disabled:border-lv-line w-full rounded-app-md border px-3 text-base transition-[border-color,box-shadow] duration-(--lv-duration-fast) outline-none focus:ring-1 aria-invalid:ring-1 disabled:cursor-not-allowed motion-reduce:transition-none pointer-fine:text-app-body';

const box = cn(fieldBox, 'min-h-app-control-lg pointer-fine:min-h-app-control');

export function ErrorIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="mt-px size-4 shrink-0 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round]"
    >
      <circle cx="8" cy="8" r="6.25" />
      <path d="M8 4.75v3.75M8 11.25h.01" />
    </svg>
  );
}

export function FieldSpinner() {
  return (
    <span
      aria-hidden
      data-field-checking
      className="border-lv-text-3 size-4 animate-spin rounded-full border-2 border-r-transparent"
    />
  );
}

type Frame = {
  label: ReactNode;
  /** Shown as "(optional)": mark optional fields, not required ones. */
  optional?: boolean;
  hint?: ReactNode;
  /** What to do to fix it, as "Use lowercase letters, numbers and single hyphens". */
  error?: ReactNode;
  /** The words of a check that passed, as "That address is free". */
  valid?: ReactNode;
  /** Characters used out of the most allowed. */
  count?: { used: number; max: number };
  className?: string;
};

function FieldFrame({
  id,
  frame,
  children,
}: {
  id: string;
  frame: Frame;
  children: ReactNode;
}) {
  const { label, optional, hint, error, valid, count, className } = frame;
  return (
    <div className={cn('font-app max-w-app-form grid gap-1', className)}>
      <label htmlFor={id} className="text-app-label text-lv-text">
        {label}
        {optional ? (
          <span className="text-lv-text-3 font-normal"> (optional)</span>
        ) : null}
      </label>
      {children}
      {error ? (
        <p
          id={`${id}-error`}
          className="text-app-small text-lv-danger m-0 flex items-start gap-1"
        >
          <ErrorIcon />
          <span>{error}</span>
        </p>
      ) : valid ? (
        <p
          id={`${id}-valid`}
          className="text-app-small text-lv-success m-0"
          role="status"
        >
          {valid}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-app-small text-lv-text-3 m-0">
          {hint}
        </p>
      ) : null}
      {count ? (
        <p
          id={`${id}-count`}
          className={cn(
            'text-app-small m-0 text-right tabular-nums',
            count.used > count.max ? 'text-lv-danger' : 'text-lv-text-3'
          )}
        >
          {count.used} of {count.max}
        </p>
      ) : null}
    </div>
  );
}

const describedBy = (id: string, frame: Frame) =>
  describedIds(
    frame.error
      ? `${id}-error`
      : frame.valid
        ? `${id}-valid`
        : frame.hint
          ? `${id}-hint`
          : false,
    frame.count && `${id}-count`
  );

type TextFieldProps = Frame &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'className' | 'prefix'> & {
    /** Fixed words before the box, as "levuche.com/". */
    prefix?: ReactNode;
    suffix?: ReactNode;
    /** A server check is running (is the address free?). */
    checking?: boolean;
    inputClassName?: string;
  };

/** A labelled one-line field. */
export function TextField({
  label,
  optional,
  hint,
  error,
  valid,
  count,
  className,
  prefix,
  suffix,
  checking,
  inputClassName,
  id: givenId,
  ...input
}: TextFieldProps) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const frame = { label, optional, hint, error, valid, count, className };
  const field = (
    <input
      id={id}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy(id, frame)}
      className={cn(
        box,
        (prefix || suffix || checking || valid) &&
          'h-full rounded-none border-0 ring-0 focus:ring-0',
        inputClassName
      )}
      {...input}
    />
  );
  const affixed = prefix || suffix || checking || valid;
  return (
    <FieldFrame id={id} frame={frame}>
      {affixed ? (
        <div
          className={cn(
            'bg-lv-surface border-lv-line-strong focus-within:border-lv-focus focus-within:ring-lv-focus rounded-app-md h-app-control-lg pointer-fine:h-app-control flex items-center overflow-hidden border focus-within:ring-1',
            error && 'border-lv-danger ring-lv-danger ring-1'
          )}
        >
          {prefix ? (
            <span className="bg-lv-surface-2 text-lv-text-3 text-app-body flex items-center self-stretch px-3 whitespace-nowrap">
              {prefix}
            </span>
          ) : null}
          {field}
          {checking ? (
            <span className="flex pr-3">
              <FieldSpinner />
            </span>
          ) : valid && !error ? (
            <span className="text-lv-success flex pr-3" aria-hidden>
              <svg
                viewBox="0 0 16 16"
                className="size-4 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]"
              >
                <path d="M3.5 8.5l3 3 6-7" />
              </svg>
            </span>
          ) : null}
          {suffix ? (
            <span className="text-lv-text-3 text-app-body flex pr-3 whitespace-nowrap">
              {suffix}
            </span>
          ) : null}
        </div>
      ) : (
        field
      )}
    </FieldFrame>
  );
}

/** A labelled box for several lines; the same frame as a TextField. */
export function TextArea({
  label,
  optional,
  hint,
  error,
  valid,
  count,
  className,
  id: givenId,
  ...input
}: Frame & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'>) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const frame = { label, optional, hint, error, valid, count, className };
  return (
    <FieldFrame id={id} frame={frame}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, frame)}
        className={cn(fieldBox, 'min-h-18 resize-y py-1.5')}
        {...input}
      />
    </FieldFrame>
  );
}

/** A labelled native select, drawn like the other fields. */
export function SelectField({
  label,
  optional,
  hint,
  error,
  className,
  id: givenId,
  children,
  ...select
}: Frame & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'className'>) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const frame = { label, optional, hint, error, className };
  return (
    <FieldFrame id={id} frame={frame}>
      <span className="relative block">
        <select
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(id, frame)}
          className={cn(box, 'cursor-pointer appearance-none pr-8')}
          {...select}
        >
          {children}
        </select>
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          className="text-lv-text-3 pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round]"
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </span>
    </FieldFrame>
  );
}
