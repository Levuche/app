import type { Metadata } from 'next';
import Link from 'next/link';
import { cn } from '@levuche/kit';
import { AgentChangeList } from '@/components/agent-change-list';
import { TeammatesNote } from '@/components/teammates-note';
import { teammatesAtWork } from '@/lib/saved-part';
import { BuyButton } from '@/components/buy-button';
import { CancelLine } from '@/components/cancel-line';
import { CheckoutReturn } from '@/components/checkout-return';
import { TrackOutcome } from '@/components/track-outcome';
import { AffiliateLine } from '@/components/affiliate-line';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { Sentence } from '@/components/app-words';
import { sayHere } from '@/lib/app-words/here';
import { sayProblem } from '@/lib/app-words/problems';
import { sayPrice } from '@/lib/app-words/say';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { StatusChip } from '@/components/app-ui/status';
import { PressOnce } from '@/components/press-once';
import { AccessibilityList } from '@/components/accessibility-list';
import { PriceReminder, PrivacyReminder } from '@/components/privacy-reminder';
import {
  PayoutsPaused,
  publishLabel,
  SellingCantCheck,
  sellingBlocks,
  SellingLines,
  SellingSummary,
} from '@/components/selling-publish';
import {
  buyStep,
  formatPrice,
  mustBuyFor,
  PAGES_FEATURE,
  priceWords,
  whyNotForSale,
} from '@/lib/billing';
import { draftAccessibility } from '@/lib/accessibility';
import { buttonClasses } from '@/lib/button';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { changeLines } from '@/lib/change-lines';
import { changesInWords } from '@/lib/draft-changes';
import { exampleLeftovers } from '@/lib/example-leftovers';
import { ago } from '@/lib/draft-saves';
import { siteAddress } from '@/lib/handle';
import { MAX_PAGES } from '@/lib/site-pages';
import { parseShowcaseKey, showcaseName } from '@/lib/showcase';
import { keptFiles } from '@/lib/files';
import { picturesLeftOut } from '@/lib/kept-pictures';
import { brokenPageLinks } from '@/lib/own-links';
import { ownSite } from '@/lib/own-site';
import { myAffiliate } from '@/lib/my-affiliate';
import { policiesChanged } from '@/lib/policy-store';
import {
  agentChangeLines,
  agentSeenMark,
  DESIGN_FIX,
  draftFiles,
  draftPriceReminder,
  draftPrivacyReminder,
  publishProblems,
} from '@/lib/publish';
import { loadSellingContext, sellingSources } from '@/lib/selling';
import {
  needsSellingCheck,
  salesSeen,
  type SellingCheck,
} from '@/lib/selling/gates';
import {
  addOnFor,
  database,
  getSite,
  SITE_PUBLISH,
  sitePolicies,
} from '@/lib/sites';
import { WaitingRequests } from '@/components/waiting-requests';
import { waitingRequests } from '@/lib/waiting-requests';
import { ownVisitHref } from '@/lib/visit-marks';
import { BuyForm } from '../buy-form';
import { GuestSave } from '../guest-save';
import { PreviewButton } from '@/components/preview-button';
import { viewFramePath, viewPath } from '@/lib/page-view';
import { BeforeAfter } from './before-after';
import { publishSite, putChangesBack } from './actions';
import { DiscardChanges } from './discard-changes';
import { SectionRows } from './section-rows';
import { WhatChanged } from './what-changed';
import { PolicyPins } from '../policies/policy-pins';
import { outcome } from './outcome';
import { readOnlyWords } from '@/components/role-notice';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    done?: string | string[];
    why?: string | string[];
    /** Save my page (#1111): open a guest's email step at Buy. */
    save?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Publish ${site.name}` };
}

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * Publishing a site (#21): the checks its draft has to pass, buying the
 * page before it first goes live (#19), then the Publish button with a
 * note, and once it's out the live link to copy or share. Earlier versions
 * and the preview link are in Settings, under More.
 */
export default async function PublishPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { done, why, save } = await searchParams;
  const access = await getSite(workspaceId);
  const {
    site,
    can,
    allows,
    paid,
    pagesOwned,
    paidKnown,
    memberNames,
    ownerName,
    who,
  } = access;
  // A showcase (#565) is never published or bought by the team: its share
  // link shows the draft as saved, and the creator pays when they claim it.
  const showcase = parseShowcaseKey(site.showcaseFor);
  if (site.showcaseFor)
    return (
      <>
        <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
          <ScreenHeader title="Publish" />
          <section
            data-showcase-publish
            className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
          >
            <h2 className="text-app-heading m-0 font-semibold">
              {showcase
                ? `This page is a showcase for ${showcaseName(showcase)}`
                : 'This page is a showcase'}
            </h2>
            <p className="m-0">
              There’s nothing to publish or pay for. Every change you save shows
              on its share link straight away. The page goes live only after the
              creator claims it and pays for it themselves.
            </p>
            <p className="m-0">
              <Link
                href="/staff/showcases"
                className={buttonClasses('outline')}
              >
                Open Showcases
              </Link>
            </p>
          </section>
        </main>
      </>
    );
  const db = await database();
  const store = siteStore(db, { workspaceId });
  // Discard changes (#1061) is a change to the draft: for whoever may edit.
  const canDiscard = allows('edit');
  const [sinceLive, policies, agentChanges, teammates, discarded] =
    await Promise.all([
      store.sinceLive(site.id),
      sitePolicies(workspaceId, site.id),
      store.agentChanges(site.id, site.livePublishedAt),
      teammatesAtWork(access),
      canDiscard ? store.discarded(site.id) : null,
    ]);
  // Read with the live version when there is one; alone otherwise.
  const draft = sinceLive?.draft ?? (await store.draft(site.id));
  // What discarding would put back, in a few words; empty for nothing.
  const discardable = canDiscard
    ? changesInWords(sinceLive?.changes ?? [])
    : '';
  // What changed (#1062): a line for each part, for everyone on the team.
  const changeList = sinceLive
    ? changeLines(sinceLive.changes, sinceLive.draft, sinceLive.live)
    : [];
  // Who discarded last, to start a sentence: "You", "Sam Rivera", or the
  // AI agent that did it for them (#1083), never as if they pressed it.
  const discarder = discarded
    ? discarded.agent
      ? who(discarded.by) === 'you'
        ? 'An AI assistant you connected'
        : `An AI assistant ${who(discarded.by)} connected`
      : who(discarded.by) === 'you'
        ? 'You'
        : who(discarded.by).replace(/^./, (letter) => letter.toUpperCase())
    : '';
  const byAgents = draft ? agentChangeLines(agentChanges, draft) : [];
  const changed = hasDraftChanges(site) || policiesChanged(policies);
  const fixes = draft
    ? publishProblems(draft, await keptFiles(db, site.id, draftFiles(draft)))
    : [];
  const remind = draft ? draftPrivacyReminder(draft, policies) : null;
  const notes = draft ? draftAccessibility(draft) : [];
  const remindPrices = draft ? draftPriceReminder(draft, policies) : null;
  // Before and after beside the screen (#686): shown when the draft's home
  // page has a section to show.
  const front =
    draft?.pages.find((page) => page.path === '') ?? draft?.pages[0];
  const look = front?.blocks.length ? front : null;
  // Made-up links and sample pictures an example left (#583): a warning
  // for everyone on the team, never a fix that stops publishing.
  const leftovers = draft ? exampleLeftovers(draft) : [];
  // Links to a page the site hasn't got (#22), the same way.
  const broken = draft
    ? brokenPageLinks(
        draft,
        await ownSite(db, {
          workspaceId,
          site,
          pages: await store.pages(site.id),
        })
      ).map((row) =>
        row.blockId
          ? row
          : { ...row, to: `/sites/${workspaceId}/settings?open=footer` }
      )
    : [];
  // Publishing needs SITE_PUBLISH (the owner, admins and editors).
  const editable = can(SITE_PUBLISH);
  const canPublish = ['unpublished', 'live', 'offline'].includes(site.status);
  const doneNow = Array.isArray(done) ? done[0] : done;
  // One page or several (#6): what it still has to buy to go live as it is.
  const pageCount = draft?.pages.length ?? 1;
  const need = mustBuyFor({ paid, pagesOwned }, pageCount);
  const several = need === PAGES_FEATURE;
  const said = outcome(doneNow, {
    offline: site.status === 'offline',
    paid: !need,
    why: Array.isArray(why) ? why[0] : why,
  });
  // The selling checks (#192), only for a page that sells or has pack
  // sections: a page of free sections reads and asks nothing more.
  const sells = Boolean(draft && needsSellingCheck(draft));
  const mustBuy = editable && canPublish && need !== null && fixes.length === 0;
  // Never a second checkout: not while a payment is being confirmed, nor
  // when Buildbase didn't say whether the page is bought.
  const step = buyStep({ paid: !need, known: paidKnown, done: doneNow });
  const offer =
    mustBuy && need && step === 'buy'
      ? await addOnFor(workspaceId, need, { paid })
      : null;
  const price = offer ? priceWords(offer) : null;
  const cost = offer?.price ? formatPrice(offer.price) : null;
  const selling: { check: SellingCheck; context: unknown } =
    draft && sells
      ? await loadSellingContext({
          db,
          workspaceId,
          site,
          draft,
          legal: draft.legal,
          policies,
          paid,
          members: new Set(memberNames.keys()),
          env: process.env,
          sources: sellingSources({
            serverUrl: buildbase.serverUrl,
            sessionId: await currentSessionId(),
          }),
          prices: { page: paid ? null : cost },
        })
      : { check: { state: 'free' }, context: null };
  const check = selling.check;
  const held = sellingBlocks(check);
  const hidden = <input type="hidden" name="workspaceId" value={workspaceId} />;
  const address = siteAddress(site.handle);
  const say = await sayHere();
  const fixList = fixes.map((fix) => (
    <li key={fix.blockId ?? fix.page?.id ?? fix.label} data-needs-fix>
      <StatusChip tone="fix">{say('Needs a fix')}</StatusChip>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium">
          {say(fix.label)}
          {fix.page && fix.blockId ? (
            <span className="text-lv-text-2 font-normal">
              {' '}
              on {fix.page.title}
            </span>
          ) : null}
        </span>
        <span className="text-lv-text-2 text-app-small">
          {fix.problems.map((one) => sayProblem(one, say)).join(' ')}
        </span>
      </span>
      <Link
        className={buttonClasses('outline', 'h-8 px-3')}
        href={`/sites/${workspaceId}/edit${fix.blockId ? `?block=${fix.blockId}` : fix.page ? `?page=${fix.page.id}` : fix.label === DESIGN_FIX ? '?tab=design' : ''}`}
      >
        {fix.blockId || fix.label === DESIGN_FIX
          ? say('Fix {name}', { name: say(fix.label).toLowerCase() })
          : say('Fix it')}
      </Link>
    </li>
  ));
  const buyBox = (
    <div
      id="buy"
      data-buy
      className="border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <h3 className="text-app-heading m-0 font-semibold">
        {say(
          step === 'confirming'
            ? 'Your payment is being confirmed'
            : several
              ? 'Buy your pages to publish them'
              : 'Buy your page to publish it'
        )}
      </h3>
      {step === 'confirming' ? (
        <p className="m-0">
          <Sentence
            text={say(
              'There’s nothing more to pay. {reload} in a moment, then publish.'
            )}
            slots={{
              reload: (
                <Link
                  href={`/sites/${workspaceId}/publish?done=paid`}
                  className={link}
                >
                  {say('Reload')}
                </Link>
              ),
            }}
          />
        </p>
      ) : several ? (
        <p className="m-0">
          Building and the preview link are free. Your site has {pageCount}{' '}
          pages, and {paid ? 'you’ve bought one. Several' : 'several'} at{' '}
          {siteAddress(site.handle)} for everyone to see{' '}
          {price ? `cost ${price}` : 'take buying them once'}, for up to{' '}
          {MAX_PAGES}. To go live with Home alone, remove the others first.
        </p>
      ) : (
        <p className="m-0">
          {price
            ? say(
                'Building and the preview link are free. Putting your page at {address} for everyone to see takes buying it: {price}.',
                {
                  address: siteAddress(site.handle),
                  price: sayPrice(price, say),
                }
              )
            : say(
                'Building and the preview link are free. Putting your page at {address} for everyone to see takes buying it.',
                { address: siteAddress(site.handle) }
              )}
        </p>
      )}
      {/* The free preview, one press away before anything is paid. */}
      {step === 'confirming' || !editable ? null : (
        <PreviewButton workspaceId={workspaceId} look="link" />
      )}
      {step === 'confirming' ? null : step === 'cant-check' ? (
        <p className="m-0">
          We couldn’t check whether this page is bought just now, so it isn’t
          offered for sale.{' '}
          <Link href={`/sites/${workspaceId}/publish`} className={link}>
            Reload
          </Link>{' '}
          in a moment.
        </p>
      ) : !allows('buy') ? (
        <p className="m-0">
          Ask an admin of this page to buy it. Then you can publish.
        </p>
      ) : offer?.purchasable && offer.price && cost ? (
        <BuyForm
          feature={need!}
          workspaceId={workspaceId}
          className="flex flex-col gap-2"
          askEmail={access.guest && save === '1'}
        >
          {hidden}
          <BuyButton
            className={buttonClasses('primary', 'self-start')}
            price={offer.price}
          >
            {say('Buy for {price}', { price: cost })}
          </BuyButton>
          <p className="text-lv-text-2 text-app-small m-0">
            {say(
              'You pay on a secure checkout page, then come back here to publish. Your receipt is kept in Settings, under Payment.'
            )}
          </p>
          <CancelLine />
        </BuyForm>
      ) : (
        <p className="m-0">{whyNotForSale(offer, need ?? undefined)}</p>
      )}
    </div>
  );
  // Save my page (#1260): the email step stands on its own while something
  // still needs a fix, since the buy box, which asks for it otherwise,
  // isn't shown until then.
  const saveAlone = save === '1' && !paid && fixes.length > 0;
  const justLive =
    site.status === 'live' &&
    /^(published|published-left-out|live)-\d+$/.test(String(done));
  // Right after the page's first publish, the person's own affiliate link
  // (or a line to join) under the live link: about them, not the page.
  const affiliate =
    justLive && /^published-(left-out-)?1$/.test(String(done))
      ? await myAffiliate()
      : null;
  // Right after a publish that couldn't copy a picture from another site:
  // the sections the version went live without it (#1500).
  const missed = /^published-left-out-(\d+)$/.exec(String(doneNow));
  const version = missed
    ? await store.versionSnapshot(site.id, Number(missed[1]))
    : null;
  const leftOut = version ? picturesLeftOut(version) : [];
  // What agents asked on this page that waits on them, or that their own
  // agent asked (#786): a publish, going live, selling.
  const agentAsks = await waitingRequests([
    {
      workspaceId,
      seat: { isOwner: access.isOwner, canSell: allows('sell') },
    },
  ]);

  return (
    <>
      <TrackOutcome workspaceId={workspaceId} done={doneNow} />
      <CheckoutReturn done={doneNow} />
      <main
        className={cn(
          'font-app mx-auto flex w-full max-w-180 flex-1 flex-col gap-4 p-4 md:p-6',
          look && 'xl:max-w-app-content'
        )}
      >
        <ScreenHeader
          title={say('Publish')}
          actions={<GuideLink guide="publishing" />}
        />

        <div
          className={cn(
            'grid items-start gap-4',
            look && 'xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]'
          )}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <p role="status" className="m-0 font-semibold empty:hidden">
              {said ? say(said) : null}
            </p>
            {leftOut.length ? (
              <section
                aria-labelledby="pictures-left-out"
                data-pictures-left-out
                className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-2 border"
              >
                <h2
                  id="pictures-left-out"
                  className="text-app-heading m-0 font-semibold"
                >
                  Pictures to upload
                </h2>
                <p className="m-0">
                  Visitors don&apos;t see these pictures. Upload them in the
                  editor, then publish again.
                </p>
                <SectionRows
                  rows={leftOut}
                  kind="picture-left-out"
                  workspaceId={workspaceId}
                  editable={editable}
                />
              </section>
            ) : null}
            <WaitingRequests id="publish-requests" items={agentAsks} />
            {saveAlone ? <GuestSave workspaceId={workspaceId} /> : null}
            {justLive ? (
              <section
                aria-labelledby="live-link"
                data-live-link
                className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
              >
                <h2
                  id="live-link"
                  className="text-app-heading m-0 font-semibold"
                >
                  {say('Your page is live')}
                </h2>
                <p className="text-app-heading m-0 font-semibold break-all">
                  <a
                    href={ownVisitHref(address)}
                    target="_blank"
                    rel="noopener"
                    className={link}
                  >
                    {address}
                  </a>
                </p>
                <CopyAddress address={address} share="primary" />
                <AffiliateLine affiliate={affiliate} />
              </section>
            ) : null}
            {!editable ? (
              <p className="m-0">
                {readOnlyWords(ownerName)}{' '}
                <Link
                  href={`/sites/${workspaceId}/settings?open=versions#versions`}
                  className={link}
                >
                  See earlier versions
                </Link>
              </p>
            ) : null}

            <TeammatesNote note={teammates} />

            {byAgents.length ? (
              <section
                aria-labelledby="agent-changes"
                data-agent-changes
                className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
              >
                <h2
                  id="agent-changes"
                  className="text-app-heading m-0 font-semibold"
                >
                  Changed by an AI assistant
                </h2>
                <p className="m-0">
                  Since{' '}
                  {site.liveVersion === null
                    ? 'you started'
                    : `version ${site.liveVersion}`}
                  , an AI assistant you connected changed these. Look them over
                  before you publish: each link shows where it really goes.
                </p>
                <AgentChangeList workspaceId={workspaceId} lines={byAgents} />
              </section>
            ) : null}

            {changeList.length && sinceLive && site.liveVersion !== null ? (
              <WhatChanged
                workspaceId={workspaceId}
                version={site.liveVersion}
                lines={changeList}
                seen={sinceLive.site.draftChangedAt}
                canDiscard={canDiscard}
                putBack={
                  discarded
                    ? `${discarder} discarded ${
                        changesInWords(discarded.changes) || 'a change'
                      } ${ago(discarded.at)}. That can be put back until the draft is changed again.`
                    : null
                }
              />
            ) : null}

            <section
              aria-labelledby="publish-now"
              className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border"
            >
              <h2
                id="publish-now"
                className="text-app-heading m-0 font-semibold"
              >
                {say(fixes.length || held ? 'Needs a fix' : 'Your draft')}
              </h2>
              {editable && canPublish ? (
                <>
                  <PrivacyReminder why={remind} workspaceId={workspaceId} />
                  <PriceReminder
                    missing={remindPrices}
                    workspaceId={workspaceId}
                  />
                  <AccessibilityList notes={notes} workspaceId={workspaceId} />
                </>
              ) : null}
              {site.status === 'paused' ? (
                <p className="m-0">
                  The Levuche team paused this page after a report, so it
                  can&apos;t be published.{' '}
                  <Link href={`/sites/${workspaceId}`} className={link}>
                    See why, and ask us to look again
                  </Link>
                </p>
              ) : check.state === 'cant-check' ? (
                <>
                  {fixes.length ? (
                    <ul className="[&>li+li]:border-lv-line m-0 flex list-none flex-col p-0 [&>li]:flex [&>li]:flex-wrap [&>li]:items-center [&>li]:gap-x-3 [&>li]:gap-y-2 [&>li]:py-3 [&>li+li]:border-t">
                      {fixList}
                    </ul>
                  ) : null}
                  <SellingCantCheck retry={`/sites/${workspaceId}/publish`} />
                </>
              ) : fixes.length || held ? (
                <>
                  <p className="m-0">
                    {say(
                      'Fix these, then come back to publish. Nothing changes for visitors until you do.'
                    )}
                  </p>
                  <ul className="[&>li+li]:border-lv-line m-0 flex list-none flex-col p-0 [&>li]:flex [&>li]:flex-wrap [&>li]:items-center [&>li]:gap-x-3 [&>li]:gap-y-2 [&>li]:py-3 [&>li+li]:border-t">
                    {fixList}
                    <SellingLines
                      check={check}
                      context={{ prices: { page: cost } }}
                      workspaceId={workspaceId}
                    />
                  </ul>
                  {mustBuy ? buyBox : null}
                </>
              ) : (
                <>
                  <PayoutsPaused check={check} workspaceId={workspaceId} />
                  {broken.length ? (
                    <section
                      aria-labelledby="broken-page-links"
                      data-broken-page-links
                      className="flex flex-col gap-2"
                    >
                      <h3
                        id="broken-page-links"
                        className="text-app-body m-0 font-semibold"
                      >
                        {say('Links to a page that isn’t there')}
                      </h3>
                      <p className="m-0">
                        {say(
                          'Someone who presses one of these gets “page not found”. You can publish anyway, but change the link or add the page first if you can.'
                        )}
                      </p>
                      <SectionRows
                        rows={broken}
                        chip="Broken link"
                        kind="broken-page-link"
                        workspaceId={workspaceId}
                        editable={editable}
                      />
                    </section>
                  ) : null}
                  {leftovers.length ? (
                    <section
                      aria-labelledby="example-leftovers"
                      data-example-leftovers
                      className="flex flex-col gap-2"
                    >
                      <h3
                        id="example-leftovers"
                        className="text-app-body m-0 font-semibold"
                      >
                        {say('Still from an example')}
                      </h3>
                      <p className="m-0">
                        {say(
                          "These sections still hold an example's made-up links or sample pictures. You can publish anyway, but visitors will see them."
                        )}
                      </p>
                      <SectionRows
                        rows={leftovers}
                        chip="From an example"
                        kind="example-leftover"
                        workspaceId={workspaceId}
                        editable={editable}
                      />
                    </section>
                  ) : null}
                  <p className="m-0">
                    {site.liveVersion === null
                      ? say(
                          'Your page isn’t live yet. Publishing puts it at your link for anyone to see.'
                        )
                      : say(
                          changed
                            ? 'Your draft has changes that visitors don’t see yet. Version {version} is live.'
                            : 'Nothing has changed since version {version}.',
                          { version: site.liveVersion }
                        )}
                  </p>
                  {mustBuy ? (
                    buyBox
                  ) : editable &&
                    canPublish &&
                    (site.liveVersion === null || changed) ? (
                    <form action={publishSite} className="flex flex-col gap-3">
                      {hidden}
                      {/* The AI agents' changes and discard as shown: publishing stops if there are newer ones. */}
                      <input
                        type="hidden"
                        name="agentSeen"
                        value={agentSeenMark(
                          agentChanges.at(-1)?.changedAt,
                          discarded
                        )}
                      />
                      {/* The Put on sale presses shown: publishing stops if they change. */}
                      {sells ? (
                        <input
                          type="hidden"
                          name="sellingSeen"
                          value={salesSeen(check)}
                        />
                      ) : null}
                      <SellingSummary
                        check={check}
                        workspaceId={workspaceId}
                        canSell={allows('sell')}
                      />
                      <PolicyPins
                        workspaceId={workspaceId}
                        policies={policies}
                      />
                      <div className="flex flex-col gap-1.5">
                        <label htmlFor="publish-note" className="font-semibold">
                          {say('Note (optional)')}
                        </label>
                        <input
                          id="publish-note"
                          name="note"
                          maxLength={200}
                          aria-describedby="publish-note-help"
                          className="min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md sm:text-app-body w-full max-w-xl border px-3 text-base"
                        />
                        <p
                          id="publish-note-help"
                          className="text-lv-text-2 text-app-small m-0"
                        >
                          {say('What changed, for your version history.')}
                        </p>
                      </div>
                      <PressOnce
                        className={buttonClasses('primary', 'self-start')}
                        busy={say('Publishing…')}
                      >
                        {say(publishLabel(check, 'Publish'))}
                      </PressOnce>
                    </form>
                  ) : null}
                  {/* Beside the publish form, never in it. */}
                  {!mustBuy &&
                  editable &&
                  canPublish &&
                  (site.liveVersion === null || changed) ? (
                    <PreviewButton workspaceId={workspaceId} look="link" />
                  ) : null}
                </>
              )}
            </section>

            {discardable && sinceLive && site.liveVersion !== null ? (
              <section
                id="discard"
                aria-labelledby="discard-title"
                data-discard-changes
                className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
              >
                <h2
                  id="discard-title"
                  className="text-app-heading m-0 font-semibold"
                >
                  Don’t want these changes?
                </h2>
                <p className="m-0">
                  Discard them and your draft goes back to version{' '}
                  {site.liveVersion}, the one visitors see. That puts back{' '}
                  {discardable}.
                  {policiesChanged(policies)
                    ? ' A policy’s own draft isn’t part of this.'
                    : ''}
                </p>
                <DiscardChanges
                  // A new dialog, closed, whenever the screen is drawn again.
                  key={`${sinceLive.site.draftChangedAt} ${doneNow ?? ''}`}
                  workspaceId={workspaceId}
                  version={site.liveVersion}
                  words={discardable}
                  seen={sinceLive.site.draftChangedAt}
                />
              </section>
            ) : discarded ? (
              <section
                id="discard"
                aria-labelledby="discard-title"
                data-discarded-changes
                className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
              >
                <h2
                  id="discard-title"
                  className="text-app-heading m-0 font-semibold"
                >
                  Changes discarded
                </h2>
                <p className="m-0">
                  {discarder} discarded{' '}
                  {changesInWords(discarded.changes) || 'this draft’s changes'}{' '}
                  {ago(discarded.at)}. That can be put back until the draft is
                  changed again.
                </p>
                <form action={putChangesBack}>
                  {hidden}
                  <PressOnce
                    className={buttonClasses('outline')}
                    busy="Putting them back…"
                  >
                    Put the changes back
                  </PressOnce>
                </form>
              </section>
            ) : null}
          </div>
          {look ? (
            // Before and after: the live version beside the draft, beside
            // What changed and Publish (src/lib/page-view.ts).
            <section
              aria-labelledby="before-after"
              data-before-after
              className="bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-3 border xl:sticky xl:top-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h2
                  id="before-after"
                  className="text-app-heading text-lv-text m-0"
                >
                  {say(
                    site.liveVersion === null ? 'Your page' : 'Before and after'
                  )}
                </h2>
                <a
                  href={viewPath(workspaceId)}
                  data-publish-view
                  className="text-lv-link text-app-small font-semibold underline-offset-4 hover:underline"
                >
                  {say('Earlier versions')}
                </a>
              </div>
              <p className="text-lv-text-2 text-app-small m-0">
                {site.liveVersion === null ? (
                  say(
                    'Nothing is live yet, so there’s no before: this is your page once you publish.'
                  )
                ) : changed ? (
                  // Side by side from sm; below it, one at a time with
                  // the Before / After switch (before-after.tsx).
                  <>
                    <span data-side-by-side className="max-sm:hidden">
                      What visitors see now, version {site.liveVersion}, beside
                      your draft. They scroll together.
                    </span>
                    <span data-one-at-a-time className="sm:hidden">
                      Switch between what visitors see now, version{' '}
                      {site.liveVersion}, and your draft.
                    </span>
                  </>
                ) : (
                  `Nothing has changed since version ${site.liveVersion}, the one visitors see.`
                )}
              </p>
              <BeforeAfter
                before={
                  site.liveVersion === null
                    ? null
                    : viewFramePath(workspaceId, 'live')
                }
                after={viewFramePath(workspaceId, 'draft')}
                live={site.liveVersion}
                draft={site.draftChangedAt}
                beforeLabel={
                  site.status === 'offline'
                    ? `Ready, version ${site.liveVersion}`
                    : `Live now, version ${site.liveVersion}`
                }
              />
            </section>
          ) : null}
        </div>
      </main>
    </>
  );
}
