'use client';

import {
  type AffiliateView,
  affiliateErrorMessage,
  connectAppearanceFromTheme,
  mountConnectComponent,
  payoutDestinationHeldUntil,
  useAffiliate,
  useAffiliatePayoutMethod,
  useAffiliateProgram,
  useAffiliatesApi,
  useTranslation,
} from '@buildbase/sdk/react';
import { loadConnectAndInitialize } from '@stripe/connect-js/pure';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import { SelectField, TextField } from '@/components/app-ui/field';
import {
  countryChoice,
  ELSEWHERE,
  type FanPayoutMethod,
  fanPayoutMethods,
  firstPayoutMethod,
  STRIPE_PAYS_IN,
} from '@/lib/selling/fan-payout';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';
import { countryName } from '@/lib/stats-words';

const WORDS = FAN_AFFILIATE_WORDS.payout;

/**
 * How a fan is paid: Stripe or PayPal, by the ways the program offers.
 * Buildbase keeps the choice and checks it; Stripe draws its own forms.
 * It stands on the app's own surface, whatever the page looks like.
 */
export function HowPaid({
  programId,
  country,
}: {
  programId: string;
  /** Where they seem to be, to start with. */
  country: string | null;
}) {
  const { data, refetch } = useAffiliate();
  const program = useAffiliateProgram(programId);
  const mine = data.find((row) => row.programId === programId);
  if (
    (mine?.status !== 'active' && mine?.status !== 'paused') ||
    (program.loading && !program.data)
  )
    return null;
  return (
    <section
      data-join-payout
      aria-labelledby="how-paid"
      className="bg-lv-surface text-lv-text border-lv-line font-app flex min-w-0 flex-col gap-4 rounded-lg border p-4"
    >
      <h2 id="how-paid" className="m-0 text-lg font-semibold">
        {WORDS.title}
      </h2>
      <Ways
        fan={mine}
        methods={fanPayoutMethods(program.data?.payoutMethods)}
        country={country}
        onChanged={() => void refetch()}
      />
    </section>
  );
}

function Ways({
  fan,
  methods,
  country,
  onChanged,
}: {
  fan: AffiliateView;
  methods: FanPayoutMethod[];
  country: string | null;
  onChanged: () => void;
}) {
  const name = useId();
  const [way, setWay] = useState(() =>
    firstPayoutMethod(methods, fan.payoutMethod, country)
  );
  const where = fan.payoutDestination;
  const heldUntil = payoutDestinationHeldUntil(fan);
  return (
    <>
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
      {methods.length > 1 ? (
        <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
          <legend className="text-app-label text-lv-text mb-2 p-0">
            {WORDS.pick}
          </legend>
          {methods.map((one) => (
            <Radio
              key={one}
              name={name}
              value={one}
              label={WORDS.ways[one]}
              hint={WORDS.wayHints[one]}
              checked={way === one}
              onChange={() => setWay(one)}
            />
          ))}
        </fieldset>
      ) : null}
      {way === 'paypal' ? (
        <ByPayPal key={where?.paypalEmail} fan={fan} onChanged={onChanged} />
      ) : (
        <ByStripe
          fan={fan}
          chosen={(fan.payoutMethod ?? methods[0]) === 'transfer'}
          country={country}
          onPayPal={
            methods.includes('paypal') ? () => setWay('paypal') : undefined
          }
          onChanged={onChanged}
        />
      )}
      {heldUntil ? (
        <p className="text-app-small text-lv-text-3 m-0">
          {WORDS.heldUntil(
            new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }).format(
              heldUntil
            )
          )}
        </p>
      ) : null}
    </>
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
  const [open, setOpen] = useState(!saved);
  const [email, setEmail] = useState('');
  const [again, setAgain] = useState('');
  const [done, setDone] = useState(false);
  const wrong = (path: string) => problems.some((one) => one.path === path);

  if (!open || done)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-app-body m-0 min-w-0 break-words">
          {saved ? WORDS.paypal.goesTo(saved) : WORDS.paypal.saved}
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

