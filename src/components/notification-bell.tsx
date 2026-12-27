'use client';

import { NotificationInbox, useNotifications } from '@buildbase/sdk/react';
import { useRouter } from 'next/navigation';
import { useId, useRef, useState } from 'react';
import { BellIcon } from '@/components/app-icons';
import { Tip } from '@/components/app-ui/tooltip';
import { buttonClasses } from '@/lib/button';
import { bellCount, notificationTarget } from '@/lib/notification-link';
import { cn } from '@levuche/kit';

/** The panel's widest, and the room it keeps at the screen's sides. */
const PANEL = 384;
const EDGE = 8;

/**
 * The bell in the top bar, with how many notifications are unread, and the
 * panel it opens: everything Buildbase has sent this person, by email, push
 * or both, for every page they're on, newest first. The list, its read
 * marks and Archive are Buildbase's (`NotificationInbox`), in Levuche's
 * colours; the button is ours, so it has the app's tooltip and size. New
 * ones arrive live, or within a minute when the live connection is down.
 *
 * A native popover, as Menu is: Escape or a press outside closes it.
 */
export function NotificationBell({ className }: { className?: string }) {
  const id = useId();
  const router = useRouter();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // The list is drawn only while open: Buildbase counts what it draws as seen.
  const [open, setOpen] = useState(false);
  const { unread } = useNotifications().counts;

  // Under the bell, its right edge on the bell's, kept on the screen. Set
  // before it shows, so it never jumps.
  const place = () => {
    const from = button.current?.getBoundingClientRect();
    const box = panel.current;
    if (!from || !box) return;
    const screen = document.documentElement.clientWidth;
    const width = Math.min(PANEL, screen - 2 * EDGE);
    const left = Math.min(
      Math.max(EDGE, from.right - width),
      screen - width - EDGE
    );
    box.style.width = `${width}px`;
    box.style.left = `${left}px`;
    box.style.top = `${from.bottom + 4}px`;
  };

  return (
    <>
      <Tip label="Notifications" side="bottom">
        <button
          ref={button}
          type="button"
          popoverTarget={id}
          aria-haspopup="dialog"
          aria-label={
            unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
          }
          data-notification-bell
          className={buttonClasses(
            'quiet',
            cn('me-1 aspect-square px-0', className)
          )}
        >
          {/* The number hangs on the bell, not on the button's corner, so it
              stays by it where touch makes the button bigger. */}
          <span className="relative inline-flex">
            <BellIcon />
            {unread > 0 ? (
              <span
                aria-hidden
                data-unread
                className="bg-lv-accent text-lv-on-accent text-app-small absolute start-2.5 -top-2 min-w-4 rounded-full px-1 text-center leading-4 font-semibold tabular-nums"
              >
                {bellCount(unread)}
              </span>
            ) : null}
          </span>
        </button>
      </Tip>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Notifications"
        data-notification-panel
        onBeforeToggle={(event) => {
          const { newState } = event as unknown as { newState: string };
          if (newState === 'open') place();
          setOpen(newState === 'open');
        }}
        onToggle={(event) => {
          const { newState } = event as unknown as { newState: string };
          // The browser hands focus back only from inside the panel, and a
          // press on Mark all as read turns that button off, which drops it.
          if (newState === 'closed' && document.activeElement === document.body)
            button.current?.focus();
        }}
        className="font-app bg-lv-surface border-lv-line rounded-app-lg shadow-app-md text-lv-text fixed inset-auto z-(--lv-z-dropdown) m-0 max-h-[min(36rem,calc(100dvh-5rem))] overflow-y-auto border p-3"
      >
        {open ? (
          <NotificationInbox
            compact
            description={null}
            onSelect={(item) => {
              const target = notificationTarget(item, window.location.origin);
              if (!target) return;
              panel.current?.hidePopover();
              if (target.inApp) router.push(target.href);
              else window.location.assign(target.href);
            }}
          />
        ) : null}
      </div>
    </>
  );
}
