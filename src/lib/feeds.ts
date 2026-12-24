/*
 * Reading a feed (#253): the newest items of a blog, a podcast or a YouTube
 * channel, from the XML their sites publish for apps to read (RSS 2.0, the
 * older RSS 1.0, and Atom). A small reader of its own rather than a whole
 * XML one: feeds in the wild are often not quite XML, and only a few plain
 * fields are wanted from each item. It walks the text with indexOf, so a
 * long or a broken feed takes no longer than its length, and it keeps
 * nothing but text and web addresses, checked again before they're saved
 * (live-sections.ts).
 */
import { attributes, plainText, shortened } from './link-details.ts';
import {
  MAX_EXCERPT,
  MAX_ITEM_TITLE,
  secureAddress,
  webAddress,
} from './live-sections.ts';

/** An item of a feed, with whatever of these it has. */
export interface FeedItem {
  title: string;
  href?: string;
  /** When it came out, as an ISO time. */
  at?: string;
  excerpt?: string;
  /** Its picture's address, on its own site. */
  picture?: string;
  /** A podcast episode's audio, its length and its words' page. */
  audioUrl?: string;
  seconds?: number;
  transcriptUrl?: string;
}

/** The most items read before the newest are picked. */
const MAX_READ = 300;
/** How much of an item's own HTML is looked through for a line of text. */
const MAX_BODY = 20_000;

/** One element: its opening tag, and what's inside it. */
interface Element {
  tag: string;
  inner: string;
}

/** Whether the character after a tag's name ends the name. */
const endsName = (char: string | undefined) =>
  char === undefined || /[\s/>]/.test(char);

/**
 * The elements named `name` in `xml`, in order, one inside another left to
 * the outer. A name is matched whole and as written, so `title` isn't
 * `media:title`. An element left open at the end (a feed cut short) is
 * left out.
 */
function elements(xml: string, name: string, max = Infinity): Element[] {
  const found: Element[] = [];
  const open = `<${name}`;
  const close = `</${name}`;
  let at = 0;
  while (found.length < max) {
    const start = xml.indexOf(open, at);
    if (start < 0) break;
    if (!endsName(xml[start + open.length])) {
      at = start + open.length;
      continue;
    }
    const end = xml.indexOf('>', start);
    if (end < 0) break;
    const tag = xml.slice(start, end + 1);
    if (tag.endsWith('/>')) {
      found.push({ tag, inner: '' });
      at = end + 1;
      continue;
    }
    // An element's own words can hold its name inside CDATA.
    let from = end + 1;
    let stop = xml.indexOf(close, from);
    while (stop >= 0) {
      const data = xml.indexOf('<![CDATA[', from);
      if (data < 0 || data > stop) break;
      const past = xml.indexOf(']]>', data);
      if (past < 0) {
        stop = -1;
        break;
      }
      from = past + 3;
      if (stop < from) stop = xml.indexOf(close, from);
    }
    if (stop < 0) break;
    found.push({ tag, inner: xml.slice(end + 1, stop) });
    at = stop + close.length;
  }
  return found;
}

const first = (xml: string, ...names: string[]): Element | undefined => {
  for (const name of names) {
    const [one] = elements(xml, name, 1);
    if (one && (one.inner.trim() || !one.tag.endsWith('/>'))) return one;
  }
  return undefined;
};

/** What an element says: CDATA opened out, and XML's own escapes undone. */
function said(inner: string): string {
  let text = '';
  let at = 0;
  for (;;) {
    const start = inner.indexOf('<![CDATA[', at);
    if (start < 0) return text + unescaped(inner.slice(at));
    const end = inner.indexOf(']]>', start);
    text += unescaped(inner.slice(at, start));
    text += inner.slice(start + 9, end < 0 ? undefined : end);
    if (end < 0) return text;
    at = end + 3;
  }
}