/** Their own Stripe account: a country, then Stripe's own forms in place. */
function ByStripe({
  fan,
  chosen,
  country: near,
  onPayPal,
  onChanged,
}: {
  fan: AffiliateView;
  /** Payouts already go this way; another way is saved otherwise. */
  chosen: boolean;
  country: string | null;
  /** Shows PayPal instead, where the program offers it. */
  onPayPal?: () => void;
  onChanged: () => void;
}) {
  const { t, locale } = useTranslation();
  const api = useAffiliatesApi();
  const method = useAffiliatePayoutMethod();
  const status = fan.payoutAccount.status;
  const [country, setCountry] = useState(() => countryChoice(near));
  const [started, setStarted] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const changed = useRef(onChanged);
  useEffect(() => {
    changed.current = onChanged;
  }, [onChanged]);

  useEffect(() => {
    if (!started) return;
    return mountConnectComponent({
      loadConnectAndInitialize,
      fetchSession: async () => ({
        ...(await api.payoutAccountSession(started)),
        denied: [],
      }),
      component: 'account-onboarding',
      configure: (element) => {
        element.setOnExit?.(() => {
          void api
            .syncPayoutAccount()
            .catch(() => undefined)
            .finally(() => {
              setStarted(null);
              changed.current();
            });
        });
        element.setOnLoadError?.(() => {
          setStarted(null);
          setFailed(WORDS.stripe.failed);
        });
      },
      appearance: connectAppearanceFromTheme(host.current),
      locale,
      element: () => host.current,
      onError: (error) => {
        setStarted(null);
        setFailed(
          affiliateErrorMessage(error, 'affiliates.errors.payoutSetup', t)
        );
      },
    });
    // `t` is read at the time of a failure, never a reason to start again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, api, locale]);

  const elsewhere = status === 'none' && country === ELSEWHERE;
  const ready = status === 'active' && chosen;
  const start = async (event: FormEvent) => {
    event.preventDefault();
    if (status === 'none' && !country) {
      setMissing(true);
      return;
    }
    setFailed(null);
    if (!chosen) {
      if (!(await method.save(fan._id, { method: 'transfer' }))) return;
      onChanged();
      if (status === 'active') return;
    }
    // An account that's there keeps its own country, whatever is sent.
    setStarted(status === 'none' ? country : 'US');
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {started ? null : (
        <form
          noValidate
          onSubmit={(event) => void start(event)}
          className="flex min-w-0 flex-col gap-4"
        >
          {status === 'none' ? (
            <SelectField
              label={WORDS.stripe.country}
              hint={WORDS.stripe.countryHint}
              error={
                missing
                  ? WORDS.stripe.countryMissing
                  : elsewhere
                    ? onPayPal
                      ? WORDS.stripe.elsewhere
                      : WORDS.stripe.elsewhereOnly
                    : undefined
              }
              value={country}
              onChange={(event) => {
                setMissing(false);
                setCountry(event.target.value);
              }}
            >
              <option value="" disabled>
                {WORDS.stripe.countryPick}
              </option>
              {STRIPE_PAYS_IN.map((code) => ({
                code,
                name: countryName(code),
              }))
                .sort((a, b) => a.name.localeCompare(b.name, 'en'))
                .map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              <option value={ELSEWHERE}>{WORDS.stripe.another}</option>
            </SelectField>
          ) : (
            <p role="status" className="text-app-body m-0">
              {status === 'active' && !chosen
                ? WORDS.stripe.ready
                : WORDS.stripe.status[status]}
            </p>
          )}
          {failed || method.error ? (
            <p role="alert" dir="auto" className="text-lv-danger m-0">
              {failed ?? method.error}
            </p>
          ) : null}
          <div>
            {elsewhere ? (
              onPayPal ? (
                <Button look="primary" onClick={onPayPal}>
                  {WORDS.stripe.usePayPal}
                </Button>
              ) : null
            ) : (
              <Button
                type="submit"
                look={ready || status === 'in_review' ? 'secondary' : 'primary'}
                loading={method.pending}
              >
                {status === 'active' && !chosen
                  ? WORDS.stripe.use
                  : WORDS.stripe.open[status]}
              </Button>
            )}
          </div>
        </form>
      )}
      {/* Buildbase's root, for the colours Stripe's forms are given. */}
      <div
        ref={host}
        hidden={!started}
        className="saas-os-ui min-w-0 bg-transparent"
      />
    </div>
  );
}
