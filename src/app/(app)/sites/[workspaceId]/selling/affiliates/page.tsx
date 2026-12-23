import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink } from '@/components/app-ui/button';
import { affiliateTermsFor } from './terms';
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
      <SellingFrame tab="affiliates">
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
      <SellingFrame tab="affiliates">
        <section
          data-owner-affiliates-terms={terms}
          className="border-lv-line rounded-app-lg p-card flex max-w-180 flex-col items-start gap-3 border"
        >
          <p className="m-0">{AREA.affiliates.terms[terms]}</p>
          {terms === 'to-agree' && access.allows('connectPayouts') ? (
            <ButtonLink look="primary" href={`/sites/${workspaceId}`}>
              {AREA.affiliates.terms.button}
            </ButtonLink>
          ) : null}
        </section>
      </SellingFrame>
    );
  return (
    <SellingFrame tab="affiliates">
      <OwnerAffiliates
        workspaceId={workspaceId}
        canManage={access.allows('sell')}
        appUrl={appUrl}
      />
    </SellingFrame>
  );
}
