/*
 * Which block a link pasted into the page editor becomes (#12). A YouTube
 * video becomes a video, a Spotify album a player, an Instagram profile a
 * social card, and any other web page a link.
 *
 * Every check is @levuche/ui's own: `isSafeHref` decides whether the text is
 * a link the page may use, the embed parsers (`embedFor` with `youtubeId`,
 * `calendarEmbed`, `ticketsFor`) decide which player takes it, and the
 * social profile addresses (`socialProfileHref`) decide whose profile it is.
 * So a site ui learns to play is picked up here too, and the blocks check
 * the same link again when they draw it. The one list of sites kept here is
 * of booking services (`isBookingPage`, section-links.ts, #249), as ui
 * frames any https page as a booking page.
 *
 * Plain data and functions, so they run in the editor and in tests.
 */
import {
  calendarEmbed,
  embedFor,
  isSafeHref,
  readComponentLink,
  socialProfileHref,
  SOCIAL_PLATFORM_INFO,
  SOCIAL_PLATFORMS,
  ticketsFor,
  youtubeId,
  type EmbedService,
  type SocialPlatform,
} from '@levuche/ui';
import { isBookingPage } from './section-links.ts';
import {
  blockPanel,
  isEditorBlock,
  savedProps,
  type EditorBlockType,
} from './blocks.ts';
import { cleanLink } from './clean-link.ts';

/** One block a pasted link can become, filled in with the link. */
export interface LinkChoice {
  type: EditorBlockType;
  /** The choice's name in the menu, as "YouTube card". */
  label: string;
  /** A line under it in the menu, saying what the block does. */
  hint: string;
  /** What the new block starts with. */
  props: Record<string, unknown>;
}

/** The longest text read as a link; longer is something else. */
const MAX_LINK_LENGTH = 2000;

/**
 * The link in pasted text, or null when the text isn't one link to a web
 * page: words around it, a relative address, or anything ui's `isSafeHref`
 * turns away (javascript:, hidden characters…).
 */
export function linkFromPaste(text: string): string | null {
  const value = text.trim();
  if (!value || value.length > MAX_LINK_LENGTH || /\s/.test(value)) return null;
  if (!/^https?:\/\//i.test(value) || !isSafeHref(value)) return null;
  try {
    // A page on the web has a host with a dot in it.
    // Without the parts the app added to say who shared it (#290).
    return new URL(value).hostname.includes('.') ? cleanLink(value) : null;
  } catch {
    return null;
  }
}

/**
 * The sites whose component links the editor reads: Levuche's public
 * gallery (levuche.com/components) and its dev copy. A component link
 * there is a block and its settings, copied with the gallery's Copy link.
 */
export const COMPONENT_LINK_ORIGINS = [
  'https://levuche.com',
  'https://www.levuche.com',
  'https://dev.levuche.com',
] as const;

/**
 * The block a component link from the gallery adds, with the settings it
 * carries (only those the editor keeps; never a picture), or null when the
 * text isn't one, or names a section the editor doesn't offer yet.
 */
export function componentChoice(text: string): LinkChoice | null {
  const read = readComponentLink(text, COMPONENT_LINK_ORIGINS);
  if (!read || !isEditorBlock(read.id)) return null;
  const props = savedProps(read.id, read.settings) ?? {};
  return {
    type: read.id,
    label: blockPanel(read.id)?.label ?? 'Section',
    hint: 'As shown in the Levuche gallery',
    props,
  };
}

/** The block that plays each service's links. */
const PLAYERS: Record<
  EmbedService,
  { type: EditorBlockType; label: string; hint: string }
> = {
  youtube: {
    type: 'youtube-video',
    label: 'Video',
    hint: 'Plays in your page',
  },
  spotify: {
    type: 'spotify-embed',
    label: 'Spotify player',
    hint: 'Plays in your page',
  },
  soundcloud: {
    type: 'soundcloud-embed',
    label: 'SoundCloud player',
    hint: 'Plays in your page',
  },
  applemusic: {
    type: 'apple-music-embed',
    label: 'Apple Music player',
    hint: 'Plays in your page',
  },
  deezer: {
    type: 'deezer-embed',
    label: 'Deezer player',
    hint: 'Plays in your page',
  },
  tiktok: {
    type: 'tiktok-video',
    label: 'TikTok video',
    hint: 'Plays in your page',
  },
  instagram: {
    type: 'instagram-post',
    label: 'Instagram post',
    hint: 'Shows in your page',
  },
  vimeo: { type: 'link-embed', label: 'Video', hint: 'Plays in your page' },
  loom: { type: 'link-embed', label: 'Video', hint: 'Plays in your page' },
};

/** The player for a link, or null when no player takes it. */
function playerFor(link: string): LinkChoice | null {
  const embed = embedFor(link, { youtubeId });
  if (!embed) return null;
  const { type, label, hint } = PLAYERS[embed.service];
  // The YouTube block keeps the whole link, and plays a Short upright.
  if (embed.service === 'youtube')
    return {
      type,
      label,
      hint,
      props: {
        video: link,
        ...(embed.shape === 'vertical' ? { vertical: true } : {}),
      },
    };
  return { type, label, hint, props: { url: link } };
}

/** An address as two addresses are compared: no www, no trailing slash. */
function sameAddress(a: URL, b: URL) {
  const host = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');
  const path = (url: URL) => url.pathname.replace(/\/+$/, '').toLowerCase();
  return host(a) === host(b) && path(a) === path(b);
}

/**
 * The social profile a link opens, when it's a profile's own address on one
 * of ui's platforms: the platform's address for the handle in the link has
 * to be this same address, so a post, a search or another site isn't taken
 * for a profile.
 */
export function socialProfile(
  link: string
): { platform: SocialPlatform; handle: string } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  // The handle is the last part of the path (instagram.com/name,
  // linkedin.com/in/name), or the first part of the host (name.substack.com).
  const handles = new Set(
    [parts[parts.length - 1], url.hostname.split('.')[0]]
      .filter((part): part is string => Boolean(part))
      .map((part) => {
        try {
          return decodeURIComponent(part).replace(/^@/, '');
        } catch {
          return '';
        }
      })
      .filter(Boolean)
  );
  for (const platform of SOCIAL_PLATFORMS) {
    for (const handle of handles) {
      const profile = socialProfileHref(platform, handle);
      if (profile && sameAddress(new URL(profile), url))
        return { platform, handle };
    }
  }
  return null;
}

