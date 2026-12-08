'use client';

import { useRef } from 'react';
import { Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';

/**
 * "Make ordinary" on a showcase's row, behind an "Are you sure?" sheet: a
 * stray press ended every share link at once (Dec 2026). The sheet says what
 * changes, and only its own button runs `action` (actions.ts `end`).
 */
export function MakeOrdinary({
  siteId,
  address,
  action,
}: {
  siteId: string;
  address: string;
  action: (form: FormData) => Promise<void>;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        data-make-ordinary
        onClick={() => sheet.current?.showModal()}
        className={buttonClasses('quiet', 'px-2 whitespace-nowrap')}
      >
        Make ordinary
      </button>
      <Sheet
        ref={sheet}
        id={`make-ordinary-${siteId}`}
        title="Make this an ordinary page?"
      >
        <p className="m-0 font-semibold break-all">{address}</p>
        <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
          <li>Every share link to it stops working at once.</li>
          <li>Nobody can claim it any more.</li>
          <li>
            It stays in the team’s account as a normal page, with everything on
            it, and can be published like any other.
          </li>
        </ul>
        <p className="m-0">
          To show it to the creator again, make it a showcase again and send a
          new link.
        </p>
        <div className="flex flex-wrap gap-3">
          <form action={action}>
            <input type="hidden" name="siteId" value={siteId} />
            <button type="submit" className={buttonClasses('danger')}>
              Make ordinary
            </button>
          </form>
          <form method="dialog">
            <button type="submit" className={buttonClasses('outline')}>
              Keep it a showcase
            </button>
          </form>
        </div>
      </Sheet>
    </>
  );
}
