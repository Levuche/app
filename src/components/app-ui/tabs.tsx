'use client';

import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { moveIndex } from '@/lib/app-ui';

type Option<T extends string> = {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
};

const ring =
  'focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2';

/**
 * 2 to 4 views of the same thing (Phone, Tablet, Computer). The picked one
 * is raised; its weight never changes, so nothing shifts.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** What the choice is about, for screen readers. */
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'font-app bg-lv-surface-2 rounded-app-md inline-flex gap-0.5 p-0.5',
        className
      )}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'text-app-label text-lv-text-2 rounded-app-sm aria-pressed:bg-lv-surface aria-pressed:text-lv-text aria-pressed:shadow-app-xs inline-flex h-7 cursor-pointer items-center gap-1.5 border-0 bg-transparent px-3 transition-[background-color,color,transform] duration-(--lv-duration-fast) active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
            ring
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Tabs between groups of settings in a panel (Content, Style, Visibility).
 * Arrow keys, Home and End move between them; the picked one is
 * underlined. Pair each with a panel that has id `${idBase}-panel-${value}`.
 */
export function Tabs<T extends string>({
  label,
  idBase,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  idBase: string;
  options: Option<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const at = options.findIndex((option) => option.value === value);
    const next = moveIndex(at, options.length, event.key);
    if (next === null) return;
    event.preventDefault();
    onChange(options[next].value);
    list.current
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
      [next]?.focus();
  };
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn('font-app border-lv-line flex gap-4 border-b', className)}
    >
      {options.map((option) => {
        const picked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            id={`${idBase}-tab-${option.value}`}
            aria-selected={picked}
            aria-controls={`${idBase}-panel-${option.value}`}
            tabIndex={picked ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              'text-app-label text-lv-text-3 hover:text-lv-text aria-selected:text-lv-text aria-selected:after:bg-lv-primary relative inline-flex h-9 cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full pointer-coarse:h-11',
              ring
            )}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** The panel a tab shows. */
export function TabPanel({
  idBase,
  value,
  hidden,
  children,
}: {
  idBase: string;
  value: string;
  hidden: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`${idBase}-panel-${value}`}
      aria-labelledby={`${idBase}-tab-${value}`}
      hidden={hidden}
      tabIndex={0}
      className="focus-visible:outline-lv-focus focus-visible:outline-2"
    >
      {children}
    </div>
  );
}
