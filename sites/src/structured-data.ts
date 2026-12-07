// Who a creator page is about, for search engines and AI answers (#321):
// JSON-LD in the page's head naming the creator, their picture and their
// own social accounts, and on the home page the site itself. Products and
// offers come with selling (#183). No React here, so it's tested on its own
// (sites/src/structured-data.test.ts).
import { isSocialPlatform, socialProfileHref } from '@levuche/ui';
import { readyProps } from '../../src/lib/blocks.ts';
import type { PageSnapshot } from '../../src/lib/db.ts';
import { isPaidLink, profile, shareText } from '../../src/lib/sharing.ts';
import type { Located } from './locate.ts';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A full https address on the web, or null. */
function httpsAddress(value: unknown): URL | null {
  if (typeof value !== 'string') return null;
  const url = URL.parse(value.trim());
  return url?.protocol === 'https:' && url.hostname.includes('.') ? url : null;
}

/**
 * The creator's own social accounts on a page, as the live page draws them:
 * the links of its Social icons sections and the profile of each Social
 * card. Sections left off the page and unfinished links are left out (the
 * same `readyProps` the page is drawn with), and so are links that aren't
 * full https addresses, paid or affiliate links and the site's own address.
 * Each account comes once, however its address was written (www, a slash at
 * the end).
 */
export function socialAccounts(
  blocks: PageSnapshot['blocks'],
  base: string
): string[] {
  const own = URL.parse(base)?.hostname;
  const accounts: string[] = [];
  const seen = new Set<string>();
  const add = (href: unknown) => {
    const url = httpsAddress(href);
    if (!url || url.hostname === own) return;
    url.hash = '';
    const key = `${url.hostname.replace(/^www\./, '')}${url.pathname.replace(/\/+$/, '')}${url.search}`;
    if (seen.has(key)) return;
    seen.add(key);
    accounts.push(url.href);
  };
  for (const block of blocks) {
    if (block.type !== 'social-icons' && block.type !== 'social-card') continue;
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length) continue;
    if (block.type === 'social-icons') {
      const links = Array.isArray(props.links) ? props.links : [];
      for (const link of links)
        if (isRecord(link) && !isPaidLink(link.sponsored)) add(link.href);
    } else {
      // As the card links: its own address, else the one its handle makes.
      const { platform, href, handle } = props;
      if (isSocialPlatform(platform))
        add(href ?? socialProfileHref(platform, handle));
    }
  }
  return accounts;
}

/**
 * JSON-LD as a script element, escaped so no words in it (a name with
 * `</script>` in it, say) can end the element or start another: every `<`,
 * `>` and `&` is written as a \u escape, which JSON reads back the same.
 */
export function jsonLdScript(data: unknown): string {
  const json = JSON.stringify(data).replace(
    /[<>&]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
  return `<script type="application/ld+json">${json}</script>`;
}

/**
 * What a live page tells search engines about whose it is: a ProfilePage
 * whose main entity is the creator (the name, tagline and photo of the
 * page's profile section, or of the home page's when it has none, the
 * site's address, and their social accounts on this page), and on the home
 * page the site too (WebSite, with the name its title shows). Nothing on a
 * page that asks not to be listed (`noindex`: a page kept to its link, or a
 * site hidden from search), so it's empty there.
 *
 * Always a Person: nothing a page holds yet says it's a business.
 */
export function creatorJsonLd({
  site,
  page,
  home,
  noindex,
}: {
  site: Pick<Located, 'handle' | 'base'>;
  page: PageSnapshot;
  /** The site's home page (the page itself on the home page). */
  home: PageSnapshot;
  noindex: boolean;
}): string {
  if (noindex) return '';
  const homeUrl = `${site.base}/`;
  const own = profile(page);
  const who = own.name ? own : profile(home);
  const sameAs = socialAccounts(page.blocks, site.base);
  const creator = {
    '@type': 'Person',
    '@id': `${homeUrl}#creator`,
    name: who.name ?? site.handle,
    ...(who.tagline ? { description: who.tagline } : {}),
    ...(who.photo ? { image: who.photo } : {}),
    url: homeUrl,
    ...(sameAs.length ? { sameAs } : {}),
  };
  const graph: Record<string, unknown>[] = [
    {
      '@type': 'ProfilePage',
      url: page.path ? `${site.base}/${page.path}` : homeUrl,
      mainEntity: creator,
    },
  ];
  if (!page.path)
    graph.push({
      '@type': 'WebSite',
      '@id': `${homeUrl}#website`,
      name: shareText(home, site.handle).title,
      url: homeUrl,
    });
  return jsonLdScript({ '@context': 'https://schema.org', '@graph': graph });
}
