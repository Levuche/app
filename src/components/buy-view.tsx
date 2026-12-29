import {
  type BuyAmount,
  BuySummary,
  BuyTimes,
  OrderSummary,
  SiteHeading,
  SiteLink,
  SiteText,
  type SiteTheme,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { BuyCode } from '@/components/buy-code';
import { CreatorPage } from '@/components/creator-page';
import { CheckoutContact } from '@/components/seller-contact-lines';
import type { SellerContact } from '@/lib/seller-contact';
import { REMINDER_FIELD } from '@/lib/selling/buyer-news';
import { BUYER_SELLING_WORDS } from '@/lib/selling-copy';
import { CODE_FIELD, type CodeBox, codeIn } from '@/lib/selling/codes';
import type {
  ServiceInvalid,
  ServiceSummary,
  ServiceValues,
} from '@/lib/selling/service-buy';
import { NONCE_FIELD } from '@/lib/selling/buy-nonce';
import { NEWS_FIELD } from '@/lib/selling/buyer-news';
import {
  type MembershipInvalid,
  type MembershipSummary,
  NO_TRIAL_FIELD,
  SEEN_FIELD,
} from '@/lib/selling/membership-buy';
import { ANSWERS_KEPT_DAYS } from '@/lib/selling/service-progress';
import { seenHref, type ShipView } from '@/lib/selling/ship-buy';
import { allZones, lengthWords } from '@/lib/selling/calls';
import { type CallView, timesHref } from '@/lib/selling/times';
import { refIn } from '@/lib/sharing';
import { TIP_MESSAGE_MAX } from '@/lib/selling/tips';

/** What a buyer can't do, beyond the states every buy page has (#190). */
export type BuyViewNote = keyof typeof BUYER_SELLING_WORDS.buyNote;

type BuyViewState =
  | 'open'
  | 'sold-out'
  | 'not-on-sale'
  | 'not-taking-orders'
  | 'busy'
  | 'payments-open'
  | 'no-times';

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
 *
 * A Free download's claim page (#365) is the same page in ui's claim mode:
 * no price, "Get it free", and a hidden field a person never fills. After
 * a claim, `check-email` says the link went to the email given (OrderSummary),
 * without the address, the order or its token.
 *
 * A call (#370) first shows its free times (ui's BuyTimes), every one a
 * link back to this page, then the same form with the time picked.
 */
export function BuyView({
  state: given,
  claim,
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
  retry,
  nonce,
  values,
  invalid,
  tip = false,
  ship: shipping,
  shippingHref,
  call,
  news = false,
  remind = false,
  code,
  service,
  membership,
  home,
  theme,
  footer,
}: {
  /** A note (not sold here, your own product) reads as not on sale, in its own words. */
  state: BuyViewState | BuyViewNote | 'check-email';
  /** A free claim (#365): the hidden field's name. */
  claim?: { honeypot: string };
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
  /** Try again's address when busy, if not the form's own. */
  retry?: string;
  /** The form's own mark (buy-nonce.ts): one press, one order. */
  nonce?: string;
  values?: {
    name?: string;
    email?: string;
    message?: string;
    service?: ServiceValues;
    /** They ticked the box for the seller's emails. */
    news?: true;
    /** They ticked the box for one reminder. */
    remind?: true;
  };
  invalid?: {
    name?: boolean;
    email?: boolean;
    amount?: 'not-an-amount' | 'too-low' | 'too-high';
    /** A tip's message past TIP_MESSAGE_MAX characters. */
    message?: boolean;
    /** A group session's places, more than the time has left. */
    places?: boolean;
    service?: ServiceInvalid;
    membership?: MembershipInvalid;
  };
  /** A call (#370): its free times, or the time picked. */
  call?: CallView;
  /**
   * Custom work (#395): its packages, deposit, delivery time and the
   * creator's questions.
   */
  service?: ServiceSummary;
  /** A membership (#382): its plans, how it renews and the box. */
  membership?: MembershipSummary;
  /** A tip (#361): "Your tip" and the optional message box. */
  tip?: boolean;
  /**
   * Something shipped (#400): its options, how many, the country and what
   * shipping costs, from shipView. Its price is `ship.priceLine`.
   */
  ship?: ShipView;
  /** The seller's Shipping and returns policy. */
  shippingHref?: string;
  /** Ask, with an unticked box, whether the seller may email them (#279). */
  news?: boolean;
  /**
   * Offer one reminder if they don't finish paying (#279), with a box of its
   * own under the news one, unticked too.
   */
  remind?: boolean;
  /** Ask for a discount code (#263), and say what the one typed does. */
  code?: CodeBox;
  /** The creator's page, for Back to the page. */
  home: string;
  theme?: SiteTheme;
  footer?: ReactNode;
}) {
  if (given === 'check-email')
    return (
      <CreatorPage
        frame="column"
        theme={theme}
        footer={footer}
        blocks={[
          {
            id: 'claimed',
            kind: 'band',
            children: (
              <OrderSummary
                title={title}
                image={image ?? undefined}
                seller={seller}
                state="check-email"
                backHref={home}
              />
            ),
          },
        ]}
      />
    );
  const note = isNote(given) ? given : null;
  const state: BuyViewState = note ? 'not-on-sale' : (given as BuyViewState);
  const open = BUYER_SELLING_WORDS.buyState['payments-open'];
  const message = BUYER_SELLING_WORDS.checkout.message;
  const ship = state === 'open' ? shipping : undefined;
  const rules = call
    ? BUYER_SELLING_WORDS.call.rules(call, seller, Boolean(claim))
    : null;
  if (call?.pick && state === 'open')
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
              <PickTime
                title={title}
                detail={detail}
                price={claim ? BUYER_SELLING_WORDS.price.free : price}
                seller={seller}
                call={call}
                pick={call.pick}
                rules={rules}
                action={action}
                home={home}
              />
            ),
          },
        ]}
      />
    );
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
              price={
                claim ? undefined : (ship?.priceLine ?? price ?? undefined)
              }
              amount={state === 'open' && !claim ? amount : undefined}
              mode={claim ? 'claim' : 'pay'}
              honeypot={claim?.honeypot}
              seller={seller}
              termsHref={termsHref}
              refundHref={refundHref}
              privacyHref={privacyHref}
              refundText={refundText || undefined}
              // ui's busy state, in our words: a line and Try again.
              state={state === 'payments-open' ? 'busy' : state}
              booking={
                call?.booking
                  ? {
                      ...call.booking,
                      zone: call.zone,
                      creatorZone: call.creatorZone,
                    }
                  : undefined
              }
              // The exact price drawn goes along, so a press at another one
              // is drawn again first (ship-buy.ts checkShipPress).
              action={
                call
                  ? timesHref(action, { tz: call.zone })
                  : ship?.seen
                    ? seenHref(action, ship.seen)
                    : action
              }
              axes={ship?.axes}
              quantity={
                call?.places
                  ? {
                      label: BUYER_SELLING_WORDS.call.places,
                      ...call.places,
                    }
                  : (ship?.quantity ?? undefined)
              }
              left={ship?.left ?? service?.left}
              deliveryLine={
                rules ?? ship?.line ?? service?.deliveryLine ?? membership?.line
              }
              country={
                ship
                  ? {
                      options: ship.countries,
                      selected: ship.country ?? undefined,
                    }
                  : undefined
              }
              shipping={ship?.noShipping ? { none: true } : undefined}
              policies={
                shipping && shippingHref
                  ? [
                      {
                        label: BUYER_SELLING_WORDS.checkout.ship.policy,
                        href: shippingHref,
                      },
                    ]
                  : undefined
              }
              values={{
                name: values?.name,
                email: values?.email,
                ...(tip && values?.message
                  ? { answers: { message: values.message } }
                  : {}),
                ...(service ? { answers: values?.service?.answers } : {}),
              }}
              invalid={{
                name: invalid?.name,
                email: invalid?.email,
                amount: invalid?.amount,
                quantity: invalid?.places,
                ...(ship?.invalid ?? {}),
                ...(tip && invalid?.message
                  ? { answers: { message: true } }
                  : {}),
                ...(service
                  ? {
                      variant: invalid?.service?.variant,
                      answers: invalid?.service?.answers,
                      euConsent: invalid?.service?.card,
                    }
                  : {}),
                ...(membership
                  ? {
                      variant: invalid?.membership?.variant,
                      euConsent: invalid?.membership?.agree,
                    }
                  : {}),
              }}
              // ui's one required box (CARD_FIELD): the card, starting now
              // for a buyer who could cancel, or both.
              euConsent={
                service?.card || service?.start
                  ? [
                      service.card &&
                        BUYER_SELLING_WORDS.service.buy.card(
                          seller,
                          service.card
                        ),
                      service.start &&
                        BUYER_SELLING_WORDS.service.buy.start(seller),
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : membership?.agree
              }
              choices={service?.choices ?? membership?.choices}
              deposit={service?.deposit}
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
                  : state === 'open'
                    ? service?.questions
                    : undefined
              }
              newsConsent={
                news && !claim && !values?.news
                  ? BUYER_SELLING_WORDS.checkout.news(seller)
                  : undefined
              }
              detailLabels={
                tip
                  ? {
                      questions: message.legend(seller),
                      answerError: message.tooLong(String(TIP_MESSAGE_MAX)),
                    }
                  : service
                    ? { deposit: BUYER_SELLING_WORDS.service.buy.depositLine }
                    : undefined
              }
              backHref={home}
              retryHref={retry ?? action}
              smallPrint={
                <div className="flex flex-col gap-2">
                  {code && state === 'open' && !claim ? (
                    <BuyCode code={code} />
                  ) : null}
                  {/* ui's box always starts empty. One the buyer ticked
                      comes back as they left it, drawn here like ui's:
                      the small print is inside its form, right under. */}
                  {news && !claim && values?.news ? (
                    <label
                      className="text-site-text mb-2 flex items-start gap-2.5 text-sm leading-normal"
                      data-news-consent=""
                    >
                      <input
                        type="checkbox"
                        name={NEWS_FIELD}
                        value="yes"
                        defaultChecked
                        className="accent-site-button m-0 size-5.5 flex-none"
                      />
                      <span>{BUYER_SELLING_WORDS.checkout.news(seller)}</span>
                    </label>
                  ) : null}
                  {remind && !claim ? (
                    <label
                      className="text-site-text mb-1 flex items-start gap-2.5 text-sm leading-normal"
                      data-remind-consent=""
                    >
                      <input
                        type="checkbox"
                        name={REMINDER_FIELD}
                        value="yes"
                        defaultChecked={values?.remind}
                        className="accent-site-button m-0 size-5.5 flex-none"
                      />
                      <span>{BUYER_SELLING_WORDS.checkout.remind(seller)}</span>
                    </label>
                  ) : null}
                  {nonce ? (
                    <input
                      type="hidden"
                      name={NONCE_FIELD}
                      value={nonce}
                      autoComplete="off"
                    />
                  ) : null}
                  {membership ? (
                    <input
                      type="hidden"
                      name={SEEN_FIELD}
                      value={membership.seen}
                      autoComplete="off"
                    />
                  ) : null}
                  {membership?.noTrial ? (
                    <input type="hidden" name={NO_TRIAL_FIELD} value="yes" />
                  ) : null}
                  {service ? (
                    <span>
                      {BUYER_SELLING_WORDS.service.buy.declined(seller)}
                    </span>
                  ) : null}
                  {service?.questions.length ? (
                    <span data-answers-kept="">
                      {BUYER_SELLING_WORDS.service.buy.answers(
                        seller,
                        ANSWERS_KEPT_DAYS
                      )}
                    </span>
                  ) : null}
                  {claim ? null : (
                    <span data-card-use="">
                      {membership
                        ? BUYER_SELLING_WORDS.membership.buy.card(seller)
                        : BUYER_SELLING_WORDS.checkout.card(seller)}
                    </span>
                  )}
                  {contact ? (
                    <CheckoutContact seller={seller} contact={contact} />
                  ) : null}
                  <span>
                    {claim
                      ? BUYER_SELLING_WORDS.claim.hosted(seller)
                      : BUYER_SELLING_WORDS.checkout.hosted(seller).line}
                  </span>
                </div>
              }
              labels={{
                ...(note
                  ? { notOnSale: BUYER_SELLING_WORDS.buyNote[note] }
                  : {}),
                ...(state === 'payments-open'
                  ? { busy: `${open.title} ${open.body()}` }
                  : {}),
                ...(tip
                  ? {
                      amount: BUYER_SELLING_WORDS.checkout.tipAmount,
                      terms: BUYER_SELLING_WORDS.checkout.tipTerms,
                    }
                  : {}),
              }}
            />
          ),
        },
      ]}
    />
  );
}

