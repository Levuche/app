'use client';

import { cn } from '@levuche/kit';
import type { ComponentProps } from 'react';
import { clickOpensRow } from '@/lib/row-open';
import { TableRow } from './table';

/**
 * A row that opens something: a click anywhere in it opens it (app#1065),
 * but for a control of the row's own and the end of a text selection
 * (`clickOpensRow`). Keep the first cell a real button that opens it too:
 * that button is how a keyboard and a screen reader get there, so the row
 * itself takes no focus and no role.
 */
export function OpenRow({
  onOpen,
  onClick,
  className,
  ...props
}: ComponentProps<typeof TableRow> & {
  /** Opens what the row stands for. */
  onOpen: () => void;
}) {
  return (
    <TableRow
      data-row-opens=""
      className={cn('cursor-pointer', className)}
      onClick={(event) => {
        onClick?.(event);
        if (
          clickOpensRow({
            target: event.target instanceof Element ? event.target : null,
            selection: window.getSelection()?.toString(),
            button: event.button,
            handled: event.defaultPrevented,
          })
        ) {
          onOpen();
        }
      }}
      {...props}
    />
  );
}
