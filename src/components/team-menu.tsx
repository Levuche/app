import Link from 'next/link';
import { buttonClasses } from '@/lib/button';

const item = buttonClasses('quiet', 'w-full justify-between no-underline');

/**
 * The Levuche team's screens, in the top bar for staff only (src/lib/staff.ts):
 * Leads, Showcases, Reports and pauses with the open count, and Growth. A native
 * popover, like the account menu: it closes on Escape or a tap outside, with
 * no script of its own.
 */
export function TeamMenu({ openReports }: { openReports: number }) {
  const id = 'team-menu';
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        className={buttonClasses('outline', 'max-sm:px-3')}
        data-team-menu
      >
        Team
        {openReports > 0 ? (
          <span
            className="bg-lv-danger text-small rounded-full px-2 text-white tabular-nums"
            aria-label={`${openReports} open reports`}
          >
            {openReports}
          </span>
        ) : null}
      </button>
      <nav
        id={id}
        popover="auto"
        aria-label="Team"
        className="bg-lv-card text-lv-text border-lv-border right-gutter rounded-card inset-auto top-14 m-0 w-64 max-w-[calc(100vw-2rem)] border p-2 shadow-lg"
      >
        <Link href="/staff/leads" className={item}>
          Leads
        </Link>
        <Link href="/staff/showcases" className={item}>
          Showcases
        </Link>
        <Link href="/staff" className={item}>
          Reports and pauses
          <span className="text-lv-text-2 tabular-nums">{openReports}</span>
        </Link>
        <Link href="/staff/stats" className={item}>
          Growth
        </Link>
      </nav>
    </>
  );
}
