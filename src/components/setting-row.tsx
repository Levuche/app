import type { ReactNode } from 'react';
import { ChevronDownIcon } from '@/components/app-icons';
import { cn } from '@levuche/kit';

/**
 * One row of a site's Settings: its name and what it's set to now, so most
 * visits end without opening it, then the controls once it's opened. A
 * native <details>, so it opens with the keyboard and without script; `open`
 * comes from ?open=<id>, which is how other screens link straight to a row.
 */
export function SettingRow({
  id,
  title,
  value,
  open = false,
  danger = false,
  children,
}: {
  id: string;
  title: string;
  /** What it's set to now, in a few words. */
  value?: ReactNode;
  open?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={open}
      data-setting-row={id}
      className="group border-lv-border scroll-mt-4 border-b-2 last:border-b-0"
    >
      <summary className="hover:bg-lv-surface-2 rounded-tile -mx-3 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col">
          <span className={cn('font-semibold', danger && 'text-lv-danger')}>
            {title}
          </span>
          {value ? (
            <span className="text-lv-text-2 text-small break-words">
              {value}
            </span>
          ) : null}
        </span>
        <ChevronDownIcon className="text-lv-text-2 shrink-0 transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="flex flex-col gap-4 pt-1 pb-5">{children}</div>
    </details>
  );
}
