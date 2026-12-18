import { teammatesAtWork } from '@/lib/saved-part';
import type { Metadata } from 'next';
import { isSafeHref, type PageLayouts } from '@levuche/ui';
import { notFound } from 'next/navigation';
import { GuideLink } from '@/components/guide-link';
import { PrivacyReminder } from '@/components/privacy-reminder';
import { TrackOnce } from '@/components/track-outcome';
import { detailsKind, withSavedLayouts } from '@/lib/blocks';
import { currentSessionId } from '@/lib/buildbase';
import { agentsOn, buildbase } from '@/lib/buildbase-config';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { pageSample } from '@/lib/example-leftovers';
import { siteAddress } from '@/lib/handle';
import { appUrl } from '@/lib/site';
import { keptFiles } from '@/lib/files';
import { policyCount, privacyReminder } from '@/lib/legal';
import { policiesChanged, policyStore } from '@/lib/policy-store';
import { PACKS, packsShown } from '@/lib/packs';
import { ownFiles } from '@/lib/publish';
import { loadSellingContext, sellingSources } from '@/lib/selling';
import { needsSellingCheck } from '@/lib/selling/gates';
import { addedByAgents } from '@/lib/selling/sale-note';
import { waitingRequests } from '@/lib/waiting-requests';
import { sellingVisible } from '@/lib/selling/switches';
import {
  database,
  getSite,
  listAddOns,
  SITE_EDIT,
  SITE_PUBLISH,
} from '@/lib/sites';
import { SELLING_MANAGE } from '@/lib/permissions';
import { stylePresetStore } from '@/lib/style-preset-store';
import { FreshEditor } from './fresh-editor';
import { PageEditor } from './page-editor';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    block?: string | string[];
    tab?: string | string[];
    made?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Edit ${site.name}` };
}

/**
 * The page editor (#20) for a site's home page, under the Page tab.
 * `?block=<id>` opens with that section open, and `?tab=design` on the
 * Design tab, as the publish checks' "Fix" links do. `?made=1` is a page
 * a quick copy just made (#1110): it counts as `site_created`, as the
 * Brand tab's `?start=1` does for the form. Publish is a sheet in the editor; the publish screen stays for
 * buying the page and for what happened after.
 */
export default async function EditPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { block, tab, made } = await searchParams;
  const access = await getSite(workspaceId);
  const { site, can, paid, memberNames, packs, ownerName } = access;
  const db = await database();
  const store = siteStore(db, { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  if (!home) notFound();
  // Prices for the locks in Add a section (#196), only for packs the page
  // can still buy; none when what it owns can't be read (fail closed).
  const pricesWanted =
    packs.known && PACKS.some((pack) => !packs.owned.has(pack));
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
    previewToken,
  ] = await Promise.all([
    store.blocks(home.id),
    store.layouts(home.id),
    store.legal(site.id),
    store.theme(site.id),
    policyStore(db, { workspaceId }).list(site.id),
    store.agentChanges(site.id, site.livePublishedAt),
    pricesWanted ? listAddOns(workspaceId) : null,
    teammatesAtWork(access),
    stylePresetStore(db, { workspaceId }).list(site.id),
    // For Ask an AI agent's third step, only where it shows.
    agentsOn && can(SITE_EDIT) ? store.previewToken(site.id) : null,
  ]);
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
  const page = { pages: [{ blocks }] };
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
            packs,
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
      {made === '1' ? (
        <TrackOnce name="site_created" trackKey={`${workspaceId}:created`} />
      ) : null}
      <main className="px-gutter py-page mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6">
        <FreshEditor rendered={crypto.randomUUID()}>
          <PageEditor
            workspaceId={workspaceId}
            pageId={home.id}
            frame={home.frame}
            initialDesign={readDesign(theme)}
            initialPresets={presets}
            initialBlocks={blocks}
            initialLayouts={layouts as PageLayouts}
            initialSelected={typeof block === 'string' ? block : undefined}
            initialTab={tab === 'design' ? 'design' : 'sections'}
            missingFiles={missingFiles}
            readOnly={!can(SITE_EDIT)}
            canPublish={can(SITE_PUBLISH)}
            ownerName={ownerName}
            selling={sellingVisible(site, process.env)}
            canSell={can(SELLING_MANAGE)}
            packs={packsShown(packs, offers)}
            addedByAgents={[...addedByAgents(agentChanges)]}
            agentAsks={agentAsks}
            heading="Edit your page"
            agent={
              agentsOn && can(SITE_EDIT)
                ? {
                    workspaceId,
                    name: site.name,
                    address: siteAddress(site.handle),
                    mcpUrl: `${appUrl}/mcp`,
                    previewUrl: previewToken
                      ? `${appUrl}/draft/${previewToken}`
                      : null,
                  }
                : undefined
            }
            help={<GuideLink guide="editing" />}
            notice={<PrivacyReminder why={remind} workspaceId={workspaceId} />}
            setup={
              site.liveVersion === null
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
              teammates,
              sample: pageSample(blocks),
              selling,
            }}
          />
        </FreshEditor>
      </main>
    </>
  );
}
