// The checkout summary at /buy/<blockId> (#190), in the creator's theme:
// @levuche/ui's BuySummary in one column, with the page's footer. It runs
// no script: the form posts to this same address, which decides again.
// Every word comes from src/lib/selling-copy.ts (BUYER_SELLING_WORDS), so
// it matches the BuyerJourneyFlow board.
import { BuySummary, type BuySummaryLabels, type SiteTheme } from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '../../src/components/creator-page';
import { formatPrice } from '../../src/lib/billing';
import { BUYER_SELLING_WORDS } from '../../src/lib/selling-copy';
import { levucheLink } from '../../src/lib/sharing';
import type { BuyView as View } from './buy';

const WEBSITE = 'https://levuche.com';
const words = BUYER_SELLING_WORDS;

/** BuySummary's words, from the board's (ui fills in {seller} and the links). */
export const BUY_LABELS: Partial<BuySummaryLabels> = (() => {
  const agree = words.checkout.agree('{seller}');
  const privacy = words.checkout.privacy('{seller}');
  const state = words.buyState;
  return {
    soldBy: words.checkout.soldBy('{seller}'),
    terms: `${agree.before} {terms} ${agree.and} {refund}${agree.after}`,
    termsLink: agree.terms,
    refundLink: agree.refund,
    privacy: `${privacy.before} {privacy}`,
    privacyLink: privacy.link,
    name: words.checkout.name,
    email: words.checkout.email,
    emailHint: words.checkout.emailHint,
    continue: words.checkout.button,
    soldOut: `${state['sold-out'].title}. ${state['sold-out'].body('{seller}')}`,
    notOnSale: `${state['not-on-sale'].title}.`,
    notTakingOrders: `${state['not-taking-orders'].title}.`,
    busy: `${state.busy.title} ${state.busy.body()}`,
    tryAgain: state.busy.button,
    back: words.backToPage,
  };
})();

/** Levuche's small print under the form: who hosts the page, and a link. */
function SmallPrint({ seller, handle }: { seller: string; handle: string }) {
  const hosted = words.checkout.hosted(seller);
  return (
    <p className="m-0">
      {hosted.line}{' '}
      <a
        href={levucheLink(`${WEBSITE}/buying-from-a-creator`, 'buying', handle)}
        className="underline underline-offset-2"
      >
        {hosted.link}
      </a>
    </p>
  );
}

export function BuyView({
  view,
  theme,
  handle,
  footer,
}: {
  view: View;
  theme?: SiteTheme;
  handle: string;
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
              title={view.title}
              detail={
                view.state === 'open' && view.typeKey === 'download'
                  ? words.checkout.download
                  : undefined
              }
              image={view.image}
              imageAlt={view.imageAlt}
              price={view.price ? formatPrice(view.price) : undefined}
              seller={view.seller}
              termsHref={view.policies.terms}
              refundHref={view.policies.refund}
              privacyHref={view.policies.privacy}
              refundText={view.refundText ?? undefined}
              euConsent={view.waiver ? words.checkout.waiver : undefined}
              smallPrint={<SmallPrint seller={view.seller} handle={handle} />}
              state={view.state}
              action={view.action}
              values={view.values}
              invalid={view.invalid}
              backHref={view.back}
              retryHref={view.action}
              labels={BUY_LABELS}
            />
          ),
        },
      ]}
    />
  );
}
