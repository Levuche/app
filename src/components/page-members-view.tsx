import {
  MembersArea,
  policyDate,
  SiteButton,
  SiteHeading,
  SiteLink,
  SiteLinkButton,
  SiteText,
  type SiteTheme,
  SubscriptionManage,
  usePageLocale,
} from '@levuche/ui';
import type { ReactNode } from 'react';
import { CreatorPage } from '@/components/creator-page';
import { pageBlocks, pageOverlaySheets } from '@/components/page-blocks';
import { formatPrice } from '@/lib/billing';
import type { PageSnapshot } from '@/lib/db';
import type { MembershipPeriod } from '@/lib/selling/memberships';
import type { Member, MoveTo } from '@/lib/selling/members';
import { BUYER_SELLING_WORDS, MEMBER_WORDS } from '@/lib/selling-copy';

const WORDS = MEMBER_WORDS;
const link =
  'text-site-link min-h-control inline-flex items-center self-start text-sm font-semibold underline underline-offset-2';

/** Read from here by the page's head (sites/src/render.tsx). */
export { WORDS as MEMBER_WORDS };

/** What `/members` shows (#383). */
export type MembersView =
  | {
      view: 'members';
      /** Nobody signed in, or someone with no membership that opens it. */
      state: 'closed';
      joinHref: string;
      signInHref: string | null;
      accountHref: string | null;
      email: string | null;
    }
  | { view: 'members'; state: 'busy' }
  | {
      view: 'members';
      state: 'open';
      /** Their tier, or tiers. */
      tier: string | null;
      welcome: string[];
      community: string | null;
      manageHref: string;
      /** The sections their tier opens, and only those. */
      sections: PageSnapshot['blocks'];
    };

/** What `/account/membership` shows a member (#384). */
export type MembershipView =
  | { view: 'membership'; state: 'busy'; accountHref: string }
  | {
      view: 'membership';
      state: 'shown';
      member: Pick<
        Member,
        | 'title'
        | 'status'
        | 'opens'
        | 'price'
        | 'trialEnds'
        | 'endsOn'
        | 'nextCharge'
        | 'payUrl'
      >;
      orderId: string;
      tier: string | null;
      period: MembershipPeriod;
      movesTo: { name: string; date: string } | null;
      moves: MoveTo[];
      /** Whether the membership also sells years. */
      yearly: boolean;
      /** What the last press did. */
      done: keyof typeof WORDS.done | null;
      preview: {
        plan: string;
        name: string;
        dueNow: number;
        amount: number;
        currency: string;
        from: string | null;
        /** It costs more than what they had agreed to. */
        changed: boolean;
      } | null;
      /** Where every form here posts. */
      action: string;
      here: string;
      homeHref: string;
      accountHref: string;
      membersHref: string;
    };

function Note({ children, name }: { children: ReactNode; name: string }) {
  return (
    <p
      role="status"
      data-member-note={name}
      className="bg-site-surface-2 rounded-block-inner m-0 p-4 text-sm"
    >
      {children}
    </p>
  );
}

function Closed({
  view,
  seller,
}: {
  view: Extract<MembersView, { state: 'closed' }>;
  seller: string;
}) {
  const say = WORDS.closed;
  return (
    <section data-members="closed" className="flex min-w-0 flex-col gap-5">
      <SiteHeading as="h1" size="lg" className="break-words">
        {say.title}
      </SiteHeading>
      <SiteText>{say.lead(seller)}</SiteText>
      {view.email ? (
        <Note name="no-membership">
          <span className="break-words">{say.signedIn(view.email)}</span>
        </Note>
      ) : null}
      <div className="flex flex-col gap-3">
        <SiteLinkButton href={view.joinHref} newTab={false} size="lg" fullWidth>
          {say.join}
        </SiteLinkButton>
        {view.signInHref ? (
          <SiteLinkButton
            href={view.signInHref}
            newTab={false}
            variant="outline"
            size="lg"
            fullWidth
          >
            {say.signIn}
          </SiteLinkButton>
        ) : null}
        {view.accountHref ? (
          <SiteLink href={view.accountHref} newTab={false} className={link}>
            {say.account}
          </SiteLink>
        ) : null}
      </div>
    </section>
  );
}

function Open({
  view,
  empty,
}: {
  view: Extract<MembersView, { state: 'open' }>;
  empty: boolean;
}) {
  return (
    <div data-members="open">
      <MembersArea
        tier={view.tier ?? undefined}
        communityHref={view.community ?? undefined}
        manageHref={view.manageHref}
      >
        {view.welcome.length || empty ? (
          <>
            {view.welcome.map((words) => (
              <SiteText
                key={words}
                className="break-words whitespace-pre-line"
                data-members-welcome=""
              >
                {words}
              </SiteText>
            ))}
            {empty ? <Note name="empty">{WORDS.empty}</Note> : null}
          </>
        ) : null}
      </MembersArea>
    </div>
  );
}

