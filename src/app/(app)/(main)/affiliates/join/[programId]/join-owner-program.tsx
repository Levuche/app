'use client';

import {
  AffiliateJoin,
  AffiliatePayoutSetup,
  useAffiliate,
  useAffiliateProgram,
} from '@buildbase/sdk/react';
import { FAN_AFFILIATE_WORDS } from '@/lib/selling-copy';

/**
 * A page owner's program for one fan (app#1023): Buildbase's own card, with
 * what it pays and a Join button, then their link to the page once joined.
 * Active fans choose how they're paid under it, by the methods the program
 * offers.
 */
export function JoinOwnerProgram({
  programId,
  pageUrl,
}: {
  programId: string;
  /** The page their link opens. */
  pageUrl: string;
}) {
  const { data, refetch } = useAffiliate();
  const program = useAffiliateProgram(programId);
  const mine = data.find((row) => row.programId === programId);
  return (
    <div className="flex flex-col gap-6" data-join-program>
      <AffiliateJoin
        programId={programId}
        linkUrl={pageUrl}
        chooseCode
        onJoined={() => void refetch()}
      />
      {mine?.status === 'active' && program.data ? (
        <section className="flex flex-col gap-3" data-join-payout>
          <h2 className="text-app-heading text-lv-text m-0 font-semibold">
            {FAN_AFFILIATE_WORDS.paid}
          </h2>
          <AffiliatePayoutSetup
            affiliate={mine}
            methods={program.data.payoutMethods}
            onSaved={() => void refetch()}
          />
        </section>
      ) : null}
      <p className="text-lv-text-2 text-app-small m-0">
        {FAN_AFFILIATE_WORDS.tell}
      </p>
    </div>
  );
}
