import { type BuyAmount, BuySummary, type SiteTheme } from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import { CheckoutContact } from '@/components/seller-contact-lines';
import type { SellerContact } from '@/lib/seller-contact';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { TIP_MESSAGE_MAX } from '@/lib/selling/tips';

/** What a buyer can't do, beyond the states every buy page has (#190). */
export type BuyViewNote = keyof typeof BUYER_SELLING_WORDS.buyNote;

type BuyViewState =
  'open' | 'sold-out' | 'not-on-sale' | 'not-taking-orders' | 'busy';

const isNote = (state: string): state is BuyViewNote =>
  Object.hasOwn(BUYER_SELLING_WORDS.buyNote, state);

/**
 * The checkout summary at `/buy/<section id>` on a creator's page (#190),
 * in the page's look: @levuche/ui's BuySummary in one column, with the
 * page's footer. For pay what you want, ui's amount box takes the price
 * line's place. The seller's email and address, when the page has them,
 * are in the small print above Levuche's own line. A tip (#361) asks for
 * "Your tip" and offers an optional private message for the creator
 * (`q.message`, up to TIP_MESSAGE_MAX characters). A plain form that posts back to the same address; the
 * sites Worker checks it and sends the buyer on to pay. When the product
 * can't be bought, the form isn't drawn and the page says why.
 */
export function BuyView({
  state: given,
  title,
  detail,
  image,
  price,
  amount,
  seller,
  contact,
  refundText,
  termsHref,
  refundHref,
  privacyHref,
  action,
  values,
  invalid,
  tip = false,
  home,
  theme,
  footer,
}: {
  /** A note (not sold here, your own product) reads as not on sale, in its own words. */
  state: BuyViewState | BuyViewNote;
  title: string;
  detail?: string | null;
  image?: string | null;
  /** As it will be charged, written by the app. */
  price?: string | null;
  /** Pay what you want: the box the buyer types their price in (#357). */
  amount?: BuyAmount;
  seller: string;
  /** How buyers reach the seller (readSellerContact), when the page has it. */
  contact?: SellerContact | null;
  refundText?: string;
  termsHref?: string;
  refundHref?: string;
  privacyHref?: string;
  /** The form's address, a path on this site such as "/buy/b1". */
  action: string;
  values?: { name?: string; email?: string; message?: string };
  invalid?: {
    name?: boolean;
    email?: boolean;
    amount?: 'not-an-amount' | 'too-low' | 'too-high';
    /** A tip's message past TIP_MESSAGE_MAX characters. */
    message?: boolean;
  };
  /** A tip (#361): "Your tip" and the optional message box. */
  tip?: boolean;
  /** The creator's page, for Back to the page. */
  home: string;
  theme?: SiteTheme;
  footer?: ReactNode;
}) {
  const note = isNote(given) ? given : null;
  const state: BuyViewState = note ? 'not-on-sale' : (given as BuyViewState);
  const message = BUYER_SELLING_WORDS.checkout.message;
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
              amount={state === 'open' ? amount : undefined}
              seller={seller}
              termsHref={termsHref}
              refundHref={refundHref}
              privacyHref={privacyHref}
              refundText={refundText || undefined}
              state={state}
              action={action}
              values={{
                name: values?.name,
                email: values?.email,
                ...(tip && values?.message
                  ? { answers: { message: values.message } }
                  : {}),
              }}
              invalid={{
                name: invalid?.name,
                email: invalid?.email,
                amount: invalid?.amount,
                ...(tip && invalid?.message
                  ? { answers: { message: true } }
                  : {}),
              }}
              questions={
                tip && state === 'open'
                  ? [
                      {
                        key: 'message',
                        label: message.label,
                        help: message.help(seller),
                        kind: 'longText',
                        maxLength: TIP_MESSAGE_MAX,
                      },
                    ]
                  : undefined
              }
              detailLabels={
                tip
                  ? {
                      questions: message.legend(seller),
                      answerError: message.tooLong(String(TIP_MESSAGE_MAX)),
                    }
                  : undefined
              }
              backHref={home}
              retryHref={action}
              smallPrint={
                <span className="flex flex-col gap-2">
                  {contact ? (
                    <CheckoutContact seller={seller} contact={contact} />
                  ) : null}
                  <span>
                    {BUYER_SELLING_WORDS.checkout.hosted(seller).line}
                  </span>
                </span>
              }
              labels={{
                ...(note
                  ? { notOnSale: BUYER_SELLING_WORDS.buyNote[note] }
                  : {}),
                ...(tip
                  ? { amount: BUYER_SELLING_WORDS.checkout.tipAmount }
                  : {}),
              }}
            />
          ),
        },
      ]}
    />
  );
}
