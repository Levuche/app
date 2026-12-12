'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@levuche/kit';
import { loadingView } from '@/lib/app-ui';

/*
 * Loading (app#840), by how long it takes: nothing under 300 ms; a
 * skeleton shaped like the real content for a screen or panel, kept at
 * least 400 ms once shown; the button's own state for a button; a bar with
 * "2 of 3, 62%" for a known amount; a small spinner inside a field.
 */

/** Whether to show a skeleton now, for something that's `loading`. */
export function useSkeleton(loading: boolean) {
  const started = useRef<number | null>(null);
  const shownAt = useRef<number | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const now = performance.now();
    if (loading && started.current === null) started.current = now;
    if (started.current === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const view = loadingView(
        performance.now(),
        started.current ?? 0,
        shownAt.current,
        !loading
      );
      if (view.show && shownAt.current === null)
        shownAt.current = performance.now();
      setShow(view.show);
      if (view.recheckIn !== null) timer = setTimeout(check, view.recheckIn);
      else if (!view.show && !loading) {
        started.current = null;
        shownAt.current = null;
      }
    };
    check();
    return () => clearTimeout(timer);
  }, [loading]);
  return show;
}

/** A grey shape the size of what's coming. Shimmers, still with reduced motion. */
export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden
      data-skeleton
      style={style}
      className={cn(
        'rounded-app-sm block animate-[lv-shine_1.4s_ease-in-out_infinite] bg-[linear-gradient(90deg,var(--color-lv-skeleton)_0,var(--color-lv-skeleton-shine)_50%,var(--color-lv-skeleton)_100%)] bg-size-[200%_100%] motion-reduce:animate-none',
        className
      )}
    />
  );
}

/** A turning circle, with what's loading said to screen readers. */
export function Spinner({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <span role="status" className={cn('inline-flex', className)}>
      <span
        aria-hidden
        className="border-lv-line border-t-lv-primary size-5 animate-spin rounded-full border-2 motion-reduce:[animation-duration:1.4s]"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** A bar for a known amount, with its words ("2 of 3, 62%"). */
export function Progress({
  value,
  label,
  words,
}: {
  /** 0 to 1, or null when the amount isn't known. */
  value: number | null;
  label: string;
  words?: string;
}) {
  const share = value === null ? null : Math.min(1, Math.max(0, value));
  return (
    <div className="font-app grid gap-1">
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={share === null ? undefined : Math.round(share * 100)}
        aria-valuetext={words}
        className="bg-lv-surface-2 h-1.5 overflow-hidden rounded-full"
      >
        <span
          className={cn(
            'bg-lv-primary block h-full rounded-full',
            share === null
              ? 'w-[30%] animate-[lv-indet_1.2s_cubic-bezier(0.23,1,0.32,1)_infinite] motion-reduce:[animation-duration:2.4s]'
              : 'w-full origin-left transition-transform duration-(--lv-duration-slow) motion-reduce:transition-none'
          )}
          style={share === null ? undefined : { transform: `scaleX(${share})` }}
        />
      </div>
      {words ? (
        <p className="text-app-small text-lv-text-3 m-0">{words}</p>
      ) : null}
    </div>
  );
}
