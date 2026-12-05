'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * A form's submit button that can't be pressed again while its form is
 * being sent, and says `busy` meanwhile, so a double press does the action
 * once. On Publish, a second press would publish a copy of the version the
 * first one just made. `disabled` holds it for reasons of the caller's own.
 * A form with several buttons gives each its `formAction`: all of them hold
 * while the form is sent, and only the one pressed says `busy`.
 */
export function PressOnce({
  className,
  busy,
  disabled = false,
  formAction,
  children,
}: {
  className: string;
  busy: string;
  disabled?: boolean;
  formAction?: (form: FormData) => void | Promise<void>;
  children: ReactNode;
}) {
  const { pending, action } = useFormStatus();
  const pressed = pending && (!formAction || action === formAction);
  return (
    <button
      type="submit"
      formAction={formAction}
      className={`${className} disabled:cursor-wait`}
      disabled={pending || disabled}
      aria-busy={pressed || undefined}
    >
      {pressed ? busy : children}
    </button>
  );
}
