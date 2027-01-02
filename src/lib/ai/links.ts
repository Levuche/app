// The web pages a person links in what they ask the built-in AI: read by the
// app, through the same guarded fetch a link card uses, and only the ones
// they typed. The AI has no way to open an address itself.
import {
  canFetchLink,
  type FetchOptions,
  fetchLinkText,
  plainText,
} from '../link-details.ts';
import type { ReadLink } from './instructions.ts';

export const MAX_LINKS = 3;
const MAX_LINK_BYTES = 1024 * 1024;
const MAX_LINK_WORDS = 8000;

/**
 * Sites whose owner doesn't let an app read people's pages (Meta's terms):
 * never fetched, and the AI says it couldn't.
 */
const CLOSED = /(^|\.)(instagram|facebook|threads|fb)\.(com|net|me)$/i;

/** The web addresses in `text`, as typed: "https://…", "www.…" or "a.com". */
export function linksIn(text: string): string[] {
  const found = text.match(
    /(?:https?:\/\/|www\.)[^\s<>"'“”]+|\b(?:[a-z0-9-]+\.)+(?:com|in|net|org|io|co|shop|store|app|dev|me|page|site|online|uk|us|ca|au)\b(?:\/[^\s<>"'“”]*)?/gi
  );
  const links = (found ?? []).flatMap((one) => {
    // An email's domain isn't a link to read.
    if (text[text.indexOf(one) - 1] === '@') return [];
    const trimmed = one.replace(/[.,;:!?)\]}]+$/, '');
    const url = URL.parse(`https://${trimmed.replace(/^https?:\/\//i, '')}`);
    return url ? [url.href] : [];
  });
  return [...new Set(links)].slice(0, MAX_LINKS);
}

/** A page's words without its code, menus and footers' scripts. */
export function wordsOf(html: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '';
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(
      /<(script|style|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1\s*>/gi,
      ' '
    )
    // A phone number, an email or a WhatsApp link is often only in the href.
    .replace(
      /<a\b[^>]*\shref\s*=\s*["']?((?:tel:|mailto:|https:\/\/wa\.me\/)[^"'\s>]+)["']?[^>]*>/gi,
      ' $1 '
    );
  // The page's own words can't close the quotes they're handed over in.
  return plainText(`${title} . ${body}`, MAX_LINK_WORDS).replace(
    /<\/?web_page>/gi,
    ''
  );
}

/** Reads the linked pages, each on its own: one that fails says so. */
export async function readLinks(
  ask: string,
  options: FetchOptions = {}
): Promise<ReadLink[]> {
  return Promise.all(
    linksIn(ask).map(async (link): Promise<ReadLink> => {
      const host = URL.parse(link)?.hostname ?? '';
      if (!canFetchLink(link) || CLOSED.test(host))
        return { link, words: null };
      const got = await fetchLinkText(
        link,
        { limit: MAX_LINK_BYTES, accept: 'text/html,text/plain' },
        options
      ).catch(() => null);
      const words = got ? wordsOf(got.text) : '';
      return { link, words: words.length > 20 ? words : null };
    })
  );
}
