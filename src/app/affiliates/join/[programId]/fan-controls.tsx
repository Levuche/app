'use client';

import {
  AffiliatePayoutSetup,
  useAffiliate,
  useAffiliateProgram,
  useSaaSAuth,
} from '@buildbase/sdk/react';
import { siteButtonClasses } from '@levuche/ui';
import { useState } from 'react';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

const JOIN = FAN_AFFILIATE_WORDS.join;
const JOINED = FAN_AFFILIATE_WORDS.joined;

/** Copies the fan's own link, and says so in words a screen reader hears. */
export function CopyLink({ link }: { link: string }) {
  const [said, setSaid] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className={siteButtonClasses()}
        onClick={() =>
          navigator.clipboard.writeText(link).then(
            () => setSaid(JOINED.copied),
            () => setSaid(JOINED.byHand)
          )
        }
      >
        {JOINED.copy}
      </button>
      <span role="status" className="text-site-text-2 text-sm">
        {said}
      </span>
    </div>
  );
}

/** Who is signed in here, and a way to come back as someone else. */
export function OtherEmail({ email }: { email: string }) {
  const { signOut } = useSaaSAuth();
  const [busy, setBusy] = useState(false);
  return (
    <p
      data-join-as
      className="text-site-text-2 m-0 flex flex-wrap items-center gap-x-2 text-sm"
    >
      {email ? <span className="break-all">{JOIN.as(email)}</span> : null}
      <button
        type="button"
        disabled={busy}
        className="text-site-link min-h-control cursor-pointer border-0 bg-transparent p-0 font-semibold underline underline-offset-2"
        onClick={async () => {
          setBusy(true);
          // Loads the page again either way: it asks the server who's here.
          await Promise.resolve(signOut()).catch(() => undefined);
          window.location.assign(window.location.pathname);
        }}
      >
        {JOIN.other}
      </button>
    </p>
  );
}

/**
 * How a fan is paid: Buildbase's own set-up, by the methods the program
 * offers, or the account payouts go to when the program closed and no
 * longer says, as what they earned is still paid. It draws in the app's colours, so it stands on the app's
 * own surface whatever the page looks like.
 */
export function HowPaid({
  programId,
  country,
}: {
  programId: string;
  /** Where they seem to be, to start the account's country with. */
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
      className="bg-lv-surface text-lv-text border-lv-line font-app flex flex-col gap-3 rounded-lg border p-4"
    >
      <h2 className="m-0 text-lg font-semibold">{FAN_AFFILIATE_WORDS.paid}</h2>
      {/* The SDK leaves this part without its own root, and its button and
          boxes take their look from it. */}
      <div className="saas-os-ui bg-transparent">
        <AffiliatePayoutSetup
          affiliate={mine}
          methods={program.data?.payoutMethods}
          defaultCountry={country ?? undefined}
          onSaved={() => void refetch()}
        />
      </div>
    </section>
  );
}
