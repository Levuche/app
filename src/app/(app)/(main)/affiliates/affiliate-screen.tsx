'use client';

import {
  AffiliateDashboard,
  AffiliateJoin,
  useAffiliate,
} from '@buildbase/sdk/react';

/**
 * The signed-in person in the Levuche affiliate program (#571): Buildbase's
 * own join card until they've joined, then their dashboard (link and code,
 * earnings, payouts and how they're paid). Their link points at levuche.com,
 * which keeps the code and passes it on to the app at sign-up.
 */
export function AffiliateScreen({
  programId,
  linkUrl,
}: {
  programId: string;
  linkUrl: string;
}) {
  const { data, loading, refetch } = useAffiliate();
  const joined = data.some((row) => row.programId === programId);

  if (loading && data.length === 0)
    return (
      <p className="text-lv-text-2 m-0" data-affiliate-loading>
        Loading…
      </p>
    );
  if (!joined)
    return (
      <div data-affiliate-join>
        <AffiliateJoin
          programId={programId}
          linkUrl={linkUrl}
          chooseCode
          onJoined={() => void refetch()}
        />
      </div>
    );
  return (
    <div data-affiliate-dashboard>
      <AffiliateDashboard linkUrl={linkUrl} title={null} description={null} />
    </div>
  );
}
