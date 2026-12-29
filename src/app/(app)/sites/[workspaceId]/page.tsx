import { isSafeHref } from '@levuche/ui';
import { LocalTime } from '@/components/local-time';
import type { Metadata } from 'next';
import Link from 'next/link';
import { after } from 'next/server';
import { Suspense } from 'react';
import { PowerIcon, PublishIcon } from '@/components/app-icons';
import { AffiliateLine } from '@/components/affiliate-line';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { InvitationsWaiting } from '@/components/invitations-waiting';
import { paidWords, paymentHref } from '@/lib/billing';
import { billingHold } from '@/lib/billing-events';
import { bannerToneClasses, chipToneClasses } from '@/lib/app-ui';
import { buttonClasses } from '@/lib/button';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { pageTheme } from '@/lib/page-fonts';
import { firstSteps, hasOwnContent } from '@/lib/first-steps';
import { siteAddress } from '@/lib/handle';
import { domainStore } from '@/lib/domain-store';
import { domainState } from '@/lib/domains';
import { policyCount } from '@/lib/legal';
import { pauseNotice } from '@/lib/moderation';
import { aRole, ROLE, ROLE_LETS_YOU } from '@/lib/permissions';
import { myAffiliate } from '@/lib/my-affiliate';
import { policiesChanged } from '@/lib/policy-store';
import { loadTermsChange, sellingSources } from '@/lib/selling';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { CREATOR_AGREEMENTS } from '@/lib/selling/decisions';
import { sellingRecords } from '@/lib/selling/records';
import { previewSales } from '@/lib/selling/buy';
import { sellsHere } from '@/lib/blocks';
import { sellingNotices } from '@/lib/selling-events';
import { site as levuche } from '@/lib/site';
import { domainsAreOpen } from '@/lib/site-domain';
import { SITE_STATUS } from '@/lib/site-status';
import {
  databases,
  getSite,
  purgeOldSites,
  SITE_EDIT,
  SITE_MANAGE,
  SITE_PUBLISH,
  sitePolicies,
} from '@/lib/sites';
import { ownVisitHref } from '@/lib/visit-marks';
import { setSiteOffline } from './actions';
import { BillingHoldNotice } from './billing-hold-notice';
import { DeletedSite } from './deleted-site';
import { ExampleIdeas } from './example-ideas';
import { FirstSteps } from './first-steps';
import { PageCheck, PageCheckWaiting } from './page-check';
import { PagePreview } from './page-preview';
import { PausedNotice } from './paused-notice';
import { SellingNotices } from './selling-notices';
import { StatsSummary, StatsWaiting } from './stats-summary';
import { TermsChange } from './terms-change';
import { askWho, ReadOnlyNotice } from '@/components/role-notice';
import { WaitingRequests } from '@/components/waiting-requests';
import { PressOnce } from '@/components/press-once';
import { toConfirm, waitingCountWords } from '@/lib/agent/waiting';
import { waitingRequests } from '@/lib/waiting-requests';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams?: Promise<{ done?: string | string[] }>;
};

/**
 * Said once, on landing here from an accepted invitation (#435,
 * `?done=joined`): the role, and what it lets them do.
 */
function joinedWords(
  name: string,
  role: string,
  isOwner: boolean,
  ownerName: string | null
) {
  const lets = ROLE_LETS_YOU[role] ?? '';
  const ask =
    role === ROLE.viewer
      ? ` ${askWho(ownerName)} if you need to change it.`
      : '';
  return `You’re ${aRole(role, isOwner)} on ${name}. ${lets}${ask}`.trim();
}

/** What Agree on the Seller terms sheet did (#198), from `?done=`. */
function termsOutcome(done: string | undefined, version: string | null) {
  const words = CREATOR_SELLING_WORDS.termsChange;
  if (done === 'terms-agreed' && version) return words.agreed(version);
  if (done === 'terms-changed') return words.changedSince;
  if (done === 'terms-failed') return words.failed;
  return null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return {
    title: (await getSite((await params).workspaceId, true)).site.name,
  };
}

const card =
  'font-app bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-4';
// A next step that's about the page's state reads as a warning panel.
const notice = `font-app rounded-app-lg flex flex-col gap-2 p-4 ${bannerToneClasses.warn}`;
const badge =
  'font-app text-app-small inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 font-medium whitespace-nowrap';

