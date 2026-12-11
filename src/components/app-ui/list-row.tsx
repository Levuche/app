import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';

/*
 * A row in a list (Answers, the page switcher, settings lists): an avatar
 * or icon, a title that says who did what, one line of detail cut with an
 * ellipsis, and the time on the right. Unread: a dot and a bolder title,
 * with "Unread" for screen readers. Picked: a darker background.
 */
export function ListRow({
  href,
  leading,
  title,
  detail,
  time,
  unread = false,
  selected = false,
  className,
}: {
  href?: string;
  leading?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  time?: ReactNode;
  unread?: boolean;
  selected?: boolean;
  className?: string;
}) {
  const body = (
    <>
      {unread ? (
        <span
          aria-hidden
          className="bg-lv-primary size-2 shrink-0 rounded-full"
        />
      ) : null}
      {leading}
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            'text-app-body text-lv-text block truncate',
            unread ? 'font-semibold' : 'font-medium'
          )}
        >
          {unread ? <span className="sr-only">Unread: </span> : null}
          {title}
        </span>
        {detail ? (
          <span className="text-app-small text-lv-text-3 block truncate">
            {detail}
          </span>
        ) : null}
      </span>
      {time ? (
        <span className="text-app-small text-lv-text-3 shrink-0">{time}</span>
      ) : null}
    </>
  );
  const classes = cn(
    'font-app text-lv-text-2 rounded-app-md flex items-center gap-3 px-3 no-underline hover:bg-lv-surface-2 focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2',
    detail ? 'min-h-13' : 'min-h-9 pointer-coarse:min-h-11',
    selected && 'bg-lv-surface-3 hover:bg-lv-surface-3',
    className
  );
  return href ? (
    <Link
      href={href}
      aria-current={selected ? 'page' : undefined}
      data-unread={unread ? '' : undefined}
      className={classes}
    >
      {body}
    </Link>
  ) : (
    <div data-unread={unread ? '' : undefined} className={classes}>
      {body}
    </div>
  );
}

/** Initials on a soft circle (or a rounded square for a page). */
export function Avatar({
  name,
  square = false,
  large = false,
}: {
  name: string;
  square?: boolean;
  large?: boolean;
}) {
  const letters =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => word[0]?.toLocaleUpperCase() ?? '')
      .join('') || '?';
  return (
    <span
      aria-hidden
      className={cn(
        'font-app bg-lv-brand-soft text-lv-on-brand-soft inline-grid shrink-0 place-items-center overflow-hidden font-semibold',
        square ? 'rounded-app-md' : 'rounded-full',
        large ? 'text-app-body size-10' : 'text-app-small size-7'
      )}
    >
      {letters}
    </span>
  );
}
