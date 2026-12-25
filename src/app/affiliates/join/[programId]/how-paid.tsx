'use client';

import {
  type AffiliateView,
  payoutDestinationHeldUntil,
  useAffiliate,
  useAffiliatePayoutMethod,
} from '@buildbase/sdk/react';
import { type FormEvent, useState } from 'react';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { TextField } from '@/components/app-ui/field';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

const WORDS = FAN_AFFILIATE_WORDS.payout;

/**
 * How a fan is paid: PayPal, the one way Levuche pays affiliates (the
 * owner's choice, 2026-12-24). Buildbase keeps the address and checks it.
 * It stands on the app's own surface, in the page's light or dark: the
 * visitor's own setting would put a dark box on a light page.
 */
export function HowPaid({
  programId,
  look,
}: {
  programId: string;
  /** Unset follows the visitor, as the page does. */
  look?: 'light' | 'dark';
}) {
  const { data, refetch } = useAffiliate();
  const mine = data.find((row) => row.programId === programId);
  if (mine?.status !== 'active' && mine?.status !== 'paused') return null;
  const where = mine.payoutDestination;
  const heldUntil = payoutDestinationHeldUntil(mine);
  return (
    <section
      data-join-payout
      data-lv={look}
      aria-labelledby="how-paid"
      className="bg-lv-surface text-lv-text border-lv-line font-app flex min-w-0 flex-col gap-4 rounded-lg border p-4"
    >
      <h2 id="how-paid" className="m-0 text-lg font-semibold">
        {WORDS.title}
      </h2>
      {where?.problem ? (
        <Banner tone="warn" title={WORDS.cameBack}>
          <span dir="auto">{where.problem}</span>
        </Banner>
      ) : null}
      {where?.pending ? (
        <Banner title={WORDS.confirm}>
          {WORDS.confirmSent(where.pending.sentTo)}
        </Banner>
      ) : null}
      <ByPayPal
        key={`${where?.paypalEmail} ${where?.pending?.paypalEmail}`}
        fan={mine}
        onChanged={() => void refetch()}
      />
      {heldUntil ? (
        <p className="text-app-small text-lv-text-3 m-0">
          {WORDS.heldUntil(
            new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(
              heldUntil
            )
          )}
        </p>
      ) : null}
    </section>
  );
}

/** Their PayPal address, typed twice as nobody can take a payment back. */
function ByPayPal({
  fan,
  onChanged,
}: {
  fan: AffiliateView;
  onChanged: () => void;
}) {
  const saved =
    fan.payoutMethod === 'paypal'
      ? (fan.payoutDestination?.paypalEmail ?? null)
      : null;
  const { save, pending, error, problems } = useAffiliatePayoutMethod();
  /** Typed, and used once they open the link Buildbase emailed. */
  const waiting = fan.payoutDestination?.pending?.paypalEmail ?? null;
  const [open, setOpen] = useState(!saved && !waiting);
  const [email, setEmail] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const wrong = (path: string) => problems.some((one) => one.path === path);

  if (!open || done)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-app-body m-0 min-w-0 break-words">
          {saved
            ? WORDS.paypal.goesTo(saved)
            : waiting
              ? WORDS.paypal.waiting(waiting)
              : WORDS.paypal.saved}
        </p>
        <Button
          onClick={() => {
            setDone(false);
            setOpen(true);
          }}
        >
          {WORDS.paypal.change}
        </Button>
      </div>
    );
  return (
    <form
      noValidate
      className="flex min-w-0 flex-col gap-4"
      onSubmit={async (event: FormEvent) => {
        event.preventDefault();
        const next = await save(fan._id, {
          method: 'paypal',
          paypalEmail: email.trim(),
          paypalEmailConfirm: again.trim(),
        });
        if (!next) return;
        setDone(true);
        onChanged();
      }}
    >
      {saved || waiting ? null : (
        <p className="text-app-body m-0">{WORDS.paypal.lead}</p>
      )}
      <TextField
        label={WORDS.paypal.email}
        type="email"
        autoComplete="email"
        value={email}
        error={wrong('paypalEmail') ? WORDS.paypal.emailProblem : undefined}
        onChange={(event) => setEmail(event.target.value)}
      />
      <TextField
        label={WORDS.paypal.again}
        type="email"
        autoComplete="off"
        value={again}
        error={
          wrong('paypalEmailConfirm') ? WORDS.paypal.againProblem : undefined
        }
        onChange={(event) => setAgain(event.target.value)}
      />
      {error && !wrong('paypalEmail') && !wrong('paypalEmailConfirm') ? (
        <p role="alert" dir="auto" className="text-lv-danger m-0">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" look="primary" loading={pending}>
          {WORDS.paypal.save}
        </Button>
      </div>
    </form>
  );
}
