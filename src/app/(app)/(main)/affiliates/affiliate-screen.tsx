'use client';

import {
  AffiliateDashboard,
  AffiliateJoin,
  useAffiliate,
} from '@buildbase/sdk/react';
import { useTracking } from '@buildbase/sdk/tracking';
import { affiliateJoined } from './actions';

const note = 'text-lv-text-2 text-app-small m-0';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * The signed-in person in the Levuche affiliate program (#571): Buildbase's
 * own join card until they've joined, then their dashboard (link and code,
 * earnings, payouts and how they're paid). Their link points at levuche.com,
 * which keeps the code and passes it on to the app at sign-up.
 *
 * Under the join card, a line says that joining means agreeing to the
 * affiliate terms, with a link to them (website#306): the terms say "By
 * joining you agree to them", and Buildbase's join card doesn't show them.
 *
 * Joining fires `lead` (source `affiliate_form`), which the ad tags attached
 * in the Buildbase console send as Meta's Lead (docs/DEPLOY.md, "Meta ads"),
 * after the visitor's yes to marketing cookies.
 */
export function AffiliateScreen({
  programId,
  linkUrl,
  termsUrl,
}: {
  programId: string;
  linkUrl: string;
  /** levuche.com's affiliate terms. */
  termsUrl: string;
}) {
  const { data, loading, refetch } = useAffiliate();
  const { track } = useTracking();
  const joined = data.some((row) => row.programId === programId);

  if (loading && data.length === 0)
    return (
      <p className="text-lv-text-2 m-0" data-affiliate-loading>
        Loading…
      </p>
    );
  if (!joined)
    return (
      <div data-affiliate-join className="flex flex-col gap-3">
        <AffiliateJoin
          programId={programId}
          linkUrl={linkUrl}
          chooseCode
          onJoined={() => {
            try {
              track('lead', { source: 'affiliate_form' });
            } catch {
              // Tracking must never stop the join.
            }
            void refetch();
            // Their code on their own pages' badges, read by the server
            // from Buildbase: nothing is sent from here.
            void affiliateJoined().catch(() => {});
          }}
        />
        <p data-affiliate-terms className={note}>
          By joining, you agree to the{' '}
          <a href={termsUrl} target="_blank" rel="noopener" className={link}>
            Affiliate terms
          </a>
          .
        </p>
      </div>
    );
  return (
    <div data-affiliate-dashboard>
      <AffiliateDashboard linkUrl={linkUrl} title={null} description={null} />
    </div>
  );
}
