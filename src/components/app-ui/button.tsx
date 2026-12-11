'use client';

import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { cn } from '@levuche/kit';
import { buttonClasses, type ButtonLook, type ButtonSize } from '@/lib/button';

type Look = { look?: ButtonLook; size?: ButtonSize };

const Spinner = () => (
  <span
    aria-hidden
    data-button-spinner
    className="absolute inset-0 m-auto size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent text-current motion-reduce:[animation-duration:1.4s]"
  />
);

const Check = () => (
  <svg
    aria-hidden
    viewBox="0 0 16 16"
    className="size-4 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]"
  >
    <path d="M3.5 8.5l3 3 6-7" />
  </svg>
);

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  Look & {
    /** Working: the label is hidden but kept for its width and for screen readers. */
    loading?: boolean;
    /** Just done ("Copied", "Saved"): shown with a check in place of the label. */
    done?: string | null;
    icon?: ReactNode;
  };

/**
 * A button (app#840). One primary per screen, for the job the screen is
 * for; everything else is secondary or ghost. Verb first, two or three
 * words: "Publish changes", "Copy link".
 */
export function Button({
  look = 'secondary',
  size = 'md',
  loading = false,
  done = null,
  icon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      aria-busy={loading || undefined}
      data-done={done ? '' : undefined}
      className={cn(
        buttonClasses(look, className, size),
        'relative',
        loading && 'pointer-events-none'
      )}
      {...props}
    >
      <span
        className={cn(
          'inline-flex items-center gap-2 transition-opacity duration-(--lv-duration-base) motion-reduce:transition-none',
          (loading || done) && 'opacity-0'
        )}
      >
        {icon}
        {children}
      </span>
      {loading ? <Spinner /> : null}
      {done ? (
        <span
          role="status"
          className="absolute inset-0 inline-flex items-center justify-center gap-1.5"
        >
          <Check />
          {done}
        </span>
      ) : null}
    </button>
  );
}

/** A link that looks like a button, for actions that open another screen. */
export function ButtonLink({
  look = 'secondary',
  size = 'md',
  className,
  ...props
}: ComponentProps<typeof Link> & Look) {
  return <Link className={buttonClasses(look, className, size)} {...props} />;
}

/**
 * The "done" moment on a button: `flash('Copied')` shows the check and the
 * word for 1.5 s, then the label comes back.
 */
export function useDone(ms = 1500) {
  const [done, setDone] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = useCallback(
    (word: string) => {
      clearTimeout(timer.current);
      setDone(word);
      timer.current = setTimeout(() => setDone(null), ms);
    },
    [ms]
  );
  return [done, flash] as const;
}
