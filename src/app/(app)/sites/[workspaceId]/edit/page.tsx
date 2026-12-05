import type { Metadata } from 'next';
import { isSafeHref, type PageLayouts } from '@levuche/ui';
import { notFound } from 'next/navigation';
import { GuideLink } from '@/components/guide-link';
import { SiteTabs } from '@/components/site-tabs';
import { PrivacyReminder } from '@/components/privacy-reminder';
import { detailsKind, isSellingBlock } from '@/lib/blocks';
import { currentSessionId } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { hasDraftChanges, siteStore } from '@/lib/db';
import { readDesign } from '@/lib/design';
import { keptFiles } from '@/lib/files';
import { policyCount, privacyReminder } from '@/lib/legal';
import { policiesChanged, policyStore } from '@/lib/policy-store';
import { PACKS, packsShown } from '@/lib/packs';
import { ownFiles } from '@/lib/publish';
import {
  loadProducts,
  loadSellingContext,
  sellingSources,
} from '@/lib/selling';
import { needsSellingCheck } from '@/lib/selling/gates';
import { addedByAgents } from '@/lib/selling/sale-note';
import { sellingVisible } from '@/lib/selling/switches';
import { database, getSite, listAddOns, SITE_EDIT } from '@/lib/sites';
import { FreshEditor } from './fresh-editor';
import { PageEditor } from './page-editor';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    block?: string | string[];
    tab?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Edit ${site.name}` };
}

/**
 * The page editor (#20) for a site's home page, under the Page tab.
 * `?block=<id>` opens with that section open, and `?tab=design` on the
 * Design tab, as the publish checks' "Fix" links do. Publish is a sheet in the editor; the publish screen stays for
 * buying the page and for what happened after.
 */
export default async function EditPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const { block, tab } = await searchParams;
  const { site, can, paid, memberNames, packs } = await getSite(workspaceId);
  const db = await database();
  const store = siteStore(db, { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  if (!home) notFound();
  // Prices for the locks in Add a section (#196), only for packs the page
  // can still buy; none when what it owns can't be read (fail closed).
  const pricesWanted =
    packs.known && PACKS.some((pack) => !packs.owned.has(pack));
  const [blocks, layouts, legal, theme, policies, agentChanges, offers] =
    await Promise.all([
      store.blocks(home.id),
      store.layouts(home.id),
      store.legal(site.id),
      store.theme(site.id),
      policyStore(db, { workspaceId }).list(site.id),
      store.agentChanges(site.id, site.livePublishedAt),
      pricesWanted ? listAddOns(workspaceId) : null,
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
  // The products a selling section's picker lists (#188), read only for a
  // page whose selling is visible and that has a selling section: any
  // other page asks Buildbase nothing (rule 14). The editor asks for them
  // itself when a selling section is added.
  const visible = sellingVisible(site, process.env);
  const products =
    visible && blocks.some((one) => isSellingBlock(one.type))
      ? await loadProducts(
          sellingSources({
            serverUrl: buildbase.serverUrl,
            sessionId: await currentSessionId(),
          }),
          workspaceId
        )
      : undefined;
  const remind = privacyReminder(
    blocks.map((one) => one.type),
    legal,
    detailsKind,
    isSafeHref,
    policies
  );

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="page" />
      <main className="px-gutter py-page mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-6">
        <FreshEditor rendered={crypto.randomUUID()}>
          <PageEditor
            workspaceId={workspaceId}
            pageId={home.id}
            frame={home.frame}
            initialDesign={readDesign(theme)}
            initialBlocks={blocks}
            initialLayouts={layouts as PageLayouts}
            initialSelected={typeof block === 'string' ? block : undefined}
            initialTab={tab === 'design' ? 'design' : 'sections'}
            missingFiles={missingFiles}
            readOnly={!can(SITE_EDIT)}
            selling={visible}
            initialProducts={products}
            packs={packsShown(packs, offers)}
            addedByAgents={[...addedByAgents(agentChanges)]}
            heading={<h1 className="text-title m-0">Edit your page</h1>}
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
              status: site.status,
              policies,
              byAgents: agentChanges.length > 0,
              selling,
            }}
          />
        </FreshEditor>
      </main>
    </>
  );
}