function Membership({
  view,
}: {
  view: Extract<MembershipView, { state: 'shown' }>;
}) {
  const locale = usePageLocale();
  const { member, preview, period } = view;
  const each = (amount: number, currency: string) =>
    BUYER_SELLING_WORDS.membership.every[period](
      formatPrice({ amount, currency })
    );
  const name = view.tier ?? member.title;
  // Under a preview ui says "Keep {tier}", where a price would read oddly.
  const tier = preview
    ? name
    : WORDS.tier(name, each(member.price.amount, member.price.currency));
  const press = (what: string, more: Record<string, string> = {}) => ({
    action: view.action,
    fields: { do: what, order: view.orderId, ...more },
  });
  const over = member.status === 'ending' || member.status === 'ended';
  return (
    <div
      data-membership={member.status}
      className="flex min-w-0 flex-col gap-6"
    >
      {view.done ? <Note name={view.done}>{WORDS.done[view.done]}</Note> : null}
      {preview?.changed ? <Note name="changed">{WORDS.changed}</Note> : null}
      <SubscriptionManage
        tier={tier}
        status={member.status}
        trialEnds={member.trialEnds ?? undefined}
        endsOn={member.endsOn ?? undefined}
        nextCharge={
          member.nextCharge
            ? {
                amount: formatPrice({
                  amount: member.nextCharge.amount,
                  currency: member.price.currency,
                }),
                date: member.nextCharge.date,
              }
            : undefined
        }
        payHref={member.payUrl ?? undefined}
        cancel={press('cancel')}
        keep={press('keep')}
        switchTiers={view.moves.map((one) => ({
          ...press('move', { plan: one.variantId }),
          tier: one.name,
          detail: each(one.amount, one.currency),
        }))}
        preview={
          preview
            ? {
                ...press('confirm', {
                  plan: preview.plan,
                  agreed: String(preview.dueNow),
                }),
                tier: preview.name,
                today: preview.dueNow
                  ? formatPrice({
                      amount: preview.dueNow,
                      currency: preview.currency,
                    })
                  : WORDS.nothingToday,
                then: preview.from
                  ? WORDS.firstOn(each(preview.amount, preview.currency))
                  : each(preview.amount, preview.currency),
                from: preview.from ?? undefined,
                backHref: view.here,
              }
            : undefined
        }
        rejoinHref={view.homeHref}
        backHref={view.accountHref}
      />
      {preview ? null : (
        <>
          {view.movesTo ? (
            <form
              method="post"
              action={view.action}
              data-member-moves=""
              className="border-site-border rounded-block-inner flex flex-col gap-3 border p-4"
            >
              {Object.entries(press('stay').fields).map(([name, value]) => (
                <input key={name} type="hidden" name={name} value={value} />
              ))}
              <SiteText>
                {WORDS.moves.line(view.movesTo.name)}{' '}
                <time dateTime={view.movesTo.date}>
                  {policyDate(view.movesTo.date, locale)}
                </time>
                .
              </SiteText>
              <SiteButton type="submit" variant="outline" fullWidth>
                {WORDS.moves.stay}
              </SiteButton>
            </form>
          ) : null}
          {view.yearly && !over ? (
            <SiteText muted className="text-sm">
              {period === 'month' ? WORDS.yearly : WORDS.monthly}
            </SiteText>
          ) : null}
          {member.opens ? (
            <SiteLinkButton
              href={view.membersHref}
              newTab={false}
              variant="outline"
              fullWidth
            >
              {WORDS.open}
            </SiteLinkButton>
          ) : member.status === 'ended' ? null : (
            <Note name="stopped">{WORDS.stopped}</Note>
          )}
        </>
      )}
    </div>
  );
}

/**
 * The members area and a member's own membership on a creator's address, in
 * the page's look. No script runs. Its sections are drawn as they are on
 * the page, but only the ones this member may see are ever here.
 */
export function MembersPageView({
  view,
  sections,
  seller,
  theme,
  footer,
}: {
  view: MembersView | MembershipView;
  /** The open area's sections, with their links ready to draw. */
  sections: PageSnapshot['blocks'];
  /** The creator's page, as its buyers know it. */
  seller: string;
  theme?: SiteTheme;
  footer?: ReactNode;
}) {
  const drawn = pageBlocks(sections, undefined, { forVisitors: true });
  return (
    <CreatorPage
      frame="column"
      theme={theme}
      footer={footer}
      overlays={pageOverlaySheets(sections, { forVisitors: true })}
      blocks={[
        {
          id: 'members',
          kind: 'band',
          children: (
            // An email or what someone pays: never recorded (Clarity).
            <div data-clarity-mask="true">
              {view.state === 'busy' ? (
                <Note name="busy">{WORDS.busy}</Note>
              ) : view.view === 'membership' ? (
                <Membership view={view} />
              ) : view.state === 'closed' ? (
                <Closed view={view} seller={seller} />
              ) : (
                <Open view={view} empty={!drawn.length} />
              )}
            </div>
          ),
        },
        ...drawn,
      ]}
    />
  );
}
