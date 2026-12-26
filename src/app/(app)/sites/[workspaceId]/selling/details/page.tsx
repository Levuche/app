import type { Metadata } from 'next';
import { siteStore } from '@/lib/db';
import { emailFirst, savePageHref } from '@/lib/guest';
import { readSellerDetails } from '@/lib/seller-contact';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { otherName } from '@/lib/selling/order';
import { database, getSite } from '@/lib/sites';
import { sellerDetailsFor } from '../load';
import { SellingFrame, sellingScreen } from '../screen';
import { SellerContactForm } from '../seller-contact';
import { SellerInvoiceDetails } from '../seller-invoicing';

const AREA = CREATOR_SELLING_WORDS.area;
const CONTACT = CREATOR_SELLING_WORDS.sellerContact;
const WHO = CREATOR_SELLING_WORDS.startSelling.steps.contact.who;
const INVOICING = CREATOR_SELLING_WORDS.sellerInvoicing;
const heading =
  'font-app-display text-app-heading text-lv-text m-0 font-semibold';
const lead = 'text-lv-text-2 m-0';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `${AREA.screens.details.name}: ${site.name}` };
}

/**
 * Selling > Seller details (#1065): the email and address buyers see at
 * checkout and on their order page, who sells by law (#1554), and the
 * invoice details Buildbase prints on buyers' invoices (#799). Open before the page can sell, since
 * Publish asks for the contact (seller-contact-missing). Changing either
 * is `sell`'s.
 */
export default async function SellerDetails({ params }: Props) {
  const { workspaceId } = await params;
  const { access, start } = await sellingScreen(workspaceId, {
    needsSale: false,
  });
  const canManage = access.allows('sell');
  // A guest gives an email before buyers see one to write to (#1275).
  const saveFirst = emailFirst(access, 'sell')
    ? savePageHref(workspaceId)
    : null;
  // Buildbase keeps invoice details on the seller, which only exists once
  // payments are set up: before that its form could only answer "You have
  // not started selling yet." Null `start` (Buildbase didn't answer) still
  // shows the form, which offers Retry.
  const beforePayments = Boolean(start && !start.facts.canSell);
  const form = await sellerDetailsFor(
    workspaceId,
    readSellerDetails(
      await siteStore(await database(), { workspaceId }).legal(access.site.id)
    ),
    start?.who
  );
  const { details } = form;
  // Asked while Buildbase keeps who sold on each order (#1554).
  const askedAs = start?.who.asked
    ? (start.who.shownAs ?? access.site.name)
    : null;
  return (
    <SellingFrame tab="details" wide={false}>
      <section
        aria-labelledby="seller-contact-title"
        className="flex flex-col gap-3"
      >
        <h3 id="seller-contact-title" className={heading}>
          {CONTACT.title}
        </h3>
        <p className={lead}>{askedAs ? WHO.body : CONTACT.lead}</p>
        <SellerContactForm
          workspaceId={workspaceId}
          canManage={canManage}
          saveFirst={saveFirst}
          askedAs={askedAs}
          {...form}
        />
        {askedAs && details.legalName ? (
          <p className={`${lead} [overflow-wrap:anywhere]`} data-seller-sold-by>
            {CONTACT.soldBy(askedAs, otherName(askedAs, details.legalName))}{' '}
            {CONTACT.keepsName}
          </p>
        ) : null}
      </section>
      <section
        aria-labelledby="seller-invoicing-title"
        className="flex flex-col gap-3"
        data-seller-invoicing-section
      >
        <h3 id="seller-invoicing-title" className={heading}>
          {INVOICING.title}
        </h3>
        <p className={lead}>{INVOICING.lead}</p>
        {beforePayments ? (
          <p className={lead} data-seller-invoicing-not-yet>
            {INVOICING.notYet}
          </p>
        ) : (
          <>
            {!canManage ? (
              <p className={lead} data-seller-invoicing-read-only>
                {INVOICING.readOnly}
              </p>
            ) : null}
            <SellerInvoiceDetails
              // Who sells, saved above, is on the invoice too: read again.
              key={askedAs ? `${details.legalName}\n${details.address}` : ''}
              workspaceId={workspaceId}
              canManage={canManage && !saveFirst}
            />
          </>
        )}
      </section>
    </SellingFrame>
  );
}
