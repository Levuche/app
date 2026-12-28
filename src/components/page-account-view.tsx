import {
  AccessRequest,
  type AccessRequestState,
  policyDate,
  SiteButton,
  SiteHeading,
  SiteLink,
  SiteLinkButton,
  SiteText,
  type SiteTheme,
  usePageLocale,
  usePageWords,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import { FanEarnings } from '@/components/fan-earnings';
import { formatPrice } from '@/lib/billing';
import { ACCESS_PATH, ACCOUNT_PATH } from '@/lib/selling/buyer-access';
import type { Bought, BoughtPage, Shares } from '@/lib/selling/buyer-account';
import {
  BUYER_ACCOUNT_WORDS,
  BUYER_SELLING_WORDS,
  FAN_AFFILIATE_WORDS,
} from '@/lib/selling-copy';

const WORDS = BUYER_ACCOUNT_WORDS;
const link =
  'text-site-link min-h-control inline-flex items-center self-start text-sm font-semibold underline underline-offset-2';

/** Read from here by the page's head (sites/src/render.tsx). */
export { ACCESS_PATH, ACCOUNT_PATH, WORDS as BUYER_ACCOUNT_WORDS };

/** What `/access` shows: a step of signing in with an emailed link (#381). */
export interface AccessView {
  view: 'access';
  state: AccessRequestState;
  /** What was typed, or who the link is for. */
  email?: string;
  invalid?: boolean;
  /** The page has affiliates, who sign in here too (app#1018). */
  sharing?: boolean;
  /** Where the email is posted, and where Continue is. */
  action: string;
  continueAction?: string;
  /** Sent on with the email and with Continue: where to go after (#383). */
  fields?: Readonly<Record<string, string>>;
}

/** What `/account` shows a signed-in buyer. */
export interface AccountView {
  view: 'account';
  email: string;
  /** Null when Buildbase didn't answer: it says to try again. */
  bought: BoughtPage | null;
  /** Which page of the list this is, from 1. */
  at: number;
  /** The programs they share this page through; null when not read. */
  shares: (Shares & { link: string; paidHref: string })[] | null;
  accountPath: string;
  signOutAction: string;
}

/** The parts between "Your purchases" and Sign out. */
function Purchases({ view }: { view: AccountView }) {
  const words = usePageWords('buyerAccount');
  const { bought, at, accountPath } = view;
  if (!bought)
    return (
      <SiteText role="status" data-account-busy="">
        {WORDS.busy}
      </SiteText>
    );
  return (
    <>
      {bought.bought.length ? (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {bought.bought.map((one) => (
            <PurchaseRow key={one.href} one={one} />
          ))}
        </ul>
      ) : (
        <p
          data-account-empty=""
          className="bg-site-surface-2 rounded-block-inner text-site-text-2 m-0 p-4 text-sm"
        >
          {words.empty}
        </p>
      )}
      {at > 1 || bought.more ? (
        <nav className="flex flex-wrap gap-x-6">
          {at > 1 ? (
            <SiteLink
              href={at > 2 ? `${accountPath}?page=${at - 1}` : accountPath}
              newTab={false}
              className={link}
            >
              {WORDS.newer}
            </SiteLink>
          ) : null}
          {bought.more ? (
            <SiteLink
              href={`${accountPath}?page=${at + 1}`}
              newTab={false}
              className={link}
            >
              {WORDS.older}
            </SiteLink>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function PurchaseRow({ one }: { one: Bought }) {
  const words = usePageWords('buyerAccount');
  const locale = usePageLocale();
  const day = one.paidAt ? policyDate(one.paidAt.slice(0, 10), locale) : null;
  const [before, after] = words.bought.split('{date}');
  const standing =
    one.standing in WORDS.standing
      ? WORDS.standing[one.standing as keyof typeof WORDS.standing]
      : null;
  const open = WORDS.open[one.standing === 'refunded' ? 'other' : one.kind];
  return (
    <li
      data-purchase={one.kind}
      data-purchase-standing={one.standing}
      className="border-site-border rounded-block-inner flex flex-col gap-3 border p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-site-text-2 text-xs font-semibold">
            {WORDS.kind[one.kind]}
          </span>
          <SiteHeading as="h2" size="sm" className="break-words">
            {one.title || WORDS.kind.other}
          </SiteHeading>
          <SiteText muted className="text-sm">
            {one.total.amount
              ? formatPrice(one.total)
              : BUYER_SELLING_WORDS.price.free}
            {day ? (
              <>
                {' · '}
                {before}
                <time dateTime={one.paidAt!}>{day}</time>
                {after}
              </>
            ) : null}
          </SiteText>
        </div>
        {standing ? (
          <span className="bg-site-surface-2 text-site-text flex-none rounded-full px-2.5 py-0.5 text-xs font-semibold">
            {standing}
          </span>
        ) : null}
      </div>
      <SiteLinkButton
        href={one.href}
        newTab={false}
        variant="outline"
        fullWidth
        aria-label={one.title ? `${open}: ${one.title}` : undefined}
      >
        {open}
      </SiteLinkButton>
    </li>
  );
}

/** A fan's links and what they earned (app#1018), under their purchases. */
function Sharing({ shares }: { shares: AccountView['shares'] }) {
  const say = FAN_AFFILIATE_WORDS.joined;
  if (shares && !shares.length) return null;
  return (
    <section data-account-shares="" className="flex min-w-0 flex-col gap-5">
      <SiteHeading as="h2">{WORDS.share.title}</SiteHeading>
      {shares ? (
        shares.map((one) => (
          <div
            key={one.programId}
            data-share-status={one.status}
            className="flex min-w-0 flex-col gap-3"
          >
            {one.status === 'active' ? (
              <>
                <p
                  data-share-link=""
                  className="border-site-border rounded-block-inner m-0 border p-4 font-semibold break-all select-all"
                >
                  {one.link}
                </p>
                <SiteText muted className="text-sm">
                  {WORDS.share.hint} {WORDS.share.copy}
                </SiteText>
                <SiteText className="text-sm">
                  {FAN_AFFILIATE_WORDS.say}
                </SiteText>
              </>
            ) : (
              <SiteText role="status">
                {one.status === 'pending'
                  ? FAN_AFFILIATE_WORDS.pages.held.waiting
                  : say[one.status]}
              </SiteText>
            )}
            {one.status === 'pending' ? null : (
              <>
                <SiteHeading as="h3" size="sm">
                  {say.earned}
                </SiteHeading>
                <FanEarnings totals={one.totals} />
                <SiteLink href={one.paidHref} newTab={false} className={link}>
                  {WORDS.share.paid}
                </SiteLink>
              </>
            )}
          </div>
        ))
      ) : (
        <SiteText role="status">{WORDS.share.busy}</SiteText>
      )}
    </section>
  );
}

function Account({
  view,
  seller,
  home,
}: {
  view: AccountView;
  seller: string;
  home: string;
}) {
  const words = usePageWords('buyerAccount');
  return (
    <div className="flex min-w-0 flex-col gap-6" data-buyer="account">
      <header className="flex flex-col gap-1">
        <SiteHeading as="h1" size="lg" className="break-words">
          {words.title.replace('{seller}', () => seller)}
        </SiteHeading>
        <SiteText muted className="text-sm break-all">
          {words.signedIn.replace('{email}', () => view.email)}
        </SiteText>
      </header>
      <Purchases view={view} />
      <Sharing shares={view.shares} />
      <form method="post" action={view.signOutAction}>
        <SiteButton type="submit" variant="text">
          {words.signOut}
        </SiteButton>
      </form>
      <SiteLink href={home} newTab={false} className={link}>
        {words.back}
      </SiteLink>
    </div>
  );
}

/**
 * A buyer's account on a creator's own address (#381), in the page's look:
 * signing in with an emailed link, then what they bought there and what
 * they earn from sharing it. It runs no script, as the order page doesn't.
 */
export function BuyerAccountView({
  view,
  seller,
  home,
  theme,
  footer,
}: {
  view: AccessView | AccountView;
  /** The creator's page, as its buyers know it. */
  seller: string;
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
          id: 'account',
          kind: 'band',
          children: (
            // An email and orders' own links: never recorded (Clarity).
            <div data-clarity-mask="true">
              {view.view === 'access' ? (
                <div className="flex min-w-0 flex-col gap-5">
                  <AccessRequest
                    state={view.state}
                    seller={seller}
                    email={view.email}
                    invalid={view.invalid}
                    action={view.action}
                    fields={view.fields}
                    continueAction={view.continueAction}
                    continueFields={view.fields}
                    anotherHref={view.action}
                    backHref={home}
                  />
                  {view.sharing &&
                  (view.state === 'form' || view.state === 'expired') ? (
                    <SiteText muted className="text-sm">
                      {WORDS.sharing}
                    </SiteText>
                  ) : null}
                </div>
              ) : (
                <Account view={view} seller={seller} home={home} />
              )}
            </div>
          ),
        },
      ]}
    />
  );
}