/**
 * A site's Home (#25), for creators rather than developers: it answers
 * three things at a glance and nothing else. Is my page up (the status),
 * what should I do next (one card with the screen's one main button, or
 * none when all is done), and what's my link (to copy or share). Everything
 * set once or rarely is in Settings; editing is the Page tab. Under the
 * status, which version visitors see and when it was published (#21,
 * #25). Visits and clicks join as a fourth answer with #27. Then, for
 * editors, the page check (#1650), folded, and a few example pages to
 * borrow sections from (#172).
 */
export default async function SitePage({ params, searchParams }: Props) {
  const {
    site,
    role,
    isOwner,
    can,
    allows,
    paid,
    paidKnown,
    pagesOwned,
    ownerName,
  } = await getSite((await params).workspaceId, true);
  const done = (await searchParams)?.done;
  // Now and then, pages deleted long enough ago go for good (#26).
  after(purgeOldSites);
  if (site.status === 'deleted')
    return <DeletedSite site={site} isOwner={isOwner} />;
  const workspaceId = site.workspaceId;
  const env = await databases();
  const db = env.DB;
  const store = siteStore(db, { workspaceId });
  const editor = can(SITE_EDIT);
  const said = Array.isArray(done) ? done[0] : done;
  // Everything Home shows, asked for at once: the database is a long way
  // from the app, so each read that waits for another adds a quarter of a
  // second. The stats aren't here: StatsSummary comes in when they do.
  const [
    domain,
    paused,
    hold,
    selling,
    { home, blocks },
    legal,
    theme,
    written,
    affiliate,
    termsChange,
    agentAsks,
    agreedTo,
  ] = await Promise.all([
    // Its own domain, once it shows the page, is its link (#591).
    domainStore(db, site.id).get(),
    site.status === 'paused' ? pauseNotice(db, workspaceId, site.id) : null,
    // Taken offline because Buildbase took its payment back (#282).
    site.status === 'offline' ? billingHold(db, workspaceId, site.id) : null,
    // A dispute or a payout the bank turned down (#351): money notices, so
    // only for the owner and admins (`seeSales`). Home still draws if the
    // events can't be read.
    allows('seeSales')
      ? sellingNotices(env, workspaceId, site.id).catch((error: unknown) => {
          console.error(
            JSON.stringify({
              message: 'Could not read the selling notices',
              error: error instanceof Error ? error.message : 'unknown',
            })
          );
          return null;
        })
      : null,
    store.pages(site.id).then(async (pages) => {
      const home = pages.find((page) => page.isHome);
      return { home, blocks: home ? await store.blocks(home.id) : [] };
    }),
    store.legal(site.id),
    store.theme(site.id),
    sitePolicies(workspaceId, site.id),
    // Their own affiliate link, or a line to join, under Your link once the
    // page is live: about the person, so any role sees their own.
    site.status === 'live' ? myAffiliate() : null,
    // A new Seller terms or fee version to agree to (#198), for a page that
    // agreed to the Seller terms before; any other page reads nothing more,
    // the draft included.
    editor
      ? currentSessionId()
          .then((sessionId) =>
            loadTermsChange({
              db,
              workspaceId,
              site,
              draft: () => store.draft(site.id),
              sources: sellingSources({
                serverUrl: buildbase.serverUrl,
                sessionId,
              }),
              env: process.env,
            })
          )
          .catch((error: unknown) => {
            console.error(
              JSON.stringify({
                message: 'Could not check the Seller terms',
                error: error instanceof Error ? error.message : 'unknown',
              })
            );
            return null;
          })
      : null,
    // Agents' requests on this page that wait on them, or that their own
    // agent asked and wait on someone else (#786).
    waitingRequests([
      { workspaceId, seat: { isOwner, canSell: allows('sell') } },
    ]),
    said === 'terms-agreed'
      ? sellingRecords(db, workspaceId).consents(site.id)
      : null,
  ]);
  const domainNow = domain ? domainState(domain) : null;
  const address =
    domain && domainNow === 'live' ? domain.hostname : siteAddress(site.handle);
  const status = SITE_STATUS[site.status];
  // The preview's selling sections at the live version's prices (#1280).
  const previewSold =
    site.liveVersion !== null && blocks.some((block) => sellsHere(block))
      ? previewSales(
          await sellingRecords(db, workspaceId)
            .pinnedSales(site.id, site.liveVersion)
            .catch(() => []),
          `/sites/${workspaceId}`
        )
      : undefined;
  const agentToConfirm = toConfirm(agentAsks);
  const agreedWords = termsOutcome(
    said,
    agreedTo?.filter((one) => one.kind === 'seller-terms').at(-1)?.version ??
      null
  );
  const live = site.status === 'live';
  const offline = site.status === 'offline';
  // A policy published but not on the live page yet counts as a change, as
  // on the Publish screen.
  const changes =
    site.liveVersion !== null &&
    (hasDraftChanges(site) || policiesChanged(written));
  const steps = firstSteps({
    blocks,
    policies: policyCount(legal, isSafeHref, written),
    published: site.liveVersion !== null,
  });

  // The one next step, in order of what matters most: a page taken down,
  // then changes visitors don't see yet, then setting up the rest. A page
  // taken down for its payment says so in its own notice instead.
  const next: 'setup' | 'back-online' | 'publish' | null = !editor
    ? null
    : hold
      ? null
      : offline && can(SITE_MANAGE)
        ? 'back-online'
        : changes && (live || offline) && can(SITE_PUBLISH)
          ? 'publish'
          : steps.some((step) => !step.done) && !paused
            ? 'setup'
            : null;

  return (
    <>
      <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-4 p-4 md:p-6">
        <ScreenHeader title={site.name} actions={<GuideLink guide="sites" />}>
          <div className="flex min-w-0 basis-full flex-col gap-2 md:basis-auto">
            <p className="m-0 flex flex-wrap items-center gap-2">
              <span
                data-status={site.status}
                className={`${badge} ${
                  chipToneClasses[
                    live
                      ? 'live'
                      : site.status === 'unpublished'
                        ? 'draft'
                        : 'plain'
                  ]
                }`}
              >
                {status.label}
              </span>
              {changes && !editor ? (
                <span
                  data-draft-changes
                  className={`${badge} ${chipToneClasses.draft}`}
                >
                  Changes not live yet
                </span>
              ) : null}
              {/* Whether the page is bought (#699), in Settings' words, and
                  the way to Payment there. Said only when Buildbase
                  answered: no answer isn't "Not bought yet". */}
              {paidKnown && allows('seeBought') ? (
                <Link
                  href={paymentHref(workspaceId)}
                  data-paid={paid ? 'yes' : 'no'}
                  className="text-lv-link text-app-small font-semibold underline-offset-4 hover:underline"
                >
                  {paidWords(paid)}
                </Link>
              ) : null}
            </p>
            {site.liveVersion !== null && site.livePublishedAt ? (
              <p
                data-live-version
                className="text-lv-text-2 text-app-small m-0"
              >
                Version {site.liveVersion}, published{' '}
                <LocalTime iso={site.livePublishedAt} />
              </p>
            ) : null}
          </div>
        </ScreenHeader>

        {said === 'joined' ? (
          <p role="status" data-joined className="m-0 font-semibold">
            {joinedWords(site.name, role, isOwner, ownerName)}
          </p>
        ) : !editor ? (
          <ReadOnlyNotice ownerName={ownerName} />
        ) : null}

        <InvitationsWaiting />

        <WaitingRequests
          id="agent-requests"
          title={
            agentToConfirm
              ? waitingCountWords(agentToConfirm)
              : 'What your AI assistant asked'
          }
          items={agentAsks}
        />

        {paused ? (
          <PausedNotice
            workspaceId={workspaceId}
            notice={paused}
            canAppeal={editor}
          />
        ) : null}

        {hold ? (
          <BillingHoldNotice
            workspaceId={workspaceId}
            hold={hold}
            paid={paid}
            canManage={can(SITE_MANAGE)}
            canBuy={allows('buy')}
          />
        ) : null}

        {selling ? (
          <SellingNotices workspaceId={workspaceId} notices={selling} />
        ) : null}

        {agreedWords ? (
          <p role="status" data-terms-outcome className="m-0 font-semibold">
            {agreedWords}
          </p>
        ) : null}

        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            {termsChange ? (
              <TermsChange
                workspaceId={workspaceId}
                change={termsChange}
                canAgree={allows('connectPayouts')}
                termsHref={`${levuche.websiteUrl}/${CREATOR_AGREEMENTS['seller-terms'].docSlug}`}
              />
            ) : null}
            {next === 'setup' ? (
              <FirstSteps workspaceId={workspaceId} steps={steps} />
            ) : next === 'publish' ? (
              <section
                aria-labelledby="next-step"
                data-next="publish"
                className={notice}
              >
                <h2 id="next-step" className="text-app-heading m-0">
                  Your changes aren’t live yet
                </h2>
                <p className="m-0">
                  {offline
                    ? 'Your page is taken down, so visitors see it once an admin puts it back online.'
                    : 'Visitors still see the page as you last published it.'}
                </p>
                <Link
                  href={`/sites/${workspaceId}/publish`}
                  className={buttonClasses('primary', 'self-start')}
                >
                  <PublishIcon />
                  Review and publish
                </Link>
              </section>
            ) : next === 'back-online' ? (
              <form
                action={setSiteOffline}
                aria-labelledby="next-step"
                data-next="back-online"
                className={notice}
              >
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="offline" value="false" />
                <h2 id="next-step" className="text-app-heading m-0">
                  Your page is taken down
                </h2>
                <p className="m-0">
                  Visitors see that it isn&apos;t available. Nothing is deleted,
                  and it comes back at the same link.
                </p>
                <PressOnce
                  busy="Putting it back…"
                  className={buttonClasses('primary', 'self-start')}
                >
                  <PowerIcon />
                  Put back online
                </PressOnce>
              </form>
            ) : null}

            <section aria-labelledby="site-link" className={card}>
              <h2 id="site-link" className="text-app-heading m-0">
                Your link
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
                  <p data-site-address className="m-0 font-medium break-all">
                    {live ? (
                      <a
                        href={ownVisitHref(address)}
                        target="_blank"
                        rel="noopener"
                        className="text-lv-link underline-offset-4 hover:underline"
                      >
                        {address}
                      </a>
                    ) : (
                      address
                    )}
                  </p>
                  <p className="text-lv-text-2 text-app-small m-0">
                    {status.detail}
                  </p>
                </div>
                <CopyAddress
                  address={address}
                  look="quiet"
                  share={live ? (next ? 'outline' : 'primary') : undefined}
                />
              </div>
              <AffiliateLine affiliate={affiliate} />
              {domain && domainNow === 'lapsed' ? (
                <p className="m-0" data-domain-lapsed>
                  Your domain’s year ended, so {domain.hostname} sends visitors
                  to this link.{' '}
                  <Link
                    href={`/sites/${workspaceId}/domain`}
                    className="font-semibold underline"
                  >
                    Turn your domain back on
                  </Link>
                </p>
              ) : null}
            </section>

            {/* The last 7 days, once the page has been live (#461). */}
            {site.liveVersion !== null ? (
              <Suspense
                fallback={
                  <StatsWaiting workspaceId={workspaceId} className={card} />
                }
              >
                <StatsSummary
                  workspaceId={workspaceId}
                  siteId={site.id}
                  className={card}
                />
              </Suspense>
            ) : null}

            {/* What the page still misses (#1650), once it holds something of
                the creator's. A showcase is the creator's to finish. */}
            {editor &&
            !paused &&
            !site.showcaseFor &&
            (site.liveVersion !== null || hasOwnContent(blocks)) ? (
              <Suspense fallback={<PageCheckWaiting />}>
                <PageCheck
                  workspaceId={workspaceId}
                  site={site}
                  written={written}
                  morePages={pagesOwned}
                  selling={allows('seeSales')}
                  ownDomain={allows('ownDomain') && !domain && domainsAreOpen()}
                />
              </Suspense>
            ) : null}

            {editor && !paused ? (
              <ExampleIdeas
                workspaceId={workspaceId}
                sections={blocks.length}
              />
            ) : null}
          </div>

          <aside
            aria-labelledby="home-preview"
            className="bg-lv-surface border-lv-line rounded-app-lg hidden flex-col items-center gap-3 border p-4 xl:sticky xl:top-4 xl:flex"
          >
            <h2
              id="home-preview"
              className="text-app-heading text-lv-text m-0 self-stretch"
            >
              Your page
            </h2>
            <PagePreview
              blocks={blocks}
              frame={home?.frame ?? 'column'}
              sales={previewSold}
              theme={pageTheme(readDesign(theme), blocks)}
            />
            <p className="text-lv-text-2 text-app-small m-0 text-center">
              Your page with your latest changes, as it looks on a phone.
            </p>
          </aside>
        </div>
      </main>
    </>
  );
}
