import type { ReactNode } from 'react';
import { ArrowLeftIcon, ChevronDownIcon } from '@/components/app-icons';
import { cn } from '@levuche/kit';

/**
 * One row of a site's Settings: its name and what it's set to now, so most
 * visits end without opening it, then the controls once it's opened. A
 * native <details>, so it opens with the keyboard and without script; `open`
 * comes from ?open=<id>, which is how other screens link straight to a row.
 *
 * Settings shows one open row as a page of its own (app#851): the rows share
 * one name, so opening one shuts the others, and globals.css hides them while
 * one is open. Open, the summary is the page's title, with a way back to the
 * list on a phone, and the controls sit in a card.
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
      name="settings"
      open={open}
      data-setting-row={id}
      className="group border-lv-line scroll-mt-4 border-b last:border-b-0 open:border-b-0"
    >
      <summary className="hover:bg-lv-surface-2 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 group-open:min-h-0 group-open:px-0 group-open:pt-0 group-open:pb-4 group-open:hover:bg-transparent [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 items-start gap-2">
          <ArrowLeftIcon
            aria-hidden="true"
            className="text-lv-text-2 mt-1.5 hidden shrink-0 group-open:block lg:group-open:hidden"
          />
          <span className="flex min-w-0 flex-col">
            <span
              className={cn(
                'text-app-body-strong text-lv-text group-open:font-app-display group-open:text-app-title font-semibold',
                danger && 'text-lv-danger'
              )}
            >
              {title}
            </span>
            {value ? (
              <span className="text-lv-text-2 text-app-small break-words">
                {value}
              </span>
            ) : null}
          </span>
        </span>
        <ChevronDownIcon className="text-lv-text-2 shrink-0 transition-transform duration-150 group-open:hidden motion-reduce:transition-none" />
      </summary>
      <div className="bg-lv-surface border-lv-line rounded-app-lg shadow-app-sm flex flex-col gap-4 border p-5">
        {children}
      </div>
    </details>
  );
}
