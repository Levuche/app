import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink } from '@/components/app-ui/button';
import { Card } from '@/components/app-ui/card';
import { EmptyState } from '@/components/app-ui/empty-state';
import { affiliateTermsFor } from './terms';
import { emailFirst } from '@/lib/guest';
import { siteAddress } from '@/lib/handle';
import { PROGRAM_PATH } from '@/lib/selling/affiliate-page';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { appUrl } from '@/lib/site';
import { getSite } from '@/lib/sites';
import { SellingFrame, SetupPending, sellingScreen } from '../screen';
import { OwnerAffiliates } from './owner-affiliates';

const AREA = CREATOR_SELLING_WORDS.area;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.affiliates.name}: ${site.name}` };
}

/**
 * Selling > Affiliates (app#1022): the page's own affiliate programs, run
 * by its workspace in Buildbase, and the links fans join them with. Those
 * who see sales see it; the owner and admins who sell change it (`sell`).
 * Buildbase checks the person and the limits Levuche set on every save, so
 * nothing here decides what a program may pay. The page's owner first agrees
 * to the Seller terms version with the section on it (affiliate-terms.ts). While page owners' programs
 * are switched off, the address leads to Selling.
 */
export default async function SellingAffiliates({ params }: Props) {
  const { workspaceId } = await params;
  if (!ownerAffiliatesOn(process.env))
    redirect(sellingTabPath(workspaceId, 'overview'));
  const { access, start, pending } = await sellingScreen(workspaceId);
  if (pending && start)
    return (
      <SellingFrame tab="affiliates" workspaceId={workspaceId} start={start}>
        <SetupPending
          workspaceId={workspaceId}
          tab="affiliates"
          start={start}
        />
      </SellingFrame>
    );
  const terms = await affiliateTermsFor(access.site);
  if (terms !== 'agreed')
    return (
      <SellingFrame tab="affiliates" workspaceId={workspaceId} start={start}>
        <Card data-owner-affiliates-terms={terms}>
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={AREA.affiliates.terms.title[terms]}
            className="py-10"
            actions={
              terms === 'to-agree' && access.allows('connectPayouts') ? (
                <ButtonLink look="primary" href={`/sites/${workspaceId}`}>
                  {AREA.affiliates.terms.button}
                </ButtonLink>
              ) : null
            }
          >
            <p className="m-0">{AREA.affiliates.terms[terms]}</p>
          </EmptyState>
        </Card>
      </SellingFrame>
    );
  return (
    <SellingFrame tab="affiliates" workspaceId={workspaceId} start={start}>
      <OwnerAffiliates
        workspaceId={workspaceId}
        // A guest gives an email first (#1275).
        canManage={access.allows('sell') && !emailFirst(access, 'sell')}
        appUrl={appUrl}
        pageUrl={`https://${siteAddress(access.site.handle)}/${PROGRAM_PATH}`}
        live={access.site.status === 'live'}
      />
    </SellingFrame>
  );
}
