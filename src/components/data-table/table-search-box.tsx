'use client';

import { useEffect, useRef, type ComponentProps } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@levuche/kit';
import { fieldBox } from '@/lib/app-ui';

/** How long typing pauses before the table searches (app#843). */
export const SEARCH_PAUSE = 200;

/**
 * The search form of the shared table. Without a script it's a plain GET
 * form with a Search button; with one, the table searches 200 ms after
 * typing stops and on Enter, in place, so focus and the text stay put.
 */
export function TableSearchForm({
  children,
  ...props
}: ComponentProps<'form'>) {
  const router = useRouter();
  const path = usePathname();
  const timer = useRef<number | undefined>(undefined);
  const go = (form: HTMLFormElement) => {
    window.clearTimeout(timer.current);
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      const text = String(value).trim();
      if (text) params.set(name, text);
    }
    const query = params.toString();
    router.replace(query ? `${path}?${query}` : path, { scroll: false });
  };
  return (
    <form
      {...props}
      role="search"
      method="get"
      onSubmit={(event) => {
        event.preventDefault();
        go(event.currentTarget);
      }}
      onInput={(event) => {
        const form = event.currentTarget;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => go(form), SEARCH_PAUSE);
      }}
    >
      {children}
    </form>
  );
}

/**
 * The search box itself, with its magnifier. When the address changes
 * from elsewhere (Clear, a filter), the box follows it, unless the person
 * is typing in it.
 */
export function TableSearchInput({
  className,
  defaultValue,
  ...props
}: ComponentProps<'input'>) {
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = box.current;
    if (input && document.activeElement !== input)
      input.value = String(defaultValue ?? '');
  }, [defaultValue]);
  return (
    <span className="relative flex min-w-0 flex-1">
      <svg
        aria-hidden
        viewBox="0 0 16 16"
        className="text-lv-text-3 pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 fill-none stroke-current [stroke-width:1.5] [stroke-linecap:round]"
      >
        <circle cx="7" cy="7" r="4.25" />
        <path d="M10.25 10.25l3 3" />
      </svg>
      <input
        ref={box}
        type="search"
        defaultValue={defaultValue}
        autoComplete="off"
        className={cn(
          fieldBox,
          'min-h-app-control-lg pointer-fine:min-h-app-control ps-8',
          className
        )}
        {...props}
      />
    </span>
  );
}