/** A link's name in a list of links: the site, without "www.". */
export function linkTitle(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./i, '');
  } catch {
    return link;
  }
}

/** A list of links holding just this one. */
const linkChoice = (link: string, title = linkTitle(link)): LinkChoice => ({
  type: 'link-list',
  label: 'Link',
  hint: 'A button in a list of links',
  props: { links: [{ label: title, href: link }] },
});

/**
 * The blocks pasted text can become, the best first. Empty when it isn't a
 * link; one choice when only one block fits, which the editor adds straight
 * away; more when the creator should pick, which the editor offers in a
 * menu.
 *
 * - A video, song, playlist, post or recording that a player in ui takes:
 *   that player.
 * - A component link from Levuche's gallery: that section, as it was shown.
 * - A public calendar, or an event's ticket page: the calendar or tickets.
 * - A social profile: a card with a follow button, or a link.
 * - A booking service's page (Calendly, Cal.com and the like): a booking
 *   page first, then the choices of any other page.
 * - Any other web page: a link, a card that shows the page's own picture
 *   and title (read from the page once added, #5), a map's directions or a
 *   QR code, since ui can't tell those apart from the address alone. It
 *   isn't offered as a booking page, which would frame a page that isn't
 *   one (#249).
 */
export function linkChoices(text: string): LinkChoice[] {
  const link = linkFromPaste(text);
  if (!link) return [];

  const component = componentChoice(link);
  if (component) return [component];

  const player = playerFor(link);
  if (player) return [player];

  if (calendarEmbed(link))
    return [
      {
        type: 'calendar-embed',
        label: 'Calendar',
        hint: 'Your upcoming events',
        props: { src: link },
      },
    ];
  if (ticketsFor(link))
    return [
      {
        type: 'ticket-embed',
        label: 'Tickets',
        hint: 'The event, with a button to get tickets',
        props: { src: link },
      },
    ];

  const profile = socialProfile(link);
  if (profile) {
    const { name } = SOCIAL_PLATFORM_INFO[profile.platform];
    return [
      {
        type: 'social-card',
        label: `${name} card`,
        hint: 'Your profile, with a follow button',
        props: {
          platform: profile.platform,
          handle: profile.handle,
          href: link,
        },
      },
      linkChoice(link, name),
    ];
  }

  return [
    // Only a booking service's page, which is https (#249).
    ...(isBookingPage(link)
      ? [
          {
            type: 'booking-embed' as const,
            label: 'Booking page',
            hint: 'Opens your booking page in a pop-up',
            props: { src: link },
          },
        ]
      : []),
    linkChoice(link),
    {
      type: 'link-card',
      label: 'Link card',
      hint: 'The page’s picture and title, filled in from the link',
      props: { href: link, title: linkTitle(link) },
    },
    {
      type: 'map-card',
      label: 'Map',
      hint: 'A place, with this link for directions',
      props: { directionsHref: link },
    },
    {
      type: 'qr-code',
      label: 'QR code',
      hint: 'A code people scan to open the link',
      props: { value: link },
    },
  ];
}
