// Counting each link pressed on a live page (#457), with the link's `ping`
// attribute and no script: the Worker adds `ping="/_c/<version>/<key>"` to
// every link in a section, the menu or the footer when it draws a version, and keeps
// a table of what each key is (docs/ANALYTICS.md section 6).
//
// The page is our own React output (renderToStaticMarkup: every attribute
// double-quoted and escaped, no comments), so a small scanner reads it
// exactly and is tested in node, where HTMLRewriter doesn't run.

/** The marks a section's wrapper carries: SiteGrid (beside) and CreatorPage (column). */
const BLOCK_ATTRS = ['data-grid-block', 'data-page-block'] as const;
/** The wrapper around SiteFooter in CreatorPage. */
export const FOOTER_ATTR = 'data-page-footer';
/** On the menu between a site's pages (SiteMenu). */
export const MENU_ATTR = 'data-page-menu';
/** Where a ping is sent, under the site's own address. */
export const PING_PATH = '_c';

/** What one key stands for, kept per version and page. */
export interface LinkEntry {
  blockType: string;
  targetHost: string;
  targetPath: string;
  label: string;
}
export type LinkTable = Record<string, LinkEntry>;

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
]);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);

const decode = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

const escapeAttr = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** A tag's attributes, values decoded. */
function attributes(source: string): Map<string, string> {
  const out = new Map<string, string>();
  const re = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const m of source.matchAll(re))
    out.set(m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? ''));
  return out;
}

/** The kind of link a key's target is, and its host and path, no query. */
export function linkTarget(href: string, base: string) {
  try {
    const url = new URL(href, base);
    if (url.protocol === 'http:' || url.protocol === 'https:')
      return {
        targetHost: url.hostname.toLowerCase(),
        targetPath: url.pathname.slice(0, 200),
      };
    return { targetHost: url.protocol.replace(/:$/, ''), targetPath: '' };
  } catch {
    return { targetHost: '', targetPath: '' };
  }
}

/**
 * A footer link's slot: Levuche's own links say theirs in `utm_campaign`
 * (levucheLink: made_with, logo, terms, privacy, cookies, report); a
 * creator's policy on the site is `policy.<its path>`; any other link of
 * theirs is `link.<n>`, in order.
 */
function footerSlot(href: string, base: string, others: () => number) {
  try {
    const url = new URL(href, base);
    if (url.searchParams.get('utm_source') === 'levuche_page') {
      const slot = url.searchParams.get('utm_campaign') ?? '';
      if (/^[a-z_]{1,20}$/.test(slot)) return slot;
    }
    const site = new URL(base);
    if (url.host === site.host) {
      const sitePath = site.pathname.replace(/\/$/, '');
      const path = url.pathname
        .slice(sitePath.length)
        .replace(/^\/+|\/+$/g, '');
      if (path && /^[a-z0-9-]{1,80}$/.test(path)) return `policy.${path}`;
    }
  } catch {
    // Not an address: counted as one of theirs.
  }
  return `link.${others()}`;
}

/** The key a link is counted under is safe in a path: letters, digits and . _ - */
export const isLinkKey = (key: string) =>
  /^[A-Za-z0-9_-]{1,64}(\.[A-Za-z0-9_-]{1,64}){1,2}$/.test(key);

interface Open {
  name: string;
  block?: string;
  footer?: boolean;
  menu?: boolean;
}

/**
 * Adds a ping to every link in a section, the menu or the footer, and returns the
 * page with them and the table of keys. `n` counts a section's links in
 * order from 0. Skipped: `#` jumps, links outside any of those
 * (the open-in-browser bar), and sections whose id isn't a safe key.
 * `pings: false` draws the same table and leaves the page as it was, for
 * visitors from a country where pings are off (D9).
 */
