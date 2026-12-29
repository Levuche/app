// Who a creator page is about, for search engines and AI answers (#321):
// JSON-LD in the page's head naming the creator, their picture and their
// own social accounts, and on the home page the site itself. Products and
// offers come with selling (#183). No React here, so it's tested on its own
// (sites/src/structured-data.test.ts).
import {
  eventSpan,
  isSocialPlatform,
  isTimeZone,
  socialProfileHref,
  type EventTime,
} from '@levuche/ui';
import { readyProps } from '../../src/lib/blocks.ts';
import type { PageSnapshot } from '../../src/lib/db.ts';
import {
  isPaidLink,
  profile,
  searchName,
  withoutMarks,
} from '../../src/lib/sharing.ts';
import type { Located } from './locate.ts';
import { openingHours } from './opening-hours.ts';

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

const words = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

/**
 * The places a page's Map cards name (#1000), as the live page draws them
 * (`readyProps`, so an unfinished one is left out): the name, the address as
 * the creator wrote it, the pin when both numbers are set, and the opening
 * hours that read cleanly. A place with an address and hours is a business
 * people can visit; any other is only a Place, since nothing on the page
 * says it is one.
 */
export function mapPlaces(
  blocks: PageSnapshot['blocks'],
  base: string
): Record<string, unknown>[] {
  return blocks.flatMap((block) => {
    if (block.type !== 'map-card') return [];
    const { props, missing } = readyProps(block.type, block.props);
    const name = words(props.place);
    if (missing.length || !name) return [];
    const address = words(props.address);
    const { lat, lng } = props;
    const hours = openingHours(props.hours);
    return [
      {
        '@type': address && hours.length ? 'LocalBusiness' : 'Place',
        '@id': `${base}/#place-${block.id}`,
        name,
        ...(address ? { address } : {}),
        ...(Number.isFinite(lat) && Number.isFinite(lng)
          ? {
              geo: { '@type': 'GeoCoordinates', latitude: lat, longitude: lng },
            }
          : {}),
        ...(hours.length ? { openingHoursSpecification: hours } : {}),
      },
    ];
  });
}

/**
 * The questions a page answers, from all its Questions and answers sections
 * as the live page draws them: one FAQPage, since a page is one. Null when
 * it answers none.
 */
export function pageQuestions(
  blocks: PageSnapshot['blocks'],
  url: string
): Record<string, unknown> | null {
  const asked = blocks.flatMap((block) => {
    if (block.type !== 'faq-list' || block.props.showWhen) return [];
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length || !Array.isArray(props.items)) return [];
    return props.items.flatMap((item) => {
      const question = isRecord(item) ? words(item.question) : '';
      const answer = isRecord(item) ? words(item.answer) : '';
      return question && answer
        ? [
            {
              '@type': 'Question',
              name: withoutMarks(question),
              acceptedAnswer: {
                '@type': 'Answer',
                text: withoutMarks(answer),
              },
            },
          ]
        : [];
    });
  });
  return asked.length
    ? { '@type': 'FAQPage', '@id': `${url}#questions`, mainEntity: asked }
    : null;
}

/**
 * When an event starts or ends, as schema.org takes it: a day alone for an
 * all-day one, the moment itself when its zone is known, else the time on
 * the clock there.
 */
function eventDate({ wall: at, utc }: EventTime, allDay: boolean): string {
  const wall = new Date(
    Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute, at.second)
  ).toISOString();
  if (allDay) return wall.slice(0, 10);
  return utc === null
    ? wall.slice(0, 19)
    : new Date(utc).toISOString().replace('.000Z', 'Z');
}

/** One event, or null without a name, a day, or a place (or online). */
function eventOf(
  event: Record<string, unknown>,
  creator: Record<string, unknown>
): Record<string, unknown> | null {
  const name = withoutMarks(words(event.title));
  const zone = event.timeZone;
  const span = eventSpan({
    start: words(event.start ?? event.dateTime),
    end: words(event.end) || undefined,
    timeZone: isTimeZone(zone) ? zone : undefined,
    allDay: event.allDay === true,
  });
  if (!name || !span) return null;
  const online = event.online === true;
  const venue = words(event.venue);
  const city = words(event.city);
  const page = httpsAddress(event.href)?.href;
  if (!venue && !city && !(online && page)) return null;
  const image = httpsAddress(event.image)?.href;
  const about = words(event.description);
  return {
    '@type': 'Event',
    name,
    startDate: eventDate(span.start, span.allDay),
    ...(words(event.end)
      ? {
          // An all-day event's end is the day after its last, for calendars.
          endDate: span.allDay
            ? words(event.end).slice(0, 10)
            : eventDate(span.end, false),
        }
      : {}),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: `https://schema.org/${online ? 'Online' : 'Offline'}EventAttendanceMode`,
    location: online
      ? { '@type': 'VirtualLocation', url: page }
      : {
          '@type': 'Place',
          name: venue || city,
          address: [venue, city].filter(Boolean).join(', '),
        },
    ...(about ? { description: withoutMarks(about) } : {}),
    ...(image ? { image } : {}),
    ...(page ? { url: page } : {}),
    organizer: creator,
  };
}

