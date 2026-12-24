import Link from 'next/link';
import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { CountBadge } from './status';

/*
 * A screen's own menu beside its content, such as Settings' list of
 * settings (app#932). Groups get a small capital heading and a line
 * between them; each item has an icon, and the one open is filled with a
 * bar at its edge, so the groups and the item you're on read at a glance.
 */

export interface SubMenuItem {
  key: string;
  label: string;
  href: string;
  icon?: ReactNode;
  /** How many things there wait for the person, and what they are. */
  count?: { count: number; words: string };
}

export interface SubMenuGroup {
  title: string;
  items: SubMenuItem[];
}

export function SubMenu({
  label,
  groups,
  current,
  className,
  ...rest
}: {
  /** The menu's name for screen readers, such as "Settings pages". */
  label: string;
  groups: SubMenuGroup[];
  /** The key of the item open now, if any. */
  current?: string | null;
  className?: string;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <nav
      aria-label={label}
      className={cn(
        'font-app bg-lv-surface border-lv-line flex flex-col gap-1 border-r px-3 py-5',
        className
      )}
      {...rest}
    >
      {groups.map((group, i) => (
        <div
          key={group.title}
          data-sub-menu-group
          className={cn(
            'flex flex-col gap-0.5',
            i > 0 && 'border-lv-line mt-3 border-t pt-4'
          )}
        >
          <p className="text-app-small text-lv-text-3 m-0 px-3 pb-1.5 font-semibold tracking-[0.06em] uppercase">
            {group.title}
          </p>
          {group.items.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={current === item.key ? 'page' : undefined}
              data-sub-menu-item={item.key}
              className={cn(
                'group/sub rounded-app-md text-app-label text-lv-text-2 relative flex min-h-9 items-center gap-3 px-3 py-1.5 leading-snug font-medium no-underline',
                'hover:bg-lv-surface-2 hover:text-lv-text transition-colors duration-(--lv-duration-fast) motion-reduce:transition-none',
                'aria-[current=page]:bg-lv-brand-soft aria-[current=page]:text-lv-on-brand-soft aria-[current=page]:font-semibold',
                'before:bg-lv-brand before:absolute before:inset-y-2 before:-left-3 before:w-[3px] before:rounded-r-full before:opacity-0 aria-[current=page]:before:opacity-100',
                'focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2'
              )}
            >
              {item.icon ? (
                <span
                  aria-hidden
                  className="text-lv-text-3 group-hover/sub:text-lv-text-2 group-aria-[current=page]/sub:text-lv-on-brand-soft flex shrink-0 [&_svg]:size-4"
                >
                  {item.icon}
                </span>
              ) : null}
              <span className="min-w-0 flex-1">{item.label}</span>
              {item.count?.count ? <CountBadge {...item.count} /> : null}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