export function addPings(
  html: string,
  options: {
    version: number;
    /** The site's address, no slash at the end: https://maya.levuche.page */
    base: string;
    /** Each section's block type by its id. */
    blockTypes: Record<string, string>;
    pings?: boolean;
  }
): { html: string; links: LinkTable } {
  const { version, base, blockTypes } = options;
  const pings = options.pings ?? true;
  const prefix = `${new URL(base).pathname.replace(/\/$/, '')}/${PING_PATH}/${version}/`;
  const links: LinkTable = {};
  const counts = new Map<string, number>();
  let footerOthers = 0;
  let menuLinks = 0;
  const stack: Open[] = [];
  let out = '';
  let i = 0;
  // The link being read, for its label.
  let reading: { key: string; text: string; aria: string } | null = null;

  const inside = () => {
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      if (stack[k].block !== undefined) return { block: stack[k].block! };
      if (stack[k].menu) return { menu: true };
      if (stack[k].footer) return { footer: true };
    }
    return null;
  };

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      if (reading) reading.text += html.slice(i);
      out += html.slice(i);
      break;
    }
    if (reading) reading.text += html.slice(i, lt);
    out += html.slice(i, lt);
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      const stop = end === -1 ? html.length : end + 3;
      out += html.slice(lt, stop);
      i = stop;
      continue;
    }
    // Find the tag's end, outside quotes.
    let j = lt + 1;
    let quote = '';
    for (; j < html.length; j += 1) {
      const c = html[j];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") quote = c;
      else if (c === '>') break;
    }
    const tag = html.slice(lt, j + 1);
    i = j + 1;
    const closing = /^<\/([a-zA-Z][\w-]*)/.exec(tag);
    if (closing) {
      const name = closing[1].toLowerCase();
      if (name === 'a' && reading) {
        const entry = links[reading.key];
        if (entry)
          entry.label = (
            reading.aria || decode(reading.text.replace(/<[^>]*>/g, ''))
          )
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 100);
        reading = null;
      }
      const at = stack.map((one) => one.name).lastIndexOf(name);
      if (at !== -1) stack.length = at;
      out += tag;
      continue;
    }
    const opening = /^<([a-zA-Z][\w-]*)([\s\S]*?)(\/?)>$/.exec(tag);
    if (!opening) {
      out += tag;
      continue;
    }
    const name = opening[1].toLowerCase();
    const attrs = attributes(opening[2]);
    let written = tag;
    if (name === 'a' && attrs.has('href')) {
      const href = attrs.get('href')!;
      const where = inside();
      if (where && !href.startsWith('#') && !/^\s*javascript:/i.test(href)) {
        let key = '';
        let blockType = '';
        if (where.block !== undefined) {
          const n = counts.get(where.block) ?? 0;
          counts.set(where.block, n + 1);
          key = `${where.block}.${n}`;
          blockType = blockTypes[where.block] ?? '';
        } else if (where.menu) {
          key = `menu.${menuLinks++}`;
          blockType = 'menu';
        } else {
          key = `footer.${footerSlot(href, base, () => footerOthers++)}`;
          blockType = 'footer';
        }
        if (isLinkKey(key)) {
          links[key] = { blockType, ...linkTarget(href, base), label: '' };
          if (pings && !attrs.has('ping'))
            written = `${tag.slice(0, tag.length - (opening[3] ? 2 : 1)).replace(/\s+$/, '')} ping="${escapeAttr(prefix + key)}"${opening[3] ? ' /' : ''}>`;
          if (!opening[3])
            reading = { key, text: '', aria: attrs.get('aria-label') ?? '' };
        }
      }
    }
    out += written;
    if (opening[3] || VOID.has(name)) continue;
    if (RAW_TEXT.has(name)) {
      const end = html.toLowerCase().indexOf(`</${name}`, i);
      const stop = end === -1 ? html.length : end;
      out += html.slice(i, stop);
      i = stop;
      continue;
    }
    const block = BLOCK_ATTRS.map((one) => attrs.get(one)).find(
      (one) => one !== undefined
    );
    stack.push({
      name,
      ...(block !== undefined ? { block } : {}),
      ...(attrs.has(FOOTER_ATTR) ? { footer: true } : {}),
      ...(attrs.has(MENU_ATTR) ? { menu: true } : {}),
    });
  }
  return { html: out, links };
}

/** A ping's path: `_c/<version>/<key>`, or null. */
export function pingTarget(
  path: string
): { version: number; key: string } | null {
  const m = /^_c\/(\d{1,9})\/([^/]+)$/.exec(path);
  if (!m) return null;
  const key = m[2];
  if (!isLinkKey(key)) return null;
  return { version: Number(m[1]), key };
}
