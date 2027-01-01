import { teammatesAtWork } from '@/lib/saved-part';
import type { IAddOnOffer } from '@buildbase/sdk';
import type { Metadata } from 'next';
import { isSafeHref, type PageLayouts } from '@levuche/ui';
import { notFound } from 'next/navigation';
import { GuideLink } from '@/components/guide-link';
import { PrivacyReminder } from '@/components/privacy-reminder';
import { TrackPageStarted } from '@/components/track-outcome';
import { detailsKind, withSavedLayouts } from '@/lib/blocks';
import { addOnOffer, PAGES_FEATURE, priceWords } from '@/lib/billing';
import { aiOpenFor } from '@/lib/ai/open';
import { aiStore } from '@/lib/ai/store';
import { currentSessionId, requireUser } from '@/lib/buildbase';
import { agentsOn, buildbase } from '@/lib/buildbase-config';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { pageStore } from '@/lib/page-store';
import { type PageCard, sitePagesOn } from '@/lib/site-pages';
import { readDesign } from '@/lib/design';
import { previewAddress } from '@/lib/preview-link';
import { siteAddress } from '@/lib/handle';
import { appUrl } from '@/lib/site';
import { keptFiles } from '@/lib/files';
import { policyCount, privacyReminder } from '@/lib/legal';
import { ownSite } from '@/lib/own-site';
import { policiesChanged } from '@/lib/policy-store';
import { ownFiles } from '@/lib/publish';
import { loadSellingContext, sellingSources } from '@/lib/selling';
import { needsSellingCheck } from '@/lib/selling/gates';
import { addedByAgents } from '@/lib/selling/sale-note';
import { waitingRequests } from '@/lib/waiting-requests';
import { membershipPresses, soldTiers } from '@/lib/selling/member-tiers';
import { sellingVisible } from '@/lib/selling/switches';
import { withoutKey } from '@/lib/section-keys';
import {
  database,
  getSite,
  listAddOns,
  SITE_EDIT,
  SITE_PUBLISH,
  sitePolicies,
} from '@/lib/sites';
import { stylePresetStore } from '@/lib/style-preset-store';
import { EditorWithAi } from './editor-with-ai';
import { LogoField } from './logo-field';
import { PageEditor } from './page-editor';
import { PageStrip } from './page-strip';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    page?: string | string[];
    block?: string | string[];
    tab?: string | string[];
    made?: string | string[];
    start?: string | string[];
    setting?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Edit ${site.name}` };
}

/**
 * The page editor (#20) for one of a site's pages, under the Page tab: the
 * one `?page=<id>` names, else the one `?block=` is on, else Home. A site
 * with several pages, or one that may add them, has them in a strip above
 * it (#22). `?block=<id>` opens with that section open, and `?tab=design` on the
 * Design tab, as the publish checks' "Fix" links do; `&setting=<path>` opens
 * one of its settings (#734). `?made=1` is a page
 * a quick copy just made (#1110), and `?start=1` one the form just made,
 * which opens on the Design tab asking for its look first (#18): both count
 * as `site_created`. On a phone the first shows the page itself, since the
 * person has just seen it, and not the list of its sections. Publish is a sheet in the editor; the publish screen stays for
 * buying the page and for what happened after.
 */
export default async function EditPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { page: wanted, block, tab, made, start, setting } = await searchParams;
  const access = await getSite(workspaceId);
  const { site, can, allows, paid, pagesOwned, memberNames, ownerName, guest } =
    access;
  const db = await database();
  const store = siteStore(db, { workspaceId });
  const pages = await store.pages(site.id);
  const shownPages = pages.filter((page) => !page.removed);
  const home = shownPages.find((page) => page.isHome);
  if (!home) notFound();
  const several = shownPages.length > 1;
  const blockPage =
    several && typeof wanted !== 'string' && typeof block === 'string'
      ? await store.blockPage(block)
      : wanted;
  // A page that's gone, or an address typed wrong, opens Home.
  const open = shownPages.find((page) => page.id === blockPage) ?? home;
  const canAddPages = sitePagesOn(process.env);
  const strip = pages.length > 1 || (canAddPages && can(SITE_EDIT));
  // Several pages' price (#6), said before the first one is added.
  const pagesToBuy = canAddPages && !site.showcaseFor && !pagesOwned;
  const [
    saved,
    layouts,
    legal,
    theme,
    policies,
    agentChanges,
    offers,
    teammates,
    presets,
    preview,
    livePages,
    takenPaths,
    wholeDraft,
    own,
    presses,
    askAi,
  ] = await Promise.all([
    store.blocks(open.id),
    store.layouts(open.id),
    store.legal(site.id),
    store.theme(site.id),
    sitePolicies(workspaceId, site.id),
    store.agentChanges(site.id, site.livePublishedAt),
    pagesToBuy ? listAddOns(workspaceId) : null,
    teammatesAtWork(access),
    stylePresetStore(db, { workspaceId }).list(site.id),
    // For Ask an AI agent's third step, only where it shows.
    agentsOn && can(SITE_EDIT) ? store.previewLink(site.id) : null,
    strip ? pageStore(db, { workspaceId }).live(site.id) : [],
    strip ? pageStore(db, { workspaceId }).taken(site.id) : null,
    // What a section sells is checked against every page's, not this one's.
    several ? store.draft(site.id) : null,
    // For links to the site's own pages (#22).
    ownSite(db, { workspaceId, site, pages }),
    // The tiers a section can be for (#383): what Put on sale confirmed.
    membershipPresses(db, site.id),
    // The built-in AI's box (docs/BUILT-IN-AI.md), for whoever may ask it.
    can(SITE_EDIT)
      ? Promise.all([aiStore(db).settings(), requireUser()]).then((asked) =>
          aiOpenFor(...asked)
        )
      : false,
  ]);
  const memberTiers = soldTiers(presses)
    .tiers.filter((tier) => tier.offered)
    .map(({ itemId, id, name }) => ({ itemId, id, name }));
  const live = new Set(livePages.map((page) => page.id));
  const cards = pages.map(
    ({ id, title, path, isHome, hidden, removed, ...words }): PageCard => ({
      id,
      title,
      path,
      isHome,
      hidden,
      removed,
      live: site.status === 'live' && live.has(id),
      shareTitle: words.shareTitle,
      shareDescription: words.shareDescription,
    })
  );
  const blocks = withSavedLayouts(saved);
  // Agents' requests on this page that wait on them, or that their own
  // agent asked, drawn above the section each touches (#786).
  const agentAsks = await waitingRequests([
    {
      workspaceId,
      seat: { isOwner: access.isOwner, canSell: access.allows('sell') },
    },
  ]);
  // Uploaded pictures no longer kept for this page, for Publish's checks.
  const shown = [
    ...ownFiles(readDesign(theme).background),
    ...blocks.flatMap((one) => ownFiles(one.props)),
  ];
  const kept = await keptFiles(db, site.id, shown);
  const missingFiles = shown.filter((id) => !kept.has(id));
  // The selling checks' context (#192), only for a page that sells or has
  // pack sections: a page of free sections reads and asks nothing more.
  const page = wholeDraft ?? { pages: [{ blocks }] };
  const selling = needsSellingCheck(page)
    ? (
        await loadSellingContext({
          db,
          workspaceId,
          site,
          draft: page,
          legal,
          policies,
          paid,
          members: new Set(memberNames.keys()),
          env: process.env,
          sources: sellingSources({
            serverUrl: buildbase.serverUrl,
            sessionId: await currentSessionId(),
          }),
        })
      ).context
    : null;
  const remind = privacyReminder(
    blocks,
    legal,
    detailsKind,
    isSafeHref,
    policies
  );

  return (
    <>
      {made === '1' || start === '1' ? (
        <TrackPageStarted workspaceId={workspaceId} />
      ) : null}
      <main className="px-gutter py-page mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6">
        {strip ? (
          <PageStrip
            workspaceId={workspaceId}
            address={siteAddress(site.handle)}
            pages={cards}
            openId={open.id}
            siteName={site.name}
            taken={[...(takenPaths ?? [])]}
            canEdit={can(SITE_EDIT)}
            canAdd={canAddPages}
            cost={pagesToBuy ? pagesCost(offers, paid) : null}
          />
        ) : null}
        {/* A new editor for each page: nothing of one stays in the next. */}
        <EditorWithAi
          key={open.id}
          rendered={crypto.randomUUID()}
          ask={askAi ? { workspaceId, pageId: open.id } : undefined}
        >
          <PageEditor
            workspaceId={workspaceId}
            pageId={open.id}
            pageQuery={open.isHome ? undefined : open.id}
            frame={open.frame}
            initialDesign={readDesign(theme)}
            initialPresets={presets}
            initialBlocks={blocks}
            initialLayouts={layouts as PageLayouts}
            initialSelected={typeof block === 'string' ? block : undefined}
            initialSetting={typeof setting === 'string' ? setting : undefined}
            initialTab={tab === 'design' ? 'design' : 'sections'}
            initialView={made === '1' ? 'preview' : 'edit'}
            firstLook={start === '1'}
            logo={
              <LogoField
                name={site.name}
                logo={site.image || undefined}
                readOnly={!can(SITE_EDIT)}
              />
            }
            designHelp={<GuideLink guide="brand" />}
            own={own}
            missingFiles={missingFiles}
            readOnly={!can(SITE_EDIT)}
            canPublish={can(SITE_PUBLISH)}
            ownerName={ownerName}
            selling={sellingVisible(site, process.env)}
            canSell={allows('sell')}
            memberTiers={memberTiers}
            withoutSections={withoutKey(process.env)}
            addedByAgents={[...addedByAgents(agentChanges)]}
            agentAsks={agentAsks}
            heading={open.isHome ? 'Edit your page' : `Edit ${open.title}`}
            agent={
              agentsOn && can(SITE_EDIT)
                ? {
                    workspaceId,
                    name: site.name,
                    address: siteAddress(site.handle),
                    mcpUrl: `${appUrl}/mcp`,
                    previewUrl: preview
                      ? previewAddress(site.handle, preview.code)
                      : null,
                    guest,
                  }
                : undefined
            }
            help={<GuideLink guide="editing" />}
            notice={<PrivacyReminder why={remind} workspaceId={workspaceId} />}
            setup={
              site.liveVersion === null && open.isHome
                ? { policies: policyCount(legal, isSafeHref, policies) }
                : undefined
            }
            publishing={{
              published: site.liveVersion !== null,
              changes:
                site.liveVersion !== null &&
                (hasDraftChanges(site) || policiesChanged(policies)),
              paid,
              showcase: Boolean(site.showcaseFor),
              status: site.status,
              policies,
              byAgents: agentChanges.length > 0,
              severalPages: several,
              teammates,
              selling,
            }}
          />
        </EditorWithAi>
      </main>
    </>
  );
}

/** What several pages cost, said where a page is added: free to build. */
function pagesCost(offers: readonly IAddOnOffer[] | null, paid: boolean) {
  const offer = offers ? addOnOffer(offers, PAGES_FEATURE, { paid }) : null;
  const price = offer?.purchasable ? priceWords(offer) : null;
  return `Adding pages is free. Going live with several ${price ? `costs ${price}` : 'takes buying them once'}, when you publish.`;
}