/** XML's five escapes and the numbered ones, once. */
const unescaped = (xml: string) =>
  xml.replace(
    /&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi,
    (whole, ten?: string, hex?: string, name?: string) => {
      if (name)
        return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[
          name.toLowerCase()
        ] as string;
      const code = ten ? parseInt(ten, 10) : parseInt(hex!, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
  );

const textOf = (element: Element | undefined, max: number): string =>
  element
    ? plainText(
        said(element.inner)
          .slice(0, MAX_BODY)
          .replace(/<(script|style)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' '),
        max
      )
    : '';

/**
 * A post's own words in short, without the line WordPress adds after them
 * in a feed ("The post … appeared first on …"), which says nothing of it.
 */
function excerptOf(element: Element | undefined): string {
  const text = textOf(element, MAX_BODY);
  const added = text.lastIndexOf('The post ');
  const own =
    added >= 0 && text.includes(' appeared first on ', added)
      ? text.slice(0, added).trimEnd()
      : text;
  return shortened(own, MAX_EXCERPT);
}

/** A tag's attribute, its escapes undone. */
const attribute = (tag: string, name: string) => {
  const value = attributes(tag).get(name);
  return value === undefined ? undefined : unescaped(value).trim();
};

/** An address in a feed, made whole from the feed's own; web only. */
function address(value: string | undefined, base: string): string | undefined {
  if (!value?.trim()) return undefined;
  return webAddress(URL.parse(value.trim(), base)?.href);
}

/**
 * An address the page loads itself, on https: old feeds still write http
 * for sites that have long answered both, so it's asked for on https.
 */
const secure = (value: string | undefined, base: string) =>
  secureAddress(address(value, base)?.replace(/^http:/i, 'https:'));

/** A feed's date as an ISO time; none from the far future. */
function when(text: string | undefined): string | undefined {
  const time = Date.parse(text?.trim() ?? '');
  if (Number.isNaN(time) || time <= 0 || time > Date.now() + 366 * 86_400_000)
    return undefined;
  return new Date(time).toISOString();
}

/** "3723", "62:03" or "1:02:03" as seconds. */
export function lengthInSeconds(text: string | undefined): number | undefined {
  const value = text?.trim() ?? '';
  if (!/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(value)) return undefined;
  const seconds = value
    .split('.')[0]
    .split(':')
    .reduce((sum, part) => sum * 60 + Number(part), 0);
  return seconds > 0 && seconds < 7 * 86_400 ? seconds : undefined;
}

/** An item's own page: RSS writes it inside, Atom as an attribute. */
function pageOf(item: string, base: string): string | undefined {
  for (const link of elements(item, 'link')) {
    const href = attribute(link.tag, 'href');
    const rel = attribute(link.tag, 'rel') ?? 'alternate';
    if (href && rel === 'alternate') return address(href, base);
    const inside = said(link.inner).trim();
    if (!href && inside) return address(inside, base);
  }
  // A guid is the item's page unless it says it isn't.
  const guid = first(item, 'guid');
  const id = guid ? said(guid.inner).trim() : '';
  return guid &&
    attribute(guid.tag, 'ispermalink') !== 'false' &&
    /^https?:/i.test(id)
    ? address(id, base)
    : undefined;
}

const isPicture = (tag: string) => {
  const type = attribute(tag, 'type') ?? '';
  const medium = attribute(tag, 'medium') ?? '';
  return type
    ? /^image\//i.test(type)
    : medium === 'image' ||
        /\.(jpe?g|png|webp)(\?|$)/i.test(attribute(tag, 'url') ?? '');
};

/** An item's picture: the one it names, else the first in its own words. */
function pictureOf(item: string, base: string): string | undefined {
  const [art] = elements(item, 'itunes:image', 1);
  const named = [
    art && attribute(art.tag, 'href'),
    ...elements(item, 'media:content', 4)
      .filter((one) => isPicture(one.tag))
      .map((one) => attribute(one.tag, 'url')),
    ...elements(item, 'media:thumbnail', 1).map((one) =>
      attribute(one.tag, 'url')
    ),
    ...elements(item, 'enclosure', 3)
      .filter((one) => isPicture(one.tag))
      .map((one) => attribute(one.tag, 'url')),
  ];
  for (const one of named) {
    const found = secure(one, base);
    if (found) return found;
  }
  const body = first(item, 'content:encoded', 'content', 'description');
  const html = body ? said(body.inner).slice(0, MAX_BODY) : '';
  const start = html.search(/<img\s/i);
  if (start < 0) return undefined;
  const end = html.indexOf('>', start);
  return end < 0
    ? undefined
    : secure(attribute(html.slice(start, end + 1), 'src'), base);
}

/** A podcast episode's audio, on https. */
function audioOf(item: string, base: string): string | undefined {
  for (const one of elements(item, 'enclosure', 5)) {
    const type = attribute(one.tag, 'type') ?? '';
    const url = attribute(one.tag, 'url');
    if (
      /^audio\//i.test(type) ||
      /\.(mp3|m4a|aac|ogg|oga|opus|wav)(\?|$)/i.test(url ?? '')
    )
      return secure(url, base);
  }
  return undefined;
}

/** An episode's words as a page or plain text a visitor can open. */
function transcriptOf(item: string, base: string): string | undefined {
  for (const one of elements(item, 'podcast:transcript', 6)) {
    if (/^text\/(html|plain)/i.test(attribute(one.tag, 'type') ?? ''))
      return secure(attribute(one.tag, 'url'), base);
  }
  return undefined;
}

/** Whether `text` is a feed rather than a web page or something else. */
export const isFeed = (text: string) =>
  /<(rss|feed|rdf:RDF)[\s>]/.test(text.slice(0, 5000));

/**
 * The items of the feed in `xml`, newest first; null when it isn't a feed.
 * `url` is where it was read, for addresses written relative to it.
 */
export function readFeed(xml: string, url: string): FeedItem[] | null {
  if (!isFeed(xml)) return null;
  const inRss = elements(xml, 'item', MAX_READ);
  const all = inRss.length ? inRss : elements(xml, 'entry', MAX_READ);
  const items = all.flatMap(({ inner }): FeedItem[] => {
    const title = textOf(first(inner, 'title'), MAX_ITEM_TITLE);
    if (!title) return [];
    const date = first(inner, 'pubDate', 'published', 'dc:date', 'updated');
    const item: FeedItem = {
      title,
      href: pageOf(inner, url),
      at: when(date && said(date.inner)),
      excerpt: excerptOf(
        first(
          inner,
          'description',
          'summary',
          'itunes:summary',
          'content:encoded',
          'content'
        )
      ),
      picture: pictureOf(inner, url),
      audioUrl: audioOf(inner, url),
      seconds: lengthInSeconds(
        said(first(inner, 'itunes:duration')?.inner ?? '')
      ),
      transcriptUrl: transcriptOf(inner, url),
    };
    if (!item.excerpt || item.excerpt === title) delete item.excerpt;
    return [
      Object.fromEntries(
        Object.entries(item).filter(([, value]) => value !== undefined)
      ) as unknown as FeedItem,
    ];
  });
  // Newest first, as nearly every feed already is; one with no dates stays
  // in its own order.
  return items.every((item) => item.at)
    ? items.sort((a, b) => b.at!.localeCompare(a.at!))
    : items;
}

/** The feed a web page names in its head, the posts' before the comments'. */
export function feedInPage(html: string, url: string): string | null {
  const found: { href: string; comments: boolean }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]{0,2000}>/gi)) {
    const rel = (attribute(tag, 'rel') ?? '').toLowerCase().split(/\s+/);
    if (!rel.includes('alternate')) continue;
    if (!/^application\/(rss|atom)\+xml$/i.test(attribute(tag, 'type') ?? ''))
      continue;
    const href = secure(attribute(tag, 'href'), url);
    if (href)
      found.push({
        href,
        comments: /comment/i.test(`${attribute(tag, 'title') ?? ''} ${href}`),
      });
  }
  return (found.find((one) => !one.comments) ?? found[0])?.href ?? null;
}

/** A YouTube channel's id, from its own page. */
export function channelIdInPage(html: string): string | null {
  return (
    /<link[^>]{0,200}\shref="https:\/\/www\.youtube\.com\/(?:channel\/|feeds\/videos\.xml\?channel_id=)(UC[\w-]{22})"/.exec(
      html
    )?.[1] ??
    /"externalId"\s*:\s*"(UC[\w-]{22})"/.exec(html)?.[1] ??
    null
  );
}
