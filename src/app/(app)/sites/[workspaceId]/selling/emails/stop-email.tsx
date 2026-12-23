'use client';

import { useRef, useTransition } from 'react';
import { Button } from '@/components/app-ui/button';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { useToast } from '@/components/app-ui/toast';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { stopBuyerEmail } from './actions';

const WORDS = CREATOR_SELLING_WORDS.buyerEmails;

/** Cancels an email before it starts, or stops what's left of it. */
export function StopEmail({
  workspaceId,
  emailId,
  started,
}: {
  workspaceId: string;
  emailId: string;
  started: boolean;
}) {
  const confirm = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const [busy, start] = useTransition();
  const label = started ? WORDS.stop : WORDS.cancel;
  const stop = () => {
    const form = new FormData();
    form.set('workspaceId', workspaceId);
    form.set('email', emailId);
    start(async () => {
      const answer = await stopBuyerEmail(form).catch(() => null);
      confirm.current?.close();
      toast.show(answer?.message ?? WORDS.refused.failed);
    });
  };
  return (
    <div>
      <Button
        size="sm"
        onClick={() => confirm.current?.showModal()}
        data-email-stop
      >
        {label}
      </Button>
      <ConfirmDialog
        ref={confirm}
        id={`stop-email-${emailId}`}
        title={WORDS.stopTitle}
        confirm={label}
        cancel={WORDS.stopKeep}
        danger
        busy={busy}
        onConfirm={stop}
      >
        <p className="m-0">{WORDS.stopBody}</p>
      </ConfirmDialog>
    </div>
  );
}
