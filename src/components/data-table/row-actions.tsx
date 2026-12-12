import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';
import { ChevronDownIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';

/*
 * A table row's actions, kept short (#941): the one most rows need shows,
 * and the rest wait behind "More actions", which opens in the cell. A
 * native disclosure, so it works with no script and the confirm sheets
 * inside it keep working; the row grows only while it's open.
 */
export function RowActions({
  children,
  more,
  label = 'More actions',
  className,
}: {
  /** What shows: usually one action, or none. */
  children?: ReactNode;
  /** The rest, in the order they should read. Left out when empty. */
  more?: ReactNode[];
  label?: string;
  className?: string;
}) {
  const rest = (more ?? []).filter(Boolean);
  return (
    <div
      data-row-actions
      className={cn('flex flex-col items-start gap-2', className)}
    >
      {children}
      {rest.length > 0 ? (
        <details data-row-more className="group w-full">
          <summary
            className={buttonClasses(
              'ghost',
              'h-8 list-none px-2 marker:content-none [&::-webkit-details-marker]:hidden'
            )}
          >
            {label}
            <ChevronDownIcon
              size={16}
              className="transition-transform duration-(--lv-duration-fast) group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <div className="border-lv-line mt-2 flex flex-col items-start gap-2 border-s ps-3">
            {rest}
          </div>
        </details>
      ) : null}
    </div>
  );
}
