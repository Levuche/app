'use client';

import type { ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

/**
 * A form's submit button that can't be pressed again while its form is
 * being sent, and says `busy` meanwhile, so a double press does the action
 * once. On Publish, a second press would publish a copy of the version the
 * first one just made. `disabled` holds it for reasons of the caller's own.
 */
export function PressOnce({
  className,
  busy,
  disabled = false,
  children,
}: {
  className: string;
  busy: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={`${className} disabled:cursor-wait`}
      disabled={pending || disabled}
      aria-busy={pending || undefined}
    >
      {pending ? busy : children}
    </button>
  );
}
