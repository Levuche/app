import { cn } from '@levuche/kit';
import type { ComponentProps } from 'react';

/*
 * The app's table, in the shape of shadcn/ui's Table (same part names and
 * nesting) but styled with Levuche's --lv tokens, since the app doesn't use
 * shadcn. Server components with no script: wrap any table in <Table> so a
 * wide one scrolls sideways on a phone instead of the page.
 */

export function Table({
  className,
  label,
  ...props
}: ComponentProps<'table'> & {
  /** Names the scrolling region for screen readers. */
  label?: string;
}) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="border-lv-border rounded-card focus-visible:outline-lv-focus w-full overflow-x-auto border-2 focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <table
        className={cn('text-body w-full border-collapse text-left', className)}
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
        'bg-lv-surface-2 text-lv-text-2 text-small border-lv-border border-b-2',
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
        'border-lv-border hover:bg-lv-surface-2/60 border-b align-top transition-colors',
        className
      )}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      className={cn('px-3 py-2 font-semibold whitespace-nowrap', className)}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return <td className={cn('px-3 py-3', className)} {...props} />;
}

/** A row that spans the table, for "nothing found". */
export function TableEmpty({
  colSpan,
  children,
}: {
  colSpan: number;
  children: React.ReactNode;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="text-lv-text-2 px-3 py-8 text-center">
        {children}
      </td>
    </tr>
  );
}
