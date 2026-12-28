'use client';

import {
  useSaaSAuth,
  useSaaSWorkspaces,
  WORKSPACE_MEMBERSHIP_CODE,
} from '@buildbase/sdk/react';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { PowerIcon } from '@/components/app-icons';
import { rememberLeft } from '@/components/pages-on';
import { DialogActions, Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { leavePage } from './leave-actions';

/** Buildbase's refusal of a leave, in Levuche's words. */
function refusal(code: string | null) {
  if (code === WORKSPACE_MEMBERSHIP_CODE.OWNER_CANNOT_LEAVE)
    return 'The owner stays with the page. To stop working on it, delete it instead.';
  if (code === WORKSPACE_MEMBERSHIP_CODE.PAYER_STILL_PAYS)
    return 'You pay for this page’s subscription, so you stay until it’s moved to someone else or cancelled.';
  return 'You’re still on this page. Try again in a moment.';
}

/**
 * Leaving the page (#434), under Settings → Team, for everyone on the team
 * but its owner. Buildbase's own Leave sits in its settings' danger zone,
 * which stays hidden so a page is only deleted through Levuche (#26); this
 * makes the same leave on the server (./leave-actions.ts), which Buildbase
 * checks again and which then tells the page's owner (#441). A sheet says
 * what changes first. Once it's done, the page reads "You left this page"
 * in this browser, and Buildbase's list of pages is read again.
 */
export function LeavePage({
  workspaceId,
  name,
}: {
  workspaceId: string;
  name: string;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const { refreshWorkspaces } = useSaaSWorkspaces();
  const userId = useSaaSAuth().user?.id;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');

  async function leave() {
    setBusy(true);
    setFailed('');
    let answer: Awaited<ReturnType<typeof leavePage>>;
    try {
      answer = await leavePage(workspaceId);
    } catch {
      answer = { left: false, code: null };
    }
    if (!answer.left) {
      setFailed(refusal(answer.code));
      setBusy(false);
      return;
    }
    if (userId) rememberLeft(userId, workspaceId);
    void refreshWorkspaces().catch(() => {});
    sheet.current?.close();
    router.push('/');
    router.refresh();
  }

  return (
    <div data-leave-page className="flex flex-col items-start gap-3">
      <button
        type="button"
        onClick={() => sheet.current?.showModal()}
        className={buttonClasses('outline')}
      >
        <PowerIcon />
        Leave this page
      </button>
      <Sheet ref={sheet} id="leave-page" title={`Leave ${name}?`}>
        <p className="m-0">
          You can no longer open it in Levuche, and any AI assistant you
          connected loses it too. Nothing on the page changes. An admin can
          invite you again.
        </p>
        <p
          role="alert"
          className="text-lv-danger m-0 font-semibold empty:hidden"
        >
          {failed}
        </p>
        <DialogActions>
          <form method="dialog" className="contents">
            <button
              type="submit"
              className={buttonClasses('secondary', 'max-sm:w-full')}
            >
              Stay
            </button>
          </form>
          <button
            type="button"
            onClick={leave}
            disabled={busy}
            aria-busy={busy || undefined}
            className={buttonClasses('danger-fill')}
          >
            {busy ? 'Leaving…' : 'Leave'}
          </button>
        </DialogActions>
      </Sheet>
    </div>
  );
}
