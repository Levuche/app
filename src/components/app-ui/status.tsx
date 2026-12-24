import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@levuche/kit';
import {
  chipHasDot,
  chipToneClasses,
  countLabel,
  type ChipTone,
} from '@/lib/app-ui';

/*
 * Status chips (app#840): one set for every status, one or two words on a
 * tint. Only Live has a dot. The word says the state, so it reads without
 * colour.
 * live: visitors see it · draft: not live yet · fix: blocks publishing or
 * selling · info: waiting on someone else · plain: paused, ended, archived
 */
export function StatusChip({
  tone = 'plain',
  children,
  className,
}: {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-chip={tone}
      className={cn(
        'font-app text-app-small inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 font-medium whitespace-nowrap',
        chipToneClasses[tone],
        className
      )}
    >
      {chipHasDot(tone) ? (
        <span aria-hidden className="size-1.5 rounded-full bg-current" />
      ) : null}
      {children}
    </span>
  );
}

/**
 * A count of new or unread things in the menu, amber with navy numbers,
 * 99+ past 99. `words` is read after the number ("3 unread").
 */
export function CountBadge({ count, words }: { count: number; words: string }) {
  return (
    <span
      data-count
      // Holds its hidden words in place: in a menu that scrolls sideways
      // they'd widen the whole screen otherwise.
      className="font-app bg-lv-accent text-lv-on-accent text-app-small relative inline-block h-[18px] min-w-[18px] rounded-full px-[5px] text-center leading-[18px] font-semibold tabular-nums"
    >
      {countLabel(count)}
      <span className="sr-only"> {words}</span>
    </span>
  );
}

/** A filter that's on or off in a row of filters, with its count. */
export function FilterChip({
  pressed,
  count,
  children,
  className,
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-pressed'> & {
  pressed: boolean;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        'font-app text-app-small border-lv-line bg-lv-surface text-lv-text-2 aria-pressed:bg-lv-brand-soft aria-pressed:text-lv-on-brand-soft focus-visible:outline-lv-focus inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-transparent pointer-coarse:min-h-11',
        className
      )}
      {...props}
    >
      {children}
      {count === undefined ? null : (
        <b className="text-lv-text-3 font-semibold tabular-nums">{count}</b>
      )}
    </button>
  );
}
