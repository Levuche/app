import { BuySummary, type SiteTheme } from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';

/** What a buyer can't do, beyond the states every buy page has (#190). */
export type BuyViewNote = keyof typeof BUYER_SELLING_WORDS.buyNote;

/**
 * The checkout summary at `/buy/<section id>` on a creator's page (#190),
 * in the page's look: @levuche/ui's BuySummary in one column, with the
 * page's footer. A plain form that posts back to the same address; the
 * sites Worker checks it and sends the buyer on to pay. When the product
 * can't be bought, the form isn't drawn and the page says why.
 */
export function BuyView({
  state,
  note,
  title,
  detail,
  image,
  price,
  seller,
  refundText,
  termsHref,
  refundHref,
  privacyHref,
  action,
  values,
  invalid,
  home,
  theme,
  footer,
}: {
  state: 'open' | 'sold-out' | 'not-on-sale' | 'not-taking-orders' | 'busy';
  /** Said in place of "Not on sale right now". */
  note?: BuyViewNote | null;
  title: string;
  detail?: string | null;
  image?: string | null;
  /** As it will be charged, written by the app. */
  price?: string | null;
  seller: string;
  refundText?: string;
  termsHref?: string;
  refundHref?: string;
  privacyHref?: string;
  /** The form's address, a path on this site such as "/buy/b1". */
  action: string;
  values?: { name?: string; email?: string };
  invalid?: { name?: boolean; email?: boolean };
  /** The creator's page, for Back to the page. */
  home: string;
  theme?: SiteTheme;
  footer?: ReactNode;
}) {
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      footer={footer}
      blocks={[
        {
          id: 'buy',
          kind: 'band',
          children: (
            <BuySummary
              title={title}
              detail={detail ?? undefined}
              image={image ?? undefined}
              price={price ?? undefined}
              seller={seller}
              termsHref={termsHref}
              refundHref={refundHref}
              privacyHref={privacyHref}
              refundText={refundText || undefined}
              state={state}
              action={action}
              values={values}
              invalid={invalid}
              backHref={home}
              retryHref={action}
              smallPrint={BUYER_SELLING_WORDS.checkout.hosted(seller).line}
              labels={
                note ? { notOnSale: BUYER_SELLING_WORDS.buyNote[note] } : {}
              }
            />
          ),
        },
      ]}
    />
  );
}
