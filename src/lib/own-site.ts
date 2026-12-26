// What the link settings and Publish know of a site's own pages (#22,
// own-links.ts), read from its draft.
import type { D1Database } from '@cloudflare/workers-types';
import type { Page, Site } from './db.ts';
import { domainsOf } from './domain-store.ts';
import { siteAddress } from './handle.ts';
import type { OwnSite } from './own-links.ts';
import { pageStore } from './page-store.ts';

export async function ownSite(
  db: D1Database,
  {
    workspaceId,
    site,
    pages,
  }: {
    workspaceId: string;
    site: Pick<Site, 'id' | 'handle'>;
    pages: readonly Pick<Page, 'path' | 'title' | 'hidden' | 'removed'>[];
  }
): Promise<OwnSite> {
  const [known, domains] = await Promise.all([
    pageStore(db, { workspaceId }).linkable(site.id),
    domainsOf(db, [site.id]),
  ]);
  const domain = domains.get(site.id)?.hostname;
  return {
    pages: pages
      .filter((page) => !page.removed)
      .map(({ path, title, hidden }) => ({ path, title, hidden })),
    known,
    addresses: [siteAddress(site.handle), ...(domain ? [domain] : [])],
  };
}