/**
 * The events a page lists, from its Event cards and Events sections as the
 * live page draws them. One with no place, or online with no page of its
 * own, is left out: search engines take neither.
 */
export function pageEvents(
  blocks: PageSnapshot['blocks'],
  creator: Record<string, unknown>
): Record<string, unknown>[] {
  return blocks.flatMap((block) => {
    const listed = block.type === 'event-list';
    if ((!listed && block.type !== 'event-card') || block.props.showWhen)
      return [];
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length) return [];
    const events: unknown[] = listed
      ? Array.isArray(props.data)
        ? props.data
        : []
      : [props];
    return events
      .filter(isRecord)
      .flatMap((event): Record<string, unknown>[] => {
        const one = eventOf(event, creator);
        return one ? [one] : [];
      });
  });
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
 * The way from Home to a page beside it, or inside another ("shop/cakes"),
 * so a result shows the pages' names in place of the address. A page above
 * it that isn't there, or is kept to its link, is passed over.
 */
function breadcrumbs(
  page: PageSnapshot,
  pages: readonly PageSnapshot[],
  base: string,
  name: string
) {
  const parts = page.path.split('/');
  const above = parts.slice(0, -1).flatMap((_, at) => {
    const path = parts.slice(0, at + 1).join('/');
    const one = pages.find((other) => other.path === path && !other.hidden);
    return one ? [one] : [];
  });
  const steps = [
    { name, item: `${base}/` },
    ...[...above, page].map((one) => ({
      name: one.title,
      item: `${base}/${one.path}`,
    })),
  ];
  return {
    '@type': 'BreadcrumbList',
    itemListElement: steps.map((step, at) => ({
      '@type': 'ListItem',
      position: at + 1,
      ...step,
    })),
  };
}

/** Whether a page is about its creator: Home, or one with their profile. */
export const isProfilePage = (page: PageSnapshot) =>
  !page.path || profile(page).name !== null;

/**
 * What a live page tells search engines about whose it is. Home, and any
 * page with a profile section, is a ProfilePage whose main entity is the
 * creator (the name, tagline and photo of the page's profile section, or of
 * the home page's when it has none, the site's address, and their social
 * accounts on this page). Any other page is a plain WebPage by the creator,
 * part of their site. Home names the site too (WebSite, with its short name,
 * `searchName`, and its address as the other name), the others the way to
 * them from Home (`breadcrumbs`). The places its Map cards name
 * (`mapPlaces`) follow, which the page mentions, then the events it lists
 * (`pageEvents`) and the questions it answers (`pageQuestions`). Nothing on a
 * page that asks not to be listed (`noindex`: a page kept to its link, or a
 * site hidden from search), so it's empty there.
 *
 * The creator is always a Person: nothing a page holds yet says they are a
 * business, a map card's place included.
 */
export function creatorJsonLd({
  site,
  page,
  home,
  pages = [home],
  noindex,
}: {
  site: Pick<Located, 'handle' | 'base'>;
  page: PageSnapshot;
  /** The page that says whose site it is: Home, mostly (facePage). */
  home: PageSnapshot;
  /** All the site's pages, for its name and the pages this one is inside. */
  pages?: readonly PageSnapshot[];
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
  const places = mapPlaces(page.blocks, site.base);
  const name = searchName(pages, site.handle);
  const website = {
    '@type': 'WebSite',
    '@id': `${homeUrl}#website`,
    name,
    url: homeUrl,
  };
  const graph: Record<string, unknown>[] = [
    {
      ...(isProfilePage(page)
        ? {
            '@type': 'ProfilePage',
            url: page.path ? `${site.base}/${page.path}` : homeUrl,
            mainEntity: creator,
          }
        : {
            '@type': 'WebPage',
            url: `${site.base}/${page.path}`,
            name: page.title,
            isPartOf: website,
            author: creator,
          }),
      ...(places.length
        ? { mentions: places.map((place) => ({ '@id': place['@id'] })) }
        : {}),
    },
  ];
  if (page.path) graph.push(breadcrumbs(page, pages, site.base, name));
  else
    graph.push({
      ...website,
      alternateName: site.base.replace(/^https?:\/\//, ''),
    });
  graph.push(...places);
  graph.push(
    ...pageEvents(page.blocks, {
      '@type': 'Person',
      '@id': creator['@id'],
      name: creator.name,
      url: homeUrl,
    })
  );
  const questions = pageQuestions(
    page.blocks,
    page.path ? `${site.base}/${page.path}` : homeUrl
  );
  if (questions) graph.push(questions);
  return jsonLdScript({ '@context': 'https://schema.org', '@graph': graph });
}
