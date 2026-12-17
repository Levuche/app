'use client';

import type { UseGuestUpgrade } from '@buildbase/sdk/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, TextField } from '@/components/app-ui';
import { useTrackEvent } from '@/hooks/use-track-event';
import {
  codeDigits,
  EMAIL_STEP_WORDS as words,
  RESEND_AFTER_SECONDS,
  upgradeRefusalLine,
} from '@/lib/guest-upgrade';

/**
 * A guest's email step before they pay (#1111): their address, then the
 * 6-digit code Buildbase mails to it. Once the code is taken, the guest is
 * an account (same user id, same page) and `onDone` carries on to the
 * checkout, or, for Save my page, just says the page is kept. Buildbase
 * checks every step itself; nothing here decides who may buy.
 */
export function GuestEmailStep({
  upgrade,
  onDone,
  continueLabel,
  autoFocus,
}: {
  upgrade: UseGuestUpgrade;
  /** Runs once the guest is an account; resolves when it has moved on. */
  onDone: () => Promise<void> | void;
  /** The button once the code is taken: "Continue to payment" by default. */
  continueLabel?: string;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const track = useTrackEvent();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [going, setGoing] = useState(false);

  // Send again waits 30 seconds from the last code, or Buildbase's own
  // countdown after a cooldown, whichever is longer.
  const ownWait = sentAt
    ? Math.max(0, RESEND_AFTER_SECONDS - Math.floor((now - sentAt) / 1000))
    : 0;
  const wait = Math.max(ownWait, upgrade.waitSeconds);
  useEffect(() => {
    if (!ownWait) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [ownWait]);

  const refusal = upgradeRefusalLine(upgrade.error, upgrade.waitSeconds);

  async function send(again: boolean) {
    const went = again
      ? await upgrade.resend()
      : await upgrade.start({ email: email.trim() });
    if (went) {
      setSentAt(Date.now());
      setNow(Date.now());
      setCode('');
    }
  }

  async function confirm() {
    if (!(await upgrade.confirm(code))) return;
    track('checkout_email_added');
    // The banner and menu are drawn on the server: redraw them as an account.
    router.refresh();
    setGoing(true);
    try {
      await onDone();
    } finally {
      setGoing(false);
    }
  }

  if (upgrade.step === 'done')
    return (
      <div data-guest-email-step="done" className="flex flex-col gap-2">
        <p className="m-0" role="status">
          {words.saved}
        </p>
        <Button
          look="primary"
          className="self-start"
          loading={going}
          onClick={async () => {
            setGoing(true);
            try {
              await onDone();
            } finally {
              setGoing(false);
            }
          }}
        >
          {continueLabel ?? words.confirm}
        </Button>
      </div>
    );

  if (upgrade.step === 'code')
    return (
      <form
        data-guest-email-step="code"
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void confirm();
        }}
      >
        <h4 className="text-app-body m-0 font-semibold">{words.codeTitle}</h4>
        <p className="m-0">
          We sent it to <strong>{upgrade.email}</strong>. It lasts 10 minutes.
        </p>
        <TextField
          label={words.codeLabel}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          autoFocus
          value={code}
          onChange={(event) => setCode(codeDigits(event.target.value))}
          error={refusal || undefined}
          data-guest-code
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            look="primary"
            loading={upgrade.pending === 'confirm' || going}
            disabled={code.length !== 6}
          >
            {continueLabel ?? words.confirm}
          </Button>
          <Button
            look="ghost"
            loading={upgrade.pending === 'resend'}
            disabled={wait > 0}
            onClick={() => void send(true)}
            data-guest-resend
          >
            {wait > 0 ? `${words.resend} in ${wait}s` : words.resend}
          </Button>
          <Button
            look="ghost"
            onClick={() => {
              setCode('');
              upgrade.reset();
            }}
          >
            {words.otherEmail}
          </Button>
        </div>
      </form>
    );

  return (
    <form
      data-guest-email-step="details"
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void send(false);
      }}
    >
      <h4 className="text-app-body m-0 font-semibold">{words.title}</h4>
      <p className="m-0">{words.body}</p>
      <TextField
        label={words.emailLabel}
        name="email"
        type="email"
        autoComplete="email"
        required
        autoFocus={autoFocus}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        error={refusal || undefined}
        data-guest-email
      />
      <Button
        type="submit"
        look="primary"
        className="self-start"
        loading={upgrade.pending === 'send'}
        disabled={wait > 0}
      >
        {wait > 0 ? `${words.send} in ${wait}s` : words.send}
      </Button>
    </form>
  );
}
