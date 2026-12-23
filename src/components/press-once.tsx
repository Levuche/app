'use client';

import type { ComponentProps } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * A form's submit button that can't be pressed again while its form is
 * being sent, and says `busy` meanwhile, so a double press does the action
 * once. On Publish, a second press would publish a copy of the version the
 * first one just made. `disabled` holds it for reasons of the caller's own.
 * A form with several buttons gives each its `formAction`: all of them hold
 * while the form is sent, and only the one pressed says `busy`. Anything
 * else a button takes (`name` and `value`, a `data-` mark, a name for a
 * screen reader) goes on it as it is.
 */
export function PressOnce({
  className,
  busy,
  disabled = false,
  formAction,
  children,
  'aria-label': label,
  ...rest
}: Omit<ComponentProps<'button'>, 'type' | 'formAction'> & {
  className: string;
  busy: string;
  formAction?: (form: FormData) => void | Promise<void>;
}) {
  const { pending, action } = useFormStatus();
  const pressed = pending && (!formAction || action === formAction);
  return (
    <button
      {...rest}
      type="submit"
      formAction={formAction}
      className={`${className} disabled:cursor-wait`}
      disabled={pending || disabled}
      aria-busy={pressed || undefined}
      // Its longer name would hide `busy` from a screen reader.
      aria-label={pressed ? undefined : label}
    >
      {pressed ? busy : children}
    </button>
  );
}
