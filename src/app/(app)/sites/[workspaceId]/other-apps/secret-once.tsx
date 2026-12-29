'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button, useDone } from '@/components/app-ui/button';
import { DialogActions, Sheet } from '@/components/sheet';
import {
  type CheckBy,
  hostOf,
  knownApp,
  secretHeader,
} from '@/lib/event-checks';

/** Where the secret goes, in the words of the other app's own screen. */
function steps(url: string, checkBy: CheckBy): ReactNode {
  if (checkBy === 'signature')
    return (
      <>
        {/* words-ok: webhook-signature. The person’s own code reads this name. */}
        Your code checks each event’s <code>webhook-signature</code> with this
        secret, the way standardwebhooks.com describes.
      </>
    );
  switch (knownApp(url)) {
    case 'make':
      // words-ok: API, API key, webhook. They’re the names of the settings in Make.
      return 'In Make, open this webhook’s settings, add an API key and paste the secret. Make then refuses anything sent without it.';
    case 'n8n':
      // words-ok: webhook, Authentication. They’re the names on n8n’s screen.
      return 'In n8n, open the Webhook step, set Authentication to Header Auth, and paste this name and secret. n8n then refuses anything sent without them.';
    case 'zapier':
      return 'In Zapier, start with Catch Raw Hook, then add a filter that only goes on when this name has this secret. Zapier can’t refuse events by itself.';
    default:
      return 'In the other app, only take events that carry this name and secret.';
  }
}

/** One thing to copy, with a button that says it's copied. */
function CopyRow({
  label,
  value,
  copy,
  main = false,
  onCopied,
}: {
  label: string;
  value: string;
  copy: string;
  main?: boolean;
  onCopied?: () => void;
}) {
  const id = useId();
  const [done, flash] = useDone(2500);
  const [byHand, setByHand] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span id={id} className="text-app-label">
        {label}
      </span>
      <div className="bg-lv-surface-2 rounded-app-md flex flex-wrap items-center justify-between gap-2 p-2 ps-3">
        <code
          aria-labelledby={id}
          className="min-w-0 flex-1 basis-40 break-all select-all"
        >
          {value}
        </code>
        <Button
          look={main ? 'primary' : 'secondary'}
          done={done}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setByHand(false);
              flash('Copied');
              onCopied?.();
            } catch {
              setByHand(true);
            }
          }}
        >
          {copy}
        </Button>
      </div>
      <p
        role="status"
        className="text-app-small text-lv-danger m-0 empty:hidden"
      >
        {byHand
          ? 'Your browser didn’t let us copy it. Select the text and copy it yourself.'
          : ''}
      </p>
    </div>
  );
}

/**
 * A new secret, the one time it's shown: what to copy, where it goes, and
 * how to tell it apart later. Opens by itself; `onDone` says whether it was
 * copied, and then the secret is gone from the page.
 */
export function SecretOnce({
  secret,
  url,
  checkBy,
  onDone,
}: {
  secret: string;
  url: string;
  checkBy: CheckBy;
  onDone: (copied: boolean) => void;
}) {
  const id = useId().replace(/:/g, '');
  const sheet = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const dialog = sheet.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <Sheet
      ref={sheet}
      id={`secret-${id}`}
      title="Copy this secret now"
      wide
      under={
        <p className="text-lv-text-2 m-0">
          You can see it only this once. It lets {hostOf(url)} tell that an
          event is really from Levuche.
        </p>
      }
      onClose={() => onDone(copied)}
    >
      <div data-secret-once className="flex flex-col gap-4">
        {checkBy === 'secret' ? (
          <CopyRow label="Name" value={secretHeader(url)} copy="Copy name" />
        ) : null}
        <CopyRow
          label="Secret"
          value={secret}
          copy="Copy secret"
          main={!copied}
          onCopied={() => setCopied(true)}
        />
        <p className="m-0">{steps(url, checkBy)}</p>
        <p className="text-lv-text-2 m-0">
          After this, we show only its last 4 characters,{' '}
          <strong className="text-lv-text font-mono">{secret.slice(-4)}</strong>
          , so you can check it against the one you saved. If you lose it, make
          a new one.
        </p>
      </div>
      <DialogActions>
        <Button
          look={copied ? 'primary' : 'secondary'}
          onClick={() => sheet.current?.close()}
        >
          {copied ? 'Done' : 'Close without copying'}
        </Button>
      </DialogActions>
    </Sheet>
  );
}