/** A call's free times (#370): what it is, then the times as links. */
function PickTime({
  title,
  detail,
  price,
  seller,
  call,
  pick,
  rules,
  action,
  home,
}: {
  title: string;
  detail?: string | null;
  price?: string | null;
  seller: string;
  call: CallView;
  pick: NonNullable<CallView['pick']>;
  rules: string | null;
  action: string;
  home: string;
}) {
  const tz = call.zone;
  const { from } = pick;
  const ref = refIn(action);
  const code = codeIn(action);
  const at = (choice: { from?: string; day?: string; slot?: string }) =>
    timesHref(action, { tz, ...choice });
  return (
    <section
      data-checkout="buy"
      data-buy-state="times"
      className="text-site-text flex flex-col gap-5"
    >
      <div className="flex flex-col gap-2">
        <SiteHeading as="h1">{title}</SiteHeading>
        {detail ? <SiteText>{detail}</SiteText> : null}
        {price ? (
          <p className="m-0 text-2xl font-bold tabular-nums" data-price="">
            {price}
          </p>
        ) : null}
        <SiteText muted className="text-sm">
          {lengthWords(call.minutes)} ·{' '}
          {BUYER_SELLING_WORDS.checkout.soldBy(seller)}
        </SiteText>
      </div>
      {pick.taken ? (
        <p role="status" className="m-0 font-semibold" data-time-taken="">
          {BUYER_SELLING_WORDS.call.taken}
        </p>
      ) : null}
      <BuyTimes
        slots={pick.slots}
        zone={tz}
        creatorZone={call.creatorZone}
        zones={allZones()}
        day={pick.day}
        dayHref={(day) => at({ from, day })}
        slotHref={(slot) => at({ slot })}
        zoneAction={action}
        // A form that asks drops its address's own query, so an affiliate's
        // code (app#1024) and a discount code (#263) go along as fields.
        zoneFields={{
          from,
          ...(ref ? { ref } : {}),
          ...(code ? { [CODE_FIELD]: code } : {}),
        }}
        earlierHref={pick.earlier ? at({ from: pick.earlier }) : undefined}
        laterHref={pick.later ? at({ from: pick.later }) : undefined}
      />
      {rules ? <SiteText className="text-sm">{rules}</SiteText> : null}
      <SiteLink
        href={home}
        newTab={false}
        className="text-site-link inline-flex min-h-11 items-center self-start text-sm font-semibold"
      >
        {BUYER_SELLING_WORDS.backToPage}
      </SiteLink>
    </section>
  );
}
