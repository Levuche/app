import Link from 'next/link';
import {
  requestHref,
  toConfirm,
  waitingCountWords,
  type WaitingItem,
} from '@/lib/agent/waiting';

const link =
  'text-lv-link font-semibold break-words underline-offset-4 hover:underline';

/**
 * Agents' requests waiting where the person works (#786): each one says
 * what will happen and who it waits on, and opens the request page to
 * confirm or decline. Requests that wait on someone else show without a
 * Confirm, so the creator whose agent asked knows where it stands. No
 * hooks, so server pages and the editor both draw it.
 */
export function WaitingRequests({
  items,
  title = 'An AI assistant asks',
  id,
}: {
  items: readonly WaitingItem[];
  title?: string;
  /** Unique on the page: the section's id, for links to it. */
  id: string;
}) {
  if (items.length === 0) return null;
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      data-waiting-requests
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <h2
        id={`${id}-title`}
        className="font-app-display text-app-heading text-lv-text m-0 font-semibold"
      >
        {title}
      </h2>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {items.map((item) => (
          <li
            key={item.id}
            data-waiting-request={item.canConfirm ? 'yours' : 'others'}
            className="flex flex-col gap-1"
          >
            <span className="break-words">{item.summary}</span>
            <span className="text-lv-text-2 text-app-small">
              {item.groupName} · {item.words}
            </span>
            <Link href={requestHref(item.id)} className={link}>
              {item.canConfirm ? 'Look it over' : 'See the request'}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The count of requests that wait on this person, as one line that opens
 * where they are: for a page's overview and its card on Your pages.
 */
export function WaitingCount({
  items,
  count = toConfirm(items ?? []),
  href,
}: {
  items?: readonly WaitingItem[];
  count?: number;
  href: string;
}) {
  if (count === 0) return null;
  return (
    <Link href={href} data-waiting-count={count} className={link}>
      {waitingCountWords(count)}
    </Link>
  );
}

/**
 * One waiting request in a line, for the editor: drawn above the section
 * it touches, so the person sees it where the change would land.
 */
export function WaitingNote({ item }: { item: WaitingItem }) {
  return (
    <p
      data-waiting-request={item.canConfirm ? 'yours' : 'others'}
      className="bg-lv-accent-soft text-lv-on-accent-soft text-app-small rounded-app-md m-0 flex flex-col gap-1 px-3 py-2"
    >
      <span className="break-words">
        <span className="font-semibold">An AI assistant asks:</span>{' '}
        {item.summary}
      </span>
      <span>
        {item.words} ·{' '}
        <Link
          href={requestHref(item.id)}
          className="font-semibold underline underline-offset-4"
        >
          {item.canConfirm ? 'Look it over' : 'See the request'}
        </Link>
      </span>
    </p>
  );
}
