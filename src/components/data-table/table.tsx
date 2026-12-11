import { cn } from '@levuche/kit';
import type { ComponentProps, ReactNode } from 'react';
import { EmptyState, type EmptyKind } from '@/components/app-ui/empty-state';
import { Skeleton } from '@/components/app-ui/loading';

/*
 * The app's table (app#843), in the shape of shadcn/ui's Table (same part
 * names and nesting) on the app scale: 14 px text, 8 by 12 px cells (about
 * 36 px rows), hairline rows and no stripes, numbers to the right in
 * tabular figures. Server components with no script.
 *
 * A wide table scrolls sideways inside its own box on a phone, never the
 * screen. With `stack`, a phone shows each row as a card instead: the
 * first cell is its title and every other cell says its column, from the
 * cell's `label`.
 *
 * Put it in a TableFrame with its search, filters and pages, or use it
 * alone, where it draws its own box.
 */

export function Table({
  className,
  label,
  stack = false,
  ...props
}: ComponentProps<'table'> & {
  /** Names the scrolling region for screen readers. */
  label?: string;
  /** Rows become cards on a phone (give each TableCell a `label`). */
  stack?: boolean;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      data-table-region
      data-table-stack={stack || undefined}
      className="bg-lv-surface border-lv-line rounded-app-lg focus-visible:outline-lv-focus w-full overflow-x-auto border focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <table
        className={cn(
          'font-app text-app-body text-lv-text w-full border-collapse text-left',
          className
        )}
        {...props}
      />
    </div>
  );
}

export function TableCaption({
  className,
  ...props
}: ComponentProps<'caption'>) {
  return <caption className={cn('sr-only', className)} {...props} />;
}

export function TableHeader({ className, ...props }: ComponentProps<'thead'>) {
  return (
    <thead
      className={cn(
        'text-lv-text-2 text-app-label border-lv-line border-b',
        className
      )}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return (
    <tbody className={cn('[&>tr:last-child]:border-0', className)} {...props} />
  );
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      className={cn(
        'border-lv-line has-[[data-row-check]:checked]:bg-lv-brand-soft/50 [@media(hover:hover)]:hover:bg-lv-surface-2 border-b align-middle transition-colors duration-(--lv-duration-fast) motion-reduce:transition-none',
        className
      )}
      {...props}
    />
  );
}

export function TableHead({
  className,
  numeric = false,
  ...props
}: ComponentProps<'th'> & {
  /** A column of numbers: to the right. */
  numeric?: boolean;
}) {
  return (
    <th
      scope="col"
      className={cn(
        'h-9 px-3 py-2 font-medium whitespace-nowrap',
        numeric && 'text-right',
        className
      )}
      {...props}
    />
  );
}

export function TableCell({
  className,
  numeric = false,
  label,
  ...props
}: ComponentProps<'td'> & {
  /** A number: to the right, in tabular figures. */
  numeric?: boolean;
  /** The column's name, shown beside the value when a row is a card. */
  label?: string;
}) {
  return (
    <td
      data-label={label}
      className={cn(
        'px-3 py-2',
        numeric && 'text-right tabular-nums',
        className
      )}
      {...props}
    />
  );
}

/**
 * Rows while the table loads: the header stays and these hold its shape,
 * so nothing jumps when the rows come.
 */
export function TableLoading({
  columns,
  rows = 5,
}: {
  columns: number;
  rows?: number;
}) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} data-table-loading className="border-lv-line border-b">
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="px-3 py-3">
              <Skeleton
                className="h-3"
                style={{
                  width: `${column === 0 ? 70 : 45 + ((row + column) % 3) * 12}%`,
                }}
              />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/**
 * A row that spans the table, for "nothing found" and "didn't load". With
 * a `title` it's an EmptyState inside the frame; plain children keep the
 * old one-line look.
 */
export function TableEmpty({
  colSpan,
  children,
  title,
  kind = 'no-results',
  actions,
}: {
  colSpan: number;
  children?: ReactNode;
  title?: ReactNode;
  kind?: EmptyKind;
  actions?: ReactNode;
}) {
  return (
    <tr data-table-empty>
      <td colSpan={colSpan} className="text-lv-text-2 px-3 py-8 text-center">
        {title ? (
          <EmptyState
            kind={kind}
            title={title}
            actions={actions}
            headingLevel={3}
            className="py-4"
          >
            {children}
          </EmptyState>
        ) : (
          children
        )}
      </td>
    </tr>
  );
}

/**
 * A table with its controls in one box (app#843): search, filters and
 * actions in a bar above, the pages below.
 */
export function TableFrame({
  toolbar,
  footer,
  children,
  className,
}: {
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      data-table-frame
      className={cn(
        'bg-lv-surface border-lv-line rounded-app-lg font-app overflow-hidden border',
        '[&_[data-table-region]]:rounded-none [&_[data-table-region]]:border-0',
        className
      )}
    >
      {toolbar ? (
        <div className="border-lv-line flex flex-wrap items-center gap-2 border-b p-3">
          {toolbar}
        </div>
      ) : null}
      {children}
      {footer ? (
        <div className="border-lv-line border-t px-3 py-2">{footer}</div>
      ) : null}
    </section>
  );
}
