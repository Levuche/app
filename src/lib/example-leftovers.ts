/*
 * What an example page leaves behind that a creator may publish by mistake
 * (#583, part of #686): links to made-up addresses (example.com, a social
 * profile called "example") and the sample pictures an applied example
 * brings from levuche.com's /examples/. Publish lists the sections that
 * still hold them. It's a warning, not a fix: publishing still works, since
 * a creator may keep a sample picture on purpose.
 */
import { blockPanel } from './blocks.ts';
import type { SiteSnapshot } from './db.ts';
import { PRODUCTION_WEBSITE_URL, websiteUrl } from './site.ts';

export interface ExampleLeftover {
  blockId: string;
  /** The section's name in the editor. */
  label: string;
  /** The page it's on, when the site has several (#1500). */
  page?: { id: string; title: string };
  /** What is still there, in plain words. */
  what: string[];
}

export const SAMPLE_LINK = 'It still links to a made-up example address.';
export const SAMPLE_PICTURE =
  'It still shows a sample picture from Levuche’s examples.';

/** example.com, example.org, example.net and their subdomains. */
const SAMPLE_HOST = /^(?:[a-z0-9-]+\.)*example\.(?:com|org|net)$/i;

/** The social sites an example's links point at, with a made-up profile. */
const SOCIAL_HOST =
  /(?:^|\.)(?:instagram|tiktok|youtube|twitch|pinterest|soundcloud|spotify|facebook|threads|linkedin|twitter|x)\.(?:com|tv|net)$/i;

const SAMPLE_PROFILE = /^\/@?example\/?$/i;

/** Every address in a string, as typed or inside rich text. */
const ADDRESS = /(?:https?:\/\/|mailto:)[^\s"'<>()]+/gi;

/** Whether `href` goes to a made-up example address. */
export function isSampleLink(href: string): boolean {
  const clean = href.replace(/[.,;:!?]+$/, '');
  if (/^mailto:/i.test(clean)) {
    const host = clean.slice(7).split('?')[0].split('@')[1] ?? '';
    return SAMPLE_HOST.test(host);
  }
  const url = URL.parse(clean);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:'))
    return false;
  return (
    SAMPLE_HOST.test(url.hostname) ||
    (SOCIAL_HOST.test(url.hostname) && SAMPLE_PROFILE.test(url.pathname))
  );
}

const SAMPLE_PICTURE_PREFIXES = [
  `${PRODUCTION_WEBSITE_URL}/examples/`,
  `${websiteUrl}/examples/`,
  '/examples/',
];

/** Whether `src` is one of the sample pictures an example brings. */
export function isSamplePicture(src: string): boolean {
  return SAMPLE_PICTURE_PREFIXES.some((prefix) => src.startsWith(prefix));
}

/** Every string inside `value`, however deep. */
function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, out);
  else if (value && typeof value === 'object')
    for (const item of Object.values(value)) strings(item, out);
  return out;
}

/** What a section still holds from an example, in plain words. */
export function sampleContent(props: unknown): string[] {
  const texts = strings(props);
  const what: string[] = [];
  const addresses = texts.flatMap((text) =>
    [...text.matchAll(ADDRESS)].map((match) => match[0])
  );
  if (addresses.some(isSampleLink)) what.push(SAMPLE_LINK);
  if (texts.some(isSamplePicture)) what.push(SAMPLE_PICTURE);
  return what;
}

/** The draft's sections that still hold an example's made-up content. */
export function exampleLeftovers(draft: SiteSnapshot): ExampleLeftover[] {
  const found: ExampleLeftover[] = [];
  const several = draft.pages.length > 1;
  for (const page of draft.pages)
    for (const block of page.blocks) {
      const what = sampleContent(block.props);
      if (what.length)
        found.push({
          blockId: block.id,
          label: blockPanel(block.type)?.label ?? block.type,
          ...(several ? { page: { id: page.id, title: page.title } } : {}),
          what,
        });
    }
  return found;
}
