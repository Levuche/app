import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '@levuche/kit';

/*
 * A card (app#840): one topic in a white box on the canvas. 1 px line, 12 px
 * corners, 16 px inside (12 px tight), no shadow at rest. Never a card in a
 * card: inside one, use a hairline or space.
 */
export function Card({
  tight = false,
  className,
  ...props
}: HTMLAttributes<HTMLElement> & { tight?: boolean }) {
  return (
    <section
      className={cn(
        'font-app bg-lv-surface border-lv-line rounded-app-lg border',
        tight ? 'p-3' : 'p-4',
        className
      )}
      {...props}
    />
  );
}

/** A card's title and at most one ghost action on its right. */
export function CardHeader({
  title,
  action,
  level = 2,
}: {
  title: ReactNode;
  action?: ReactNode;
  level?: 2 | 3;
}) {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div className="mb-2 flex items-center gap-2">
      <Heading className="text-app-heading text-lv-text m-0 flex-1">
        {title}
      </Heading>
      {action}
    </div>
  );
}

/**
 * One number: its label, the number and how it changed against a period
 * that's named ("up 12% on last week"). The change says up or down in
 * words, so it never rests on colour alone.
 */
export function Metric({
  label,
  value,
  change,
}: {
  label: ReactNode;
  value: ReactNode;
  change?: { words: ReactNode; direction: 'up' | 'down' | 'flat' };
}) {
  return (
    <div className="font-app">
      <p className="text-app-small text-lv-text-3 m-0 font-medium">{label}</p>
      <p className="text-app-metric text-lv-text m-0 mt-0.5 tabular-nums">
        {value}
      </p>
      {change ? (
        <p
          data-change={change.direction}
          className={cn(
            'text-app-small m-0 font-semibold',
            change.direction === 'up' && 'text-lv-success',
            change.direction === 'down' && 'text-lv-danger',
            change.direction === 'flat' && 'text-lv-text-3'
          )}
        >
          {change.words}
        </p>
      ) : null}
    </div>
  );
}
