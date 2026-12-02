import type { Metadata } from 'next';
import Link from 'next/link';
import { BuyButton } from '@/components/buy-button';
import { CopyAddress } from '@/components/copy-address';
import { GuideLink } from '@/components/guide-link';
import { PrivacyReminder } from '@/components/privacy-reminder';
import { SiteTabs } from '@/components/site-tabs';
import {
  BILLING_MANAGE,
  formatPrice,
  priceValue,
  priceWords,
  whyNotForSale,
} from '@/lib/billing';
import { buttonClasses } from '@/lib/button';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { keptFiles } from '@/lib/files';
import { policiesChanged, policyStore } from '@/lib/policy-store';
import {
  agentChangeLines,
  DESIGN_FIX,
  draftFiles,
  draftPrivacyReminder,
  publishProblems,
} from '@/lib/publish';
import { database, getSite, SITE_EDIT, siteAddOn } from '@/lib/sites';
import { buySite, publishSite } from './actions';
import { PolicyPins } from '../policies/policy-pins';
import { outcome } from './outcome';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    done?: string | string[];
    why?: string | string[];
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
 * and the private link are in Settings, under More.
 */
export default async function PublishPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { done, why } = await searchParams;
  const { site, can, paid } = await getSite(workspaceId);
  const db = await database();
  const store = siteStore(db, { workspaceId });
  const [draft, policies, agentChanges] = await Promise.all([
    store.draft(site.id),
    policyStore(db, { workspaceId }).list(site.id),
    store.agentChanges(site.id, site.livePublishedAt),
  ]);
  const byAgents = draft ? agentChangeLines(agentChanges, draft) : [];
  const changed = hasDraftChanges(site) || policiesChanged(policies);
  const fixes = draft
    ? publishProblems(draft, await keptFiles(db, site.id, draftFiles(draft)))
    : [];
  const remind = draft ? draftPrivacyReminder(draft, policies) : null;
  const editable = can(SITE_EDIT);
  const canPublish = ['unpublished', 'live', 'offline'].includes(site.status);
  const said = outcome(Array.isArray(done) ? done[0] : done, {
    offline: site.status === 'offline',
    paid,
    why: Array.isArray(why) ? why[0] : why,
  });
  const mustBuy = editable && canPublish && !paid && fixes.length === 0;
  const offer = mustBuy ? await siteAddOn(workspaceId) : null;
  const price = offer ? priceWords(offer) : null;
  const cost = offer?.price ? formatPrice(offer.price) : null;
  const hidden = <input type="hidden" name="workspaceId" value={workspaceId} />;
  const address = siteAddress(site.handle);
  const justLive =
    site.status === 'live' && /^(published|live)-\d+$/.test(String(done));

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="page" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0 break-words">Publish</h1>
          <GuideLink guide="publishing" />
        </div>

        <p role="status" className="m-0 font-semibold empty:hidden">
          {said}
        </p>
        {justLive ? (
          <section
            aria-labelledby="live-link"
            data-live-link
            className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
          >
            <h2 id="live-link" className="text-lead m-0 font-semibold">
              Your page is live
            </h2>
            <p className="text-lead m-0 font-semibold break-all">
              <a
                href={`https://${address}`}
                target="_blank"
                rel="noopener"
                className={link}
              >
                {address}
              </a>
            </p>
            <CopyAddress address={address} share="primary" />
          </section>
        ) : null}
        {!editable ? (
          <p className="m-0">
            You can look at this page, but not change it.{' '}
            <Link
              href={`/sites/${workspaceId}/settings?open=versions#versions`}
              className={link}
            >
              See earlier versions
            </Link>
          </p>
        ) : null}

        {byAgents.length ? (
          <section
            aria-labelledby="agent-changes"
            data-agent-changes
            className="border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
          >
            <h2 id="agent-changes" className="text-lead m-0 font-bold">
              Changed by an AI agent
            </h2>
            <p className="m-0">
              Since{' '}
              {site.liveVersion === null
                ? 'you started'
                : `version ${site.liveVersion}`}
              , an AI agent you connected changed these. Look them over before
              you publish: each link shows where it really goes.
            </p>
            <ul className="m-0 flex flex-col gap-3 pl-5">
              {byAgents.map((line) => (
                <li
                  key={`${line.what}:${line.blockId ?? line.label}:${line.page}`}
                  data-agent-change={line.what}
                >
                  <span className="font-semibold">{line.label}</span>
                  {line.what === 'reordered'
                    ? ': sections put in a new order.'
                    : line.what === 'layout'
                      ? ': layout on bigger screens changed.'
                      : line.what === 'site'
                        ? ': changed.'
                        : `${line.page ? ` on ${line.page}` : ''}: ${line.what}.`}{' '}
                  {line.blockId ? (
                    <Link
                      className={link}
                      href={`/sites/${workspaceId}/edit?block=${line.blockId}`}
                    >
                      See it
                    </Link>
                  ) : null}
                  {line.links.length ? (
                    <ul className="text-small m-0 mt-1 flex flex-col gap-1 pl-5">
                      {line.links.map((href) => (
                        <li key={href} className="break-all" data-agent-link>
                          Goes to {href}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="publish-now" className="flex flex-col gap-4">
          <h2 id="publish-now" className="text-lead m-0 font-bold">
            {fixes.length ? 'Needs a fix' : 'Your draft'}
          </h2>
          {editable && canPublish ? (
            <PrivacyReminder why={remind} workspaceId={workspaceId} />
          ) : null}
          {site.status === 'paused' ? (
            <p className="m-0">
              The Levuche team paused this page after a report, so it can&apos;t
              be published.{' '}
              <Link href={`/sites/${workspaceId}`} className={link}>
                See why, and ask us to look again
              </Link>
            </p>
          ) : fixes.length ? (
            <>
              <p className="m-0">
                Fix these, then come back to publish. Nothing changes for
                visitors until you do.
              </p>
              <ul className="m-0 flex flex-col gap-3 pl-5">
                {fixes.map((fix) => (
                  <li key={fix.blockId ?? fix.label} data-needs-fix>
                    <span className="font-semibold">{fix.label}:</span>{' '}
                    {fix.problems.join(' ')}{' '}
                    <Link
                      className={link}
                      href={`/sites/${workspaceId}/edit${fix.blockId ? `?block=${fix.blockId}` : fix.label === DESIGN_FIX ? '?tab=design' : ''}`}
                    >
                      Fix{' '}
                      {fix.blockId || fix.label === DESIGN_FIX
                        ? fix.label.toLowerCase()
                        : 'it'}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="m-0">
                {site.liveVersion === null
                  ? 'Your page isn’t live yet. Publishing puts it at your link for anyone to see.'
                  : changed
                    ? `Your draft has changes that visitors don’t see yet. Version ${site.liveVersion} is live.`
                    : `Nothing has changed since version ${site.liveVersion}.`}
              </p>
              {mustBuy ? (
                <div
                  data-buy
                  className="border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
                >
                  <h3 className="text-lead m-0 font-semibold">
                    Buy your page to publish it
                  </h3>
                  <p className="m-0">
                    Building and the preview link are free. Putting your page at{' '}
                    {siteAddress(site.handle)} for everyone to see takes buying
                    it
                    {price ? `: ${price}` : ''}.
                  </p>
                  {!can(BILLING_MANAGE) ? (
                    <p className="m-0">
                      Ask an admin of this page to buy it. Then you can publish.
                    </p>
                  ) : offer?.purchasable && offer.price && cost ? (
                    <form action={buySite} className="flex flex-col gap-2">
                      {hidden}
                      <BuyButton
                        className={buttonClasses('primary', 'self-start')}
                        value={priceValue(offer.price)}
                        currency={offer.price.currency}
                      >
                        Buy for {cost}
                      </BuyButton>
                      <p className="text-lv-text-2 text-small m-0">
                        You pay on a secure checkout page, then come back here
                        to publish. Your receipt is kept in Settings, under
                        Payment.
                      </p>
                    </form>
                  ) : (
                    <p className="m-0">{whyNotForSale(offer)}</p>
                  )}
                </div>
              ) : editable &&
                canPublish &&
                (site.liveVersion === null || changed) ? (
                <form action={publishSite} className="flex flex-col gap-3">
                  {hidden}
                  {/* The AI agents' changes as listed: publishing stops if there are newer ones. */}
                  <input
                    type="hidden"
                    name="agentSeen"
                    value={agentChanges.at(-1)?.changedAt ?? ''}
                  />
                  <PolicyPins workspaceId={workspaceId} policies={policies} />
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="publish-note" className="font-semibold">
                      Note (optional)
                    </label>
                    <input
                      id="publish-note"
                      name="note"
                      maxLength={200}
                      aria-describedby="publish-note-help"
                      className="min-h-control border-lv-field-border bg-lv-card text-lv-text rounded-tile sm:text-body w-full max-w-xl border-2 px-3 text-base"
                    />
                    <p
                      id="publish-note-help"
                      className="text-lv-text-2 text-small m-0"
                    >
                      What changed, for your version history.
                    </p>
                  </div>
                  <button
                    type="submit"
                    className={buttonClasses('primary', 'self-start')}
                  >
                    Publish
                  </button>
                </form>
              ) : null}
            </>
          )}
        </section>
      </main>
    </>
  );
}
