/*
 * The blocks a creator can put on a page in the editor (#20), and how their
 * settings are read. What each block takes comes from @levuche/ui: its
 * registry entry lists the block's settings, and those drive the editor's
 * settings panel, the checks on what's saved and what the page shows.
 *
 * Plain data and functions, so they run on the server, in the editor and in
 * tests.
 */
import {
  LOOK_SETTINGS,
  SITE_FONTS,
  FONT_CATALOGUE,
  blockInfo as kitBlockInfo,
  cleanSellRef,
  fitsSetting,
  isRichDocText,
  ownFontRefName,
  richTextProblems,
  isAppStoreLink,
  isSafeHref,
  parseRichText,
  sellKind,
  settingDefaults,
  settingShown,
  socialCardNeedsLink,
  type AppStoreName,
  type BlockKind,
  type RichInline,
  socialProfileHref,
  type SocialPlatform,
  type SettingField,
  withItemLayout,
  blockTextParts,
} from '@levuche/ui';
import { cleanLink } from './clean-link.ts';
import { githubProfileShown } from './github-profile-data.ts';
import {
  isLiveType,
  LIVE_SECTIONS,
  LIVE_TYPES,
  liveSectionShown,
} from './live-sections.ts';
import {
  cssScope,
  fitsStyle,
  styleProblems,
  styleTooLong,
} from './custom-style.ts';
import {
  CONTACT_WORDS,
  contactKind,
  countWords,
  fitsContact,
  textLength,
  textLimit,
} from './field-limits.ts';
import { contactAdvice, linkLogin } from './full-link.ts';
import { detailsKindOf } from './legal.ts';
import { ownFontStackName } from './own-font-refs.ts';
import { isPictureAddress } from './pictures.ts';
import { sectionLinkProblems, sectionRuledSettings } from './section-links.ts';
import { BOOKING_CARD } from './selling/calls.ts';
import {
  canBeMembersOnly,
  MEMBERS_ONLY,
  membersOnlyValue,
} from './selling/members-only.ts';
import { MEMBERSHIP_TABLE } from './selling/memberships.ts';
import { SERVICE_CARD } from './selling/services.ts';
import {
  hasProductSetting,
  linksToProduct,
  productRefs,
} from './selling/product-link.ts';
import { CREATOR_SELLING_WORDS } from './selling-copy.ts';
import {
  asksForCode,
  CODE_NEEDS_WEB_LINK,
  codeTarget,
  LOCKED_LINK,
  LOCKED_LINK_SECRETS,
} from './locked-link.ts';

/**
 * The blocks the "Add a section" panel offers, in its order: grouped as ui's
 * registry groups them (section-menu.ts names the groups). Each one draws
 * the same on a live page, which runs no script, as in the editor: no
 * player, form, copy button or anything that waits for a click to work
 * (no-script-sections.test.ts draws each one, and each block a pasted link
 * or an agent adds, to check; the few ui still draws with a script are
 * listed there with their ui issue). Sections that need
 * selling (#28), packs (#32) or script on live pages come later.
 */
export const EDITOR_BLOCKS = [
  'creator-header',
  'social-icons',
  'social-card',
  'save-contact',
  'link-list',
  'link-card',
  'featured-link',
  'action-card',
  'logo-tile',
  'link-chip',
  'app-badges',
  'booking-card',
  'membership-card',
  'collection',
  'site-image',
  'image-grid',
  'text-block',
  'section-heading',
  'quote-block',
  'spacer',
  'testimonials',
  'faq-list',
  'message-card',
  'form-section',
  'contact-form',
  'newsletter-band',
  'map-card',
  'qr-code',
  'local-time',
  'countdown',
  'logo-strip',
  'text-strip',
  'media-kit',
  'stats-row',
  'timeline',
  'goal-tracker',
  'progress-list',
  'reel-grid',
  'image-carousel',
  'before-after',
  'now-playing',
  'tech-stack',
  'discount-code',
  'tile-gallery',
  'video-tile',
  'audio-player',
  'github-profile',
  'top-picks',
  'event-list',
  'event-card',
  'locked-link',
  'latest-videos',
  'latest-posts',
  'podcast-episodes',
  'repo-card',
  'repo-list',
  'package-stats',
  'contribution-graph',
  'live-status',
] as const;

/**
 * The blocks only a pasted link adds (#12): players, calendars, tickets and
 * booking pages. They aren't in the "Add a section" panel, because each one
 * starts from a link (see paste-link.ts). Once on a page they're edited,
 * saved and drawn like any other block; a player plays on the live page
 * itself once a visitor presses its cover (ui 0.30.0, #1223). A pasted link can add some of the
 * panel's blocks too (a link card, a social card, a map, a QR code).
 */
export const LINK_BLOCKS = [
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'amazon-music-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
  'calendar-embed',
  'ticket-embed',
  'booking-embed',
] as const;

/**
 * The players a pasted link adds (paste-link.ts): each plays one service's
 * link, and gets its title and cover read when the link is added (#255):
 * a live page shows the cover until a visitor presses play.
 */
export const PLAYER_BLOCKS = [
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'amazon-music-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
] as const satisfies readonly (typeof LINK_BLOCKS)[number][];

export const isPlayerBlock = (type: string) =>
  (PLAYER_BLOCKS as readonly string[]).includes(type);

/** Every block the editor can put on a page, and save. */
export const OFFERED_BLOCKS = [...EDITOR_BLOCKS, ...LINK_BLOCKS] as const;
export type EditorBlockType = (typeof OFFERED_BLOCKS)[number];

export const isEditorBlock = (type: string): type is EditorBlockType =>
  (OFFERED_BLOCKS as readonly string[]).includes(type);

/**
 * Sections Add a section no longer offers, by type, with the name the editor
 * shows (#1178). A page that already has one keeps drawing it, and its
 * creator can still change or remove it; nobody can add a new one. When a
 * type leaves EDITOR_BLOCKS or LINK_BLOCKS, move it here with its label
 * instead of deleting it: a type that is neither offered nor retired is left
 * off every live page that uses it, without a word.
 * `retired-sections.test.ts` fails when a type that was ever saved goes
 * missing.
 */
export const RETIRED_BLOCKS: Readonly<Record<string, string>> = {};

/**
 * Whether a saved section of this type still draws and can be edited: one
 * Add a section offers, or one it used to (RETIRED_BLOCKS). Adding still
 * goes by isEditorBlock.
 */
export const isSavedBlock = (type: string) =>
  isEditorBlock(type) || Object.hasOwn(RETIRED_BLOCKS, type);

/**
 * The selling sections (#186, #193; pack-row #357; tip-jar #361;
 * service-card #348; pricing-table #346): saved
 * and edited like any block once on a page, but added only on a page whose
 * selling is visible (sellingVisible), as "Not on sale yet": by the creator
 * from Add a section (SELLING_CHOICES in section-menu.ts) or by an AI
 * agent's add_section. The creator picks the product in its settings.
 */
export const SELLING_BLOCKS = [
  'featured-pack',
  'pack-row',
  // A Free download (#365): ui's LeadMagnet with a free product. Without a
  // product it is an email form, which stays out of the editor until the
  // inbox (#29, #343 decision 2), so it is offered only as a selling section.
  'lead-magnet',
  // A Tip jar (#361): sells a tip, pay what you want only.
  'tip-jar',
  // A Service (#348): custom work, with questions and a delivery time.
  'service-card',
  // A Membership (#346): tiers paid by the month or the year.
  'pricing-table',
] as const;
export type SellingBlockType = (typeof SELLING_BLOCKS)[number];

export const isSellingBlock = (type: string): type is SellingBlockType =>
  (SELLING_BLOCKS as readonly string[]).includes(type);

/**
 * The sections that are a plain, free section with a link, and sell once
 * the creator picks a product (#369): the Booking section, whose product is
 * a call. Unlike SELLING_BLOCKS they are offered on every page, and with no
 * product they draw, save and publish as they always did.
 */
export const LINK_OR_SELL_BLOCKS = [BOOKING_CARD] as const;

/** Every section a product can be picked for. */
export type ProductBlockType =
  SellingBlockType | (typeof LINK_OR_SELL_BLOCKS)[number];

/** Whether a product can be picked for this type of section. */
export const takesProduct = (type: string): type is ProductBlockType =>
  isSellingBlock(type) ||
  (LINK_OR_SELL_BLOCKS as readonly string[]).includes(type);

/**
 * Whether a saved section sells: a selling section always, and a Booking
 * section once it has a product.
 */
export const sellsHere = (block: { type: string; props?: unknown }): boolean =>
  isSellingBlock(block.type) ||
  (takesProduct(block.type) &&
    isRecord(block.props) &&
    block.props.sell !== undefined &&
    block.props.sell !== null);

/**
 * A selling section's settings that come with the product, not typed: its
 * price (rule 2: the price shown is the product's), an old price and its
 * saving line, and a checkout on another site (creator pages sell their
 * own products only, rule 3). The panel leaves them out, and an agent that
 * sends one is refused.
 */
export const PRODUCT_SETTINGS: readonly string[] = [
  'price',
  'was',
  'saveLabel',
  'href',
  'newTab',
  'sponsored',
  'nofollow',
  // A Membership's tiers (#346).
  'plans',
];

/**
 * A section's settings as its panel shows them: a Booking section that has
 * a product leaves out its own price, length and booking page (#369), which
 * the product brings. They stay saved, and come back if the product is
 * taken off.
 */
export function panelSettings(
  settings: readonly SettingField[],
  block: { type: string; props?: unknown }
): SettingField[] {
  return settings.filter(
    (field) =>
      isSellingBlock(block.type) ||
      !sellsHere(block) ||
      !(PRODUCT_SETTINGS.includes(field.name) || field.name === 'duration')
  );
}

/**
 * The settings the app owns in a block that can sell: the `sell` ref the
 * sale card writes when the creator picks a product, and the words shown
 * when it can't be bought. Never typed in a panel, never taken from an AI
 * agent, and kept as they are by every save (levuche-selling rule 12: a
 * save that drops `sell` takes a product off sale without a word).
 */
export const APP_OWNED_SETTINGS = ['sell', 'sellLabels'] as const;

/**
 * ui's own entry for a block. A Membership (#346) sells one product whose
 * tiers are its variants, but ui's pricing table takes a product on each
 * plan and none on the section: here it has a `sell` like every other
 * selling section, so a save keeps the pick and Publish checks it.
 */
function blockInfo(type: string): ReturnType<typeof kitBlockInfo> {
  const info = kitBlockInfo(type);
  if (type !== MEMBERSHIP_TABLE || !info) return info;
  const sell = kitBlockInfo(SERVICE_CARD)?.settings.find(
    (field) => field.name === 'sell'
  );
  return sell ? { ...info, settings: [...info.settings, sell] } : info;
}

/** Whether a block takes a product to sell (a `sell` setting in ui). */
const sellsProducts = (type: string) =>
  Boolean(blockInfo(type)?.settings.some((field) => field.type === 'product'));

/** Whether a creator may set a section to be for members only (#383). */
export const takesMembersOnly = (type: string) =>
  isSavedBlock(type) &&
  !isSellingBlock(type) &&
  canBeMembersOnly(type, sellsProducts(type));

/**
 * The details a section shows that the app reads on the server and keeps
 * on it (#1014): a GitHub profile's, read from GitHub (github-profile.ts),
 * and what the other live sections show (#253, live-sections.ts).
 * ui's live props, `data` and when it was read. Like a selling section's
 * `sell`, only the app writes them: a save keeps them as stored.
 */
export const LIVE_SETTINGS = ['data', 'updatedAt'] as const;

/** The sections whose details the app reads and keeps (LIVE_SETTINGS). */
export const READ_BLOCKS: readonly string[] = ['github-profile', ...LIVE_TYPES];

/** The settings the app owns in a block of `type`, which a save keeps. */
export const appOwnedSettings = (type: string): readonly string[] =>
  sellsProducts(type)
    ? APP_OWNED_SETTINGS
    : READ_BLOCKS.includes(type)
      ? LIVE_SETTINGS
      : [];

/** The field types the panel can show. */
const EDITABLE_TYPES: ReadonlySet<SettingField['type']> = new Set([
  'text',
  'longText',
  'link',
  'picture',
  'toggle',
  'choice',
  'number',
  'colour',
  'dateTime',
  'list',
  'group',
]);

/**
 * The shared look fields the panel offers on every block, with the card
 * style (surface: fill, own colour, words and a shadow in that colour),
 * the badge (tag: words, colour, where it sits, tilt and a hide-after
 * date), the live status (presence: Online, Open now and the rest, by
 * hand or from opening hours in a time zone, on the section's picture or
 * card), a heading font of its own (C11) and the section's own custom
 * style (C19, checked and scoped by ui), and when it appears and how its
 * items appear (ui#317, #766), and its own background (app#999). The rest
 * of the look (own colours and the font for words) comes later.
 */
const LOOK_NAMES = [
  'tone',
  'size',
  'radius',
  'align',
  'shadow',
  'surface',
  'tag',
  'presence',
  // A font for the section's words (app#1138), from the same picker.
  'font',
  'headingFont',
  // The section's own style for each kind of its words (ui#466, app#1142):
  // its titles, the lines under them, its paragraphs and the rest, each
  // from one of the page's text styles and any field set over it. Only
  // the kinds of words the section draws are offered (blockTextParts).
  'textStyles',
  // A section's own colour for words set apart (the reference page rebuild).
  'highlightColor',
  'hideOn',
  'overlay',
  // Page states (C14): show a section only after, or only until, a visitor
  // action. Only a live page leaves it out; the editor shows it, marked.
  'showWhen',
  'customCss',
  // Space above and below a section (ui#309, #755). Only a one-column page
  // uses it; the editor says so beside it on a page of tiles.
  'space',
  // When it appears (Already there keeps it still) and how a list's items
  // appear (ui#317, #766). Both on Style; left unset, as before.
  'motion',
  'itemEntrance',
  // Under the pointer and on tap (ui#318, #767): the section's own hover,
  // one each for its card, buttons and rows, and what a tap does. All on
  // Style; left unset, each follows the page's, as before.
  'hover',
  'cardHover',
  'buttonHover',
  'rowHover',
  'tap',
  // Catch the eye (ui#319, #785): a shine or a short wiggle that plays a
  // few times, on one section per page (src/lib/attention.ts). Left unset,
  // nothing plays, as before.
  'attention',
  // The section's own background (ui#393, app#999): a gradient, pattern,
  // picture, layers or a short clip, uploaded on Style. Left unset, the
  // section has none, as before.
  'background',
];

/**
 * A section's own fonts (C11, app#1138): one for its words and one for its
 * headings, picked rather than typed as a font list: a device font, saved
 * as its font list as before, or a family from the free catalogue, saved
 * as its `g:` reference. Left empty, the section takes the page's fonts.
 * The editor draws these as the font picker (isSectionFontField).
 */
const SECTION_FONT_OPTIONS = [
  ...SITE_FONTS.map((font) => font.stack),
  ...FONT_CATALOGUE.map((family) => `g:${family.id}`),
];
const SECTION_FONT_LABELS = Object.fromEntries([
  ...SITE_FONTS.map((font) => [font.stack, font.label]),
  ...FONT_CATALOGUE.map((family) => [`g:${family.id}`, family.family]),
]);

const sectionFont = (field: SettingField): SettingField => ({
  name: field.name,
  label: field.name === 'font' ? 'Font' : 'Heading font',
  type: 'choice',
  options: SECTION_FONT_OPTIONS,
  optionLabels: SECTION_FONT_LABELS,
  help:
    field.name === 'font'
      ? 'Left empty, the page’s font.'
      : 'Left empty, the page’s heading font.',
  panel: field.panel,
});

/** A section's own text styles, for only the kinds of words it draws. */
function ownTextStyles(field: SettingField & { type: 'group' }, type: string) {
  const parts: readonly string[] = blockTextParts(type);
  return {
    ...field,
    default: undefined,
    fields: field.fields.filter((group) => parts.includes(group.name)),
  };
}

/**
 * Where the app reads a section's details from itself, from a setting ui
 * marks `forApp`: a GitHub profile's link (#1014), a channel's, a feed's, a
 * repository's or a package's (#253). That setting is the
 * creator's to fill in, so it goes in the panel and to agents, but never
 * to the page, which draws what the app read (appReadSettings).
 */
const APP_READ_SOURCES: ReadonlySet<string> = new Set([
  'github-user',
  'github-repo',
  'npm-package',
  'channel',
  'feed',
]);

const readByApp = (field: SettingField) =>
  Boolean(field.forApp) &&
  'source' in field &&
  APP_READ_SOURCES.has(field.source ?? '');

/**
 * Settings the server alone reads, by section: a locked link's code (#513),
 * checked where the visitor can't see it. In the panel and for agents, as
 * the app's own reads are, and never on the page.
 */
const SERVER_ONLY: Readonly<Record<string, readonly string[]>> = {
  [LOCKED_LINK]: LOCKED_LINK_SECRETS,
};

/** A section's settings that never reach the page, by name. */
const offThePage = (type: string): string[] => [
  ...(blockInfo(type)?.settings ?? [])
    .filter(readByApp)
    .map((field) => field.name),
  ...(SERVER_ONLY[type] ?? []),
];

/** Keeps the fields the panel can show, inside groups and lists too. */
function editable(
  fields: readonly SettingField[],
  serverOnly: readonly string[] = []
): SettingField[] {
  const shownHere = (field: SettingField) =>
    readByApp(field) || serverOnly.includes(field.name);
  return fields
    .filter(
      (field) =>
        EDITABLE_TYPES.has(field.type) && (!field.forApp || shownHere(field))
    )
    .map((field) => {
      if (field.forApp) {
        const shown: SettingField = { ...field };
        delete shown.forApp;
        return shown;
      }
      return field.type === 'list' && field.fields
        ? { ...field, fields: editable(field.fields) }
        : field.type === 'group'
          ? { ...field, fields: editable(field.fields) }
          : field;
    });
}

/**
 * Settings ui offers that Levuche doesn't fill in yet, left out of the
 * panel until they work: a social card's latest posts wait for #5 (#260).
 */
const NOT_YET: Readonly<Record<string, readonly string[]>> = {
  'social-card': ['postLimit', 'postRatio'],
  // Only for an email form, which the editor doesn't offer (#365).
  'lead-magnet': ['placeholder'],
};

/** Choice words that would promise what isn't there yet (#260). */
const NOT_YET_WORDS: Readonly<
  Record<string, Record<string, Record<string, string>>>
> = {
  'social-card': { tile: { '2x2': 'Large, with your pictures' } },
};

/**
 * What the app asks of a section's settings beyond ui's registry: Events
 * and an Event card need what to show (ui lets an app fetch it from the
 * event's link instead, which this one doesn't), an Action card a link, as
 * it sells nothing here (#1187), and a locked link needs its link, and what
 * its kind of lock asks for (#513). A live section says what link it's read
 * from (#253).
 */
const ASKED_HERE: Readonly<
  Record<
    string,
    Readonly<Record<string, Pick<SettingField, 'required' | 'when' | 'help'>>>
  >
> = {
  'event-list': { data: { required: true } },
  'event-card': {
    title: { required: true },
    start: { required: true },
    href: { help: 'Where visitors get tickets or read more.' },
  },
  'action-card': {
    href: { required: true, help: 'Where the whole card leads.' },
  },
  'latest-videos': {
    channel: {
      help: 'Your YouTube channel’s link, such as https://www.youtube.com/@name.',
    },
  },
  'latest-posts': {
    feed: {
      help: 'Your blog’s link. If that doesn’t work, try it with /feed on the end.',
    },
  },
  'podcast-episodes': {
    feed: {
      // words-ok: RSS. It’s what the button is called where they upload episodes.
      help: 'Your podcast’s link from where you upload your episodes. It’s often called the RSS feed.',
    },
  },
  'repo-list': {
    profile: { help: 'Shows its own repositories with the most stars.' },
  },
  [LOCKED_LINK]: {
    href: {
      required: true,
      help: 'Where it leads. Behind a code, it stays off your page until the code is right.',
    },
    code: {
      required: true,
      when: { field: 'mode', is: ['code'] },
      help: 'What visitors type to open the link. Capital letters don’t matter.',
    },
    minAge: { when: { field: 'mode', is: ['age'] } },
    message: { when: { field: 'mode', is: ['warning'] } },
  },
};

/** A block's fields without what isn't there yet, in honest words. */
function forNow(type: string, fields: SettingField[]): SettingField[] {
  const left = NOT_YET[type] ?? [];
  const words = NOT_YET_WORDS[type] ?? {};
  const hides = EMPTY_HIDES[type] ?? {};
  const asked = ASKED_HERE[type] ?? {};
  return fields
    .filter((field) => !left.includes(field.name))
    .map((field) =>
      asked[field.name]
        ? ({ ...field, ...asked[field.name] } as SettingField)
        : field
    )
    .map((field) =>
      field.type === 'choice' && words[field.name]
        ? {
            ...field,
            optionLabels: { ...field.optionLabels, ...words[field.name] },
          }
        : field.type === 'text' && hides[field.name]
          ? ({
              ...field,
              help: hides[field.name].help,
              keepsEmpty: true,
              ...(hides[field.name].unsetShows
                ? { unsetShows: hides[field.name].unsetShows }
                : {}),
            } as SettingField)
          : field
    );
}

/**
 * Optional text settings where an empty value is kept as typed and means
 * "show none" (B1): a membership card's period, so a one-time price shows
 * no "/ month". An agent may send "" or null for one, and it's saved empty
 * rather than refused. `unsetShows`, where a section still fills in its own
 * words when one is left out, is that word in English, which the editor's
 * box shows until the creator types or clears it. Since ui #228 (Levuche/ui
 * issue #164) a membership card left without a period shows none too, so it
 * has no `unsetShows`.
 */
const EMPTY_HIDES: Readonly<
  Record<
    string,
    Readonly<Record<string, { help: string; unsetShows?: string }>>
  >
> = {
  'membership-card': {
    period: {
      help: 'Leave it empty for a one-time price, or type "month" for one that repeats.',
    },
  },
};

/**
 * The words a section writes itself for `field` when it's left out, where
 * clearing it shows none (EMPTY_HIDES), for the editor's box. Undefined for
 * every other field.
 */
export const unsetShows = (field: SettingField): string | undefined =>
  (field as { unsetShows?: string }).unsetShows;

/** Whether an empty value of `field` is kept as typed (EMPTY_HIDES). */
export const keepsEmpty = (field: SettingField): boolean =>
  Boolean((field as { keepsEmpty?: boolean }).keepsEmpty);

/** Whether an empty `name` on a `type` section shows none (EMPTY_HIDES). */
export const emptyHides = (type: string, name: string): boolean =>
  Boolean(EMPTY_HIDES[type]?.[name]);

export interface BlockPanel {
  /** The block's name in the editor, from its summary. */
  label: string;
  kind: BlockKind;
  /** What the block shows, in panel order. */
  settings: SettingField[];
  /**
   * How the block looks. Unset, each block keeps its own default, so these
   * fields have none here.
   */
  look: SettingField[];
  /**
   * The block's own words (ui's `words` settings, as a form's button or its
   * field labels), typed in place on the preview rather than in the panel.
   * Kept on save and on the page like the panel's own fields.
   */
  typed: SettingField[];
}

const LABELS: Record<EditorBlockType, string> = {
  'creator-header': 'Profile',
  'social-icons': 'Social icons',
  'link-list': 'Links',
  'text-block': 'Text',
  'site-image': 'Picture',
  'youtube-video': 'Video',
  'spotify-embed': 'Spotify',
  'soundcloud-embed': 'SoundCloud',
  'apple-music-embed': 'Apple Music',
  'deezer-embed': 'Deezer',
  'amazon-music-embed': 'Amazon Music',
  'tiktok-video': 'TikTok video',
  'instagram-post': 'Instagram post',
  'link-embed': 'Player',
  'calendar-embed': 'Calendar',
  'ticket-embed': 'Tickets',
  'social-card': 'Social card',
  'booking-embed': 'Booking page',
  'map-card': 'Map',
  'qr-code': 'QR code',
  'link-card': 'Link card',
  'save-contact': 'Save contact',
  'featured-link': 'Featured link',
  'action-card': 'Action card',
  'logo-tile': 'Logo tile',
  'link-chip': 'Link chip',
  'app-badges': 'App badges',
  'booking-card': 'Booking',
  'membership-card': 'Membership card',
  collection: 'Collection',
  'image-grid': 'Picture grid',
  'section-heading': 'Heading',
  'quote-block': 'Quote',
  spacer: 'Space',
  testimonials: 'Testimonials',
  'faq-list': 'Questions and answers',
  'message-card': 'Message button',
  'form-section': 'Form',
  'contact-form': 'Contact form',
  'newsletter-band': 'Newsletter sign-up',
  'local-time': 'Local time',
  countdown: 'Countdown',
  'logo-strip': 'Logo strip',
  'text-strip': 'Scrolling words',
  'media-kit': 'Media kit',
  'stats-row': 'Big numbers',
  timeline: 'Timeline',
  'goal-tracker': 'Goal',
  'progress-list': 'Progress bars',
  'reel-grid': 'Reel grid',
  'image-carousel': 'Pictures to swipe',
  'before-after': 'Before and after',
  'now-playing': 'Now playing',
  'tech-stack': 'Tools I use',
  'discount-code': 'Discount code',
  'tile-gallery': 'Tile gallery',
  'video-tile': 'Video tile',
  'audio-player': 'Audio player',
  'github-profile': 'GitHub profile',
  'top-picks': 'Top picks',
  'event-list': 'Events',
  'event-card': 'Event card',
  'locked-link': 'Locked link',
  'latest-videos': 'Latest videos',
  'latest-posts': 'Latest posts',
  'podcast-episodes': 'Podcast episodes',
  'repo-card': 'Repository',
  'repo-list': 'Repositories',
  'package-stats': 'Package stats',
  'contribution-graph': 'Contributions',
  'live-status': 'Live status',
};

/**
 * A block's settings panel, or undefined for a block the app doesn't
 * save. A section that is no longer offered (RETIRED_BLOCKS) still has one,
 * so pages that have it keep drawing it. A selling section's panel leaves
 * out what comes with its product.
 */
export function blockPanel(type: string): BlockPanel | undefined {
  const selling = isSellingBlock(type);
  const info = isSavedBlock(type) || selling ? blockInfo(type) : undefined;
  if (!info) return undefined;
  return {
    label:
      type === 'pack-row'
        ? CREATOR_SELLING_WORDS.section.row.name
        : type === 'lead-magnet'
          ? CREATOR_SELLING_WORDS.section.free.name
          : type === 'tip-jar'
            ? CREATOR_SELLING_WORDS.section.tip.name
            : type === 'service-card'
              ? CREATOR_SELLING_WORDS.section.service.name
              : type === 'pricing-table'
                ? CREATOR_SELLING_WORDS.section.membership.name
                : selling
                  ? CREATOR_SELLING_WORDS.section.name
                  : (LABELS[type as EditorBlockType] ?? RETIRED_BLOCKS[type]),
    kind: info.kind,
    settings: forNow(type, editable(info.settings, SERVER_ONLY[type])).filter(
      (field) => !selling || !PRODUCT_SETTINGS.includes(field.name)
    ),
    look: LOOK_SETTINGS.filter((field) => LOOK_NAMES.includes(field.name)).map(
      (field) =>
        (field.name === 'headingFont' || field.name === 'font'
          ? sectionFont(field)
          : field.name === 'textStyles' && field.type === 'group'
            ? ownTextStyles(field, type)
            : { ...field, default: undefined }) as SettingField
    ),
    typed: info.settings.filter((field) => field.type === 'words'),
  };
}

/** Whether a saved `sell` ref names one of the creator's own items. */
const isCreatorProduct = (ref: unknown) => {
  const clean = cleanSellRef(ref);
  return clean !== null && sellKind(clean) === 'item';
};

/**
 * Whether a section sells: linked to a real product by any of its product
 * settings, at any depth (src/lib/selling/product-link.ts). The one check
 * for every section, so one ui adds later with a product setting needs
 * nothing here. A typed price with no product isn't a sale.
 */
export function sellsProduct(type: string, props: unknown): boolean {
  const settings = blockInfo(type)?.settings ?? [];
  return linksToProduct(settings, props, isCreatorProduct);
}

/**
 * Whether a section sells or collects visitors' details, from its registry
 * entry and its saved settings, for the reminder to add a Privacy policy
 * (#10). A section that can sell counts only once it's linked to a product
 * (B4). Any block ui knows, offered in the editor or not.
 */
export function detailsKind(block: { type: string; props?: unknown }) {
  const info = blockInfo(block.type);
  const linked =
    info && hasProductSetting(info.settings)
      ? sellsProduct(block.type, block.props)
      : undefined;
  return detailsKindOf(info, linked);
}

/** What a new block of `type` starts with: empty lists, nothing made up. */
export function newBlockProps(
  type: EditorBlockType | SellingBlockType
): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const field of blockPanel(type)?.settings ?? []) {
    if (field.type === 'list' && field.required) props[field.name] = [];
  }
  return props;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * On a live page the profile's name is its one h1, so every other section's
 * title is an h2 under it, not ui's usual h3 (#287). Only blocks whose
 * heading level the app sets (the registry's `appOnly`) take one. In the
 * editor they keep ui's own, as the page sits inside the editor's headings.
 */
export const sectionHeading = (
  type: string,
  inEditor: boolean
): { headingAs?: 'h2' } =>
  !inEditor && blockInfo(type)?.appOnly.includes('headingAs')
    ? { headingAs: 'h2' }
    : {};

/** The longest a block's saved settings can be, as JSON. */
export const MAX_PROPS_LENGTH = 20_000;

/**
 * What's saved for a block: only the fields its panel has, the words typed
 * in place on the preview (`typed`), and the ones the app owns
 * (appOwnedSettings), as plain JSON.
 * Null when it isn't an object, a setting holds more than it takes
 * (lengthProblems, #261) or the whole is too long (saveProblem says
 * which). Values are checked again, one by one, when the page is drawn
 * (readyProps), so a half-typed link is kept in the draft without ever
 * reaching the page.
 */
export function savedProps(
  type: string,
  given: unknown
): Record<string, unknown> | null {
  const panel = blockPanel(type);
  if (!panel || !isRecord(given)) return null;
  const props = withItemLayout(type, given);
  const names = new Set([
    ...[...panel.settings, ...panel.look, ...panel.typed].map((f) => f.name),
    ...appOwnedSettings(type),
    // Who sees it (#383), whatever the section: a save that sends it keeps
    // it, and one that sends none means everyone.
    MEMBERS_ONLY,
  ]);
  const who = props[MEMBERS_ONLY];
  if (who !== undefined && who !== null && !membersOnlyValue(who)) return null;
  const kept = Object.fromEntries(
    Object.entries(props).filter(
      ([name, value]) =>
        names.has(name) &&
        value !== undefined &&
        !(name === MEMBERS_ONLY && value === null)
    )
  );
  if (lengthProblems(type, kept).length) return null;
  const json = JSON.stringify(kept);
  if (json.length > MAX_PROPS_LENGTH) return null;
  return JSON.parse(json);
}

/**
 * A creator's save of a block that can sell, or one whose details the app
 * reads (READ_BLOCKS), with the settings the app owns (appOwnedSettings)
 * as `stored` has them, whatever the save sent: the panel never types
 * them, a save that drops them would take a product off sale (rule 12),
 * and one that sends its own would put a product on the page without a
 * pick (#188), or a GitHub profile GitHub never answered with. Other
 * blocks come back as they are.
 */
export function keepAppOwned(
  type: string,
  saved: Record<string, unknown>,
  stored: Record<string, unknown>
): Record<string, unknown> {
  const owned = appOwnedSettings(type);
  if (!owned.length) return saved;
  const kept = { ...saved };
  for (const name of owned) {
    if (stored[name] === undefined) delete kept[name];
    else kept[name] = stored[name];
  }
  return kept;
}

/**
 * Sections as saved, with a retired `columns` setting (testimonials,
 * picture grid, reels, product grid, top picks) read as the same item
 * layout (ui's `withItemLayout`), so the editor shows what the page draws.
 * readyProps and savedProps do the same, so a page saved before ui's item
 * layouts draws as it did and keeps its grid when next saved.
 */
export function withSavedLayouts<T extends { type: string; props: unknown }>(
  blocks: readonly T[]
): T[] {
  return blocks.map((block) =>
    isRecord(block.props)
      ? { ...block, props: withItemLayout(block.type, block.props) }
      : block
  );
}

/** Why savedProps refused a block's settings, for the editor to say. */
export const saveProblem = (type: string, props: unknown) =>
  lengthProblems(type, props)[0] ?? 'This section holds too much to save.';

/** A string typed into a block, with its field and where it sits. */
type Typed = { field: SettingField; value: string; where: string };

/**
 * Every string typed into `value`, at any depth: `where` says where a
 * nested one sits, as " in contact card" or " in question 2".
 */
function typedValues(
  fields: readonly SettingField[],
  value: Record<string, unknown>,
  where = ''
): Typed[] {
  return fields.flatMap((field): Typed[] => {
    const own = value[field.name];
    if (typeof own === 'string') return [{ field, value: own, where }];
    if (field.type === 'group' && isRecord(own))
      return typedValues(
        field.fields,
        own,
        ` in ${field.label.toLowerCase()}${where}`
      );
    if (field.type !== 'list' || !Array.isArray(own)) return [];
    const item = field.itemLabel ?? 'Item';
    return own.flatMap((entry, i): Typed[] => {
      if (field.fields)
        return isRecord(entry)
          ? typedValues(
              field.fields,
              entry,
              ` in ${item.toLowerCase()} ${i + 1}${where}`
            )
          : [];
      return typeof entry === 'string'
        ? [
            {
              field: {
                name: field.name,
                label: `${item} ${i + 1}`,
                type: field.of ?? 'text',
              } as SettingField,
              value: entry,
              where: ` in ${field.label.toLowerCase()}${where}`,
            },
          ]
        : [];
    });
  });
}

/**
 * Words longer than their setting takes (TEXT_LIMITS, #261), as "Name is
 * 3,000 characters long. Keep it to 300.", one line per setting. The
 * editor's boxes stop there, so only another way in (an AI agent, a
 * script calling the save action) gets here.
 */
export function lengthProblems(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return typedValues([...panel.settings, ...panel.look], props).flatMap(
    ({ field, value, where }) => {
      const limit = textLimit(field);
      const length = textLength(value);
      if (limit === undefined || length <= limit) return [];
      // Custom style says how far over it is, in ui's words (#728).
      const scope = cssScope(field);
      const over = scope ? styleTooLong(value, scope, limit) : null;
      return [
        over
          ? `${field.label}${where}: ${over}`
          : `${field.label}${where} is ${countWords(length)} characters long. Keep it to ${countWords(limit)}.`,
      ];
    }
  );
}

/**
 * A list inside a group sent with more items than it takes, as a card's
 * media with four pictures where a fan takes three (C4): the page shows
 * the first ones only, so say so.
 */
function groupListProblems(
  fields: readonly SettingField[],
  props: Record<string, unknown>
): string[] {
  return fields.flatMap((field) => {
    const value = props[field.name];
    if (field.type !== 'group' || !isRecord(value)) return [];
    return field.fields.flatMap((part) => {
      const sent = value[part.name];
      return part.type === 'list' &&
        part.max !== undefined &&
        Array.isArray(sent) &&
        sent.length > part.max
        ? [
            `“${field.name}” (${field.label}): “${part.name}” (${part.label}) takes at most ${part.max} items.`,
          ]
        : [];
    });
  });
}

/**
 * Email addresses and phone numbers that ui's checkers refuse, as
 * "“not an email” for email in contact card isn’t an email address…".
 * The card would leave them out without a word.
 */
function contactProblems(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): string[] {
  return typedValues(fields, value).flatMap(
    ({ field, value: typed, where }) => {
      const kind = contactKind(field);
      const shown = typed.trim();
      return kind && shown && !fitsContact(kind, shown)
        ? [
            `“${shown.slice(0, 60)}” for ${field.label.toLowerCase()}${where} ${CONTACT_WORDS[kind]}`,
          ]
        : [];
    }
  );
}

/** Addresses on the page: a link must be safe, a picture on https. */
function fitsValue(field: SettingField, value: unknown): boolean {
  if (field.type === 'picture') return isPictureAddress(value);
  // "https://name@mail.com" opens mail.com's home page, not the address.
  if (field.type === 'link')
    return isSafeHref(value as string) && !linkLogin(value as string);
  // Custom style (C19) draws only when ui finds nothing to change in it.
  const scope = cssScope(field);
  if (scope)
    return (
      typeof value === 'string' &&
      value.trim() !== '' &&
      fitsStyle(value, scope)
    );
  if (field.type === 'text' || field.type === 'longText')
    return typeof value === 'string' && value.trim() !== '';
  if (field.type === 'number' && wholeOnly(field) && !Number.isInteger(value))
    return false;
  // One of the page's own uploaded fonts (C11): a section's font as that
  // font's list, a text style's font as "u:<name>" (own-font-refs.ts).
  // Whether the page has a font of that name is the caller's to check
  // (ownFontProblems); a name it hasn't draws in the fonts after it.
  if (field.type === 'choice' && field.options === SECTION_FONT_OPTIONS)
    return Boolean(ownFontStackName(value)) || fitsSetting(field, value);
  if (isTextStyleFamily(field) && ownFontRefName(value)) return true;
  return fitsSetting(field, value);
}

/**
 * Whether a field is a text style's font (ui's TEXT_STYLE_FIELDS): the one
 * that takes free fonts, and so the page's own. A button style's font
 * (ui's button-style.ts) takes neither.
 */
const isTextStyleFamily = (field: SettingField) =>
  field.name === 'family' &&
  field.type === 'choice' &&
  field.options.includes('heading') &&
  field.options.includes('text') &&
  field.options.some((option) => String(option).startsWith('g:'));

/**
 * How a font setting names one of the page's own uploaded fonts, for the
 * settings that take one: a section's font or heading font by its name
 * ('name'), a text style's font as "u:" and its name ('ref'). Null for
 * every other setting.
 */
export const ownFontNaming = (field: SettingField): 'name' | 'ref' | null =>
  field.type === 'choice' && field.options === SECTION_FONT_OPTIONS
    ? 'name'
    : isTextStyleFamily(field)
      ? 'ref'
      : null;

type NumberField = Extract<SettingField, { type: 'number' }>;

/**
 * A number field that steps in whole numbers, such as stars or rows, takes
 * no fractions: the page would draw 2.5 rows (#257).
 */
const wholeOnly = (field: NumberField) =>
  field.step !== undefined &&
  Number.isInteger(field.step) &&
  (field.min === undefined || Number.isInteger(field.min));

/** What a number field takes, as "a whole number from 1 to 5". */
function numberWords(field: NumberField): string {
  const kind = wholeOnly(field) ? 'a whole number' : 'a number';
  if (field.min !== undefined && field.max !== undefined)
    return `${kind} from ${field.min} to ${field.max}`;
  if (field.min !== undefined) return `${kind} of at least ${field.min}`;
  if (field.max !== undefined) return `${kind} of at most ${field.max}`;
  return kind;
}

/**
 * Numbers and colours set on a block that the page can't use, at any depth,
 * in plain words: the page would quietly leave them out (#257).
 */
function unusableValues(
  fields: readonly SettingField[],
  value: Record<string, unknown>,
  where = ''
): string[] {
  return fields.flatMap((field) => {
    const own = value[field.name];
    if (own === undefined || own === null || own === '') return [];
    if (field.type === 'group')
      return isRecord(own) ? unusableValues(field.fields, own, where) : [];
    if (field.type === 'list') {
      if (!Array.isArray(own) || !field.fields) return [];
      const item = (field.itemLabel ?? 'item').toLowerCase();
      return own.flatMap((entry, i) =>
        isRecord(entry)
          ? unusableValues(field.fields ?? [], entry, ` in ${item} ${i + 1}`)
          : []
      );
    }
    if (fitsValue(field, own)) return [];
    // What to change in custom style, line by line (C19). One too long
    // already says so (lengthProblems).
    const scope = cssScope(field);
    if (scope) {
      const limit = textLimit(field);
      return typeof own === 'string' &&
        limit !== undefined &&
        own.length > limit
        ? []
        : styleProblems(own, scope, `${field.label}${where}`);
    }
    const shown = `“${String(own).slice(0, 40)}” for ${field.label.toLowerCase()}${where}`;
    if (field.type === 'number')
      return [
        typeof own === 'number'
          ? `${shown} won’t show. Use ${numberWords(field)}.`
          : `${shown} isn’t a number. Use ${numberWords(field)}.`,
      ];
    if (field.type === 'colour')
      return [
        `${shown} isn’t a colour a page can use. Use one such as #1a73e8.`,
      ];
    return [];
  });
}

/**
 * The fields of `value` that fit, and the labels of required ones missing.
 * A required field that doesn't show, by ui's `when` (settingShown), isn't
 * asked for: a picture marked only decoration needs no description.
 * `parent` is the values beside the list or group `value` sits in, for a
 * `when` that names `../name`.
 */
function readFields(
  fields: readonly SettingField[],
  value: Record<string, unknown>,
  parent?: Record<string, unknown>
): { props: Record<string, unknown>; missing: string[] } {
  const props: Record<string, unknown> = {};
  const missing: string[] = [];
  const beside = { ...settingDefaults(fields), ...value };
  for (const field of fields) {
    const read = readField(field, value[field.name], value);
    if (read === undefined) {
      if (field.required && settingShown(field, beside, parent))
        missing.push(field.label);
    } else {
      props[field.name] = read;
    }
  }
  return { props, missing };
}

/** A field's value as the block takes it, or undefined when it's not set. */
function readField(
  field: SettingField,
  value: unknown,
  /** The values beside `field`, for the fields of a list or group in it. */
  beside?: Record<string, unknown>
): unknown {
  if (value === undefined || value === null) return undefined;
  // Cleared on purpose: the section shows none of its own words (B1).
  if (keepsEmpty(field) && typeof value === 'string' && value.trim() === '')
    return '';
  if (field.type === 'list') {
    if (!Array.isArray(value)) return undefined;
    // Items still being filled in are left out, the rest still show.
    const items = field.fields
      ? value.flatMap((item) => {
          if (!isRecord(item)) return [];
          const read = readFields(field.fields ?? [], item, beside);
          return read.missing.length ? [] : [read.props];
        })
      : value.filter((item) =>
          fitsValue({ name: '', label: '', type: field.of ?? 'text' }, item)
        );
    const limited = field.max === undefined ? items : items.slice(0, field.max);
    if (field.required && limited.length === 0) return undefined;
    if (field.min !== undefined && limited.length < field.min) return undefined;
    return limited;
  }
  if (field.type === 'group') {
    if (!isRecord(value)) return undefined;
    const read = readFields(field.fields, value, beside);
    return read.missing.length ? undefined : read.props;
  }
  if (!fitsValue(field, value)) return undefined;
  if (typeof value !== 'string') return value;
  // A link copied from an app loses the parts that say who shared it (#290).
  return field.type === 'link' ? cleanLink(value.trim()) : value.trim();
}

/**
 * Page-wide settings that use a section's own fields (as the page's
 * section defaults, #770), read the way a section's are: only what fits.
 */
export function readSettings(
  fields: readonly SettingField[],
  value: unknown
): Record<string, unknown> {
  return readFields(fields, isRecord(value) ? value : {}).props;
}

/**
 * What's wrong with page-wide settings a program sends, by the same rules
 * settingsProblems uses for a section's: a name the fields don't have, or a
 * value (or a part of a group) that doesn't fit. Null takes one off.
 */
export function fieldProblems(
  fields: readonly SettingField[],
  props: unknown,
  /** What the problems are about, as `section_defaults`. */
  about: string
): string[] {
  if (!isRecord(props)) return [`Send ${about} as an object.`];
  const byName = new Map(fields.map((field) => [field.name, field]));
  const problems: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    const field = byName.get(name);
    if (!field) {
      problems.push(
        `${about}: “${name}” isn’t one of ${fields.map((one) => `“${one.name}”`).join(', ')}.`
      );
      continue;
    }
    if (value === null || value === undefined) continue;
    if (field.type === 'group' && isRecord(value)) {
      const parts = new Set(field.fields.map((part) => part.name));
      for (const part of Object.keys(value))
        if (!parts.has(part))
          problems.push(
            `${about}: “${name}” (${field.label}) has no part “${part}”.`
          );
      for (const part of field.fields) {
        const sent = value[part.name];
        if (sent === undefined || sent === null || sent === '') continue;
        if (readField(part, sent, value) === undefined)
          problems.push(
            `${about}: “${name}” (${field.label}): “${part.name}” (${part.label}) doesn’t fit: ${hint(part)}`
          );
      }
    }
    if (readField(field, value) === undefined)
      problems.push(
        `${about}: “${name}” (${field.label}) doesn’t fit: ${hint(field)}`
      );
  }
  return problems;
}

export interface ReadyBlock {
  /** What the block takes, with anything unfinished left out. */
  props: Record<string, unknown>;
  /** Required fields still to fill in, by label: the block shows once none are. */
  missing: string[];
}

/**
 * A saved block's settings as the page shows them. A block with `missing`
 * fields is left off the live page, and the editor asks for them instead.
 */
export function readyProps(type: string, props: unknown): ReadyBlock {
  const panel = blockPanel(type);
  if (!panel) return { props: {}, missing: ['A section Levuche knows'] };
  const value = withStoresFromLinks(
    type,
    withOpenQuestion(type, withItemLayout(type, isRecord(props) ? props : {}))
  );
  const shown = readFields(panel.settings, value);
  const look = readFields(panel.look, value);
  const typed = readFields(panel.typed, value);
  const live = liveProps(type, value, shown.missing);
  const drawn = { ...shown.props };
  for (const name of offThePage(type)) delete drawn[name];
  const missing = [...shown.missing, ...live.missing];
  // The link behind a code is the server's to give, once the code is right.
  if (type === LOCKED_LINK && asksForCode(shown.props)) {
    if (drawn.href !== undefined && !codeTarget(drawn))
      missing.push(CODE_NEEDS_WEB_LINK);
    delete drawn.href;
  }
  return {
    props: { ...look.props, ...typed.props, ...drawn, ...live.props },
    missing,
  };
}

/** What a GitHub profile misses until it's read. */
export const NOT_READ_YET = 'The profile from GitHub';

/** What a section the app reads (READ_BLOCKS) misses until it's read. */
export const notReadYet = (type: string): string | null =>
  type === 'github-profile'
    ? NOT_READ_YET
    : isLiveType(type)
      ? LIVE_SECTIONS[type].missing
      : null;

/** What the sections the app reads miss, each with a name to keep as it is. */
const NOT_READ: ReadonlySet<string> = new Set([
  NOT_READ_YET,
  ...Object.values(LIVE_SECTIONS).map((section) => section.missing),
]);

/**
 * What a section still misses, for the middle of a sentence: "Add who said
 * it to quote 1 to show this section." The names in what's still to be read
 * keep their capitals: "Add the contributions from GitHub".
 */
export const missingInWords = (missing: readonly string[]) =>
  missing
    .map((part) =>
      NOT_READ.has(part)
        ? part.charAt(0).toLowerCase() + part.slice(1)
        : part.toLowerCase()
    )
    .join(' and ');

/** What to do about a section that isn't read yet, for Publish to say. */
export const notReadAdvice = (type: string) =>
  isLiveType(type)
    ? LIVE_SECTIONS[type].fix
    : 'Choose Read the profile again, so the section shows it from GitHub.';

/**
 * The details the app kept on a section it reads (READ_BLOCKS), as ui
 * takes them, while they are what its link names now; otherwise missing,
 * once the link itself is there, so the page leaves the section out until
 * it's read again (#1014).
 */
function liveProps(
  type: string,
  value: Record<string, unknown>,
  missing: readonly string[]
): { props: Record<string, unknown>; missing: string[] } {
  const unread = notReadYet(type);
  if (!unread) return { props: {}, missing: [] };
  const shown = isLiveType(type)
    ? liveSectionShown(type, value)
    : githubProfileShown(value);
  if (shown) return { props: { ...shown }, missing: [] };
  return { props: {}, missing: missing.length ? [] : [unread] };
}

/**
 * An App badges store left on Auto (#518) takes its store from its link:
 * an apps.apple.com address is the App Store, play.google.com is Google
 * Play. A store picked by hand stays as it is.
 */
export function withStoresFromLinks(
  type: string,
  value: Record<string, unknown>
): Record<string, unknown> {
  const apps = value.apps;
  if (type !== 'app-badges' || !Array.isArray(apps)) return value;
  return {
    ...value,
    apps: apps.map((app) => {
      if (
        !isRecord(app) ||
        (app.store !== undefined && app.store !== null && app.store !== '')
      )
        return app;
      const href = typeof app.href === 'string' ? app.href : '';
      const store = APP_STORE_NAMES.find((name) => isAppStoreLink(name, href));
      return store ? { ...app, store } : app;
    }),
  };
}

const APP_STORE_NAMES: readonly AppStoreName[] = ['app-store', 'google-play'];

/**
 * An FAQ saved with "Open at first" (`defaultOpen`, counted from 0), which
 * ui 0.13.0 took off the creator's settings, opens that question with its
 * own "Start open" instead; one past the last opens the last, as ui does.
 */
function withOpenQuestion(
  type: string,
  value: Record<string, unknown>
): Record<string, unknown> {
  const at = value.defaultOpen;
  const items = value.items;
  if (type !== 'faq-list' || !Array.isArray(items) || !items.length)
    return value;
  if (typeof at !== 'number' || !Number.isInteger(at) || at < 0) return value;
  if (items.some((item) => isRecord(item) && item.open === true)) return value;
  const open = Math.min(at, items.length - 1);
  return {
    ...value,
    items: items.map((item, i) =>
      i === open && isRecord(item) ? { ...item, open: true } : item
    ),
  };
}

/** A list item someone has started typing into. */
const isStarted = (item: unknown): item is Record<string, unknown> =>
  isRecord(item) &&
  Object.values(item).some((v) => v !== '' && v !== undefined);

/**
 * What `readyProps` finds missing, in words that name the part to fill in
 * (#294). A needed list whose items are all unfinished names the first
 * started item's empty fields, "who said it to quote 1", not the list
 * ("quotes"), which the creator has already started.
 */
export function missingParts(type: string, props: unknown): string[] {
  const { missing } = readyProps(type, props);
  const panel = blockPanel(type);
  if (!panel) return missing;
  const value = isRecord(props) ? props : {};
  return missing.map((label) => {
    const field = panel.settings.find((one) => one.label === label);
    const items = field ? value[field.name] : undefined;
    if (field?.type !== 'list' || !field.fields || !Array.isArray(items))
      return label;
    const at = items.findIndex(isStarted);
    if (at < 0) return label;
    const empty = readFields(field.fields, items[at], value).missing;
    if (!empty.length) return label;
    return `${empty.join(' and ')} to ${field.itemLabel ?? 'item'} ${at + 1}`;
  });
}

/** Every link and picture typed into `value`, with its field, at any depth. */
function addresses(
  fields: readonly SettingField[],
  value: Record<string, unknown>
): { field: SettingField; value: string }[] {
  return fields.flatMap((field) => {
    const own = value[field.name];
    if ((field.type === 'link' || field.type === 'picture') && own)
      return typeof own === 'string' && own.trim()
        ? [{ field, value: own }]
        : [];
    if (field.type === 'group' && isRecord(own))
      return addresses(field.fields, own);
    if (field.type === 'list' && Array.isArray(own))
      return own.flatMap((item) =>
        field.fields && isRecord(item)
          ? addresses(field.fields, item)
          : field.of === 'link' && typeof item === 'string' && item.trim()
            ? [
                {
                  field: { ...field, type: 'link' } as SettingField,
                  value: item,
                },
              ]
            : []
      );
    return [];
  });
}

/**
 * What stops a block from going live as the creator means it: needed
 * fields left empty, and links or pictures that won't open (the page would
 * quietly leave them out). Empty when the block is ready.
 */
export function blockProblems(type: string, props: unknown): string[] {
  const whole = blockPanel(type);
  // What a product brings isn't checked as typed (#369).
  const panel = whole && {
    ...whole,
    settings: panelSettings(whole.settings, { type, props }),
  };
  if (!panel) return ['Levuche doesn’t know this section. Remove it.'];
  const value = withStoresFromLinks(type, isRecord(props) ? props : {});
  const problems: string[] = [];
  const started = new Set<string>();
  const lists = panel.settings.filter((field) => field.type === 'list').length;
  for (const field of panel.settings) {
    const items = value[field.name];
    if (field.type !== 'list' || !field.fields || !Array.isArray(items))
      continue;
    const unfinished = items.filter(
      (item) =>
        isStarted(item) &&
        readFields(field.fields ?? [], item, value).missing.length > 0
    ).length;
    if (unfinished) {
      started.add(field.label);
      const item = (field.itemLabel ?? 'item').toLowerCase();
      // "in accounts" says nothing when it's the section's only list (#246).
      const where =
        lists === 1 || field.label.toLowerCase() === panel.label.toLowerCase()
          ? ''
          : ` in ${field.label.toLowerCase()}`;
      const items = item.endsWith('s') ? item : `${item}s`;
      problems.push(
        unfinished === 1
          ? `Finish or remove the unfinished ${item}${where}.`
          : `Finish or remove ${unfinished} unfinished ${items}${where}.`
      );
    }
  }
  // A list with an unfinished item already says what to do.
  for (const label of readyProps(type, props).missing)
    if (label === notReadYet(type)) problems.unshift(notReadAdvice(type));
    else if (!started.has(label))
      problems.unshift(`Fill in ${label.toLowerCase()}.`);
  for (const { field, value: address } of addresses(panel.settings, value)) {
    if (!fitsValue(field, address))
      problems.push(
        field.type === 'picture'
          ? `A picture address has to start with https://.`
          : (contactAdvice(address, `“${address.slice(0, 60)}”`) ??
              `“${address.slice(0, 60)}” isn’t a full link. Start it with https://.`)
      );
  }
  for (const address of new Set(textLinks(type, value)))
    if (!isSafeHref(address)) problems.push(textLinkProblem(address));
  problems.push(...unusableValues([...panel.settings, ...panel.look], value));
  const social = type === 'social-card' ? socialCardProblem(panel, value) : '';
  if (social) problems.push(social);
  if (type === 'app-badges') problems.push(...appBadgeProblems(value));
  problems.push(
    ...contactProblems(panel.settings, value),
    ...lengthProblems(type, value)
  );
  // Each section's own rule for its link: a video that plays, a booking
  // page on https, a number a message can go to (#249).
  problems.push(...sectionLinkProblems(type, value));
  const noWayToAct = actionCardProblem(type, value);
  if (noWayToAct) problems.push(noWayToAct);
  return problems;
}

/**
 * A booking or membership card that shows a price needs a way to act on it:
 * a link, or a product it sells. Without either, visitors see a price and no
 * button (#256).
 */
function actionCardProblem(
  type: string,
  props: Record<string, unknown>
): string | null {
  const verb =
    type === 'booking-card'
      ? 'book'
      : type === 'membership-card'
        ? 'join'
        : null;
  if (!verb) return null;
  const filled = (value: unknown) =>
    typeof value === 'string' && value.trim() !== '';
  const sells = props.sell !== undefined && props.sell !== null;
  if (!filled(props.price) || filled(props.href) || sells) return null;
  return `Add a link where people can ${verb}, or remove the price.`;
}

/**
 * The settings ui draws as formatted text (RichText), where a creator or
 * an agent can write a link: [words](https://…) or an address in full.
 */
export const RICH_TEXT: Readonly<Record<string, readonly string[]>> = {
  'text-block': ['text'],
  'creator-policy': ['text'],
};

/** The links written inside a block's formatted text, as written (#258). */
export function textLinks(type: string, props: unknown): string[] {
  if (!isRecord(props)) return [];
  const found: string[] = [];
  const walk = (runs: readonly RichInline[]) => {
    for (const run of runs) {
      if (run.type === 'link') found.push(run.href.trim());
      if (run.type !== 'text') walk(run.children);
    }
  };
  for (const name of RICH_TEXT[type] ?? []) {
    for (const block of parseRichText(asString(props[name]))) {
      if (block.type === 'paragraph') block.lines.forEach(walk);
      else if (block.type === 'list') block.items.forEach(walk);
      else walk(block.line);
    }
  }
  return found.filter(Boolean);
}

const asString = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * What to do with a link in formatted text that won't open: the page
 * draws it as plain words, so nobody can follow it (#258).
 */
function textLinkProblem(address: string): string {
  const shown = address.slice(0, 60);
  return address.includes('@') && !address.includes('/')
    ? `The link to “${shown}” in your text won’t open. Put mailto: in front of it.`
    : `The link to “${shown}” in your text won’t open. Start it with https://.`;
}

/**
 * A social card's follow button needs somewhere to go: its own profile
 * address, or a username the platform's address can be made from (#260).
 * Empty when it has one, or when the platform is still to be picked.
 */
function socialCardProblem(
  panel: BlockPanel,
  value: Record<string, unknown>
): string {
  const field = panel.settings.find((f) => f.name === 'platform');
  const platform = value.platform;
  if (field?.type !== 'choice' || !field.options.includes(platform as never))
    return '';
  // A typed address is checked with the section's other links.
  if (typeof value.href === 'string' && value.href.trim()) return '';
  // ui's own test of whether the button has somewhere to go (0.13.0): it
  // also takes a pasted profile link and a Mastodon name with its server.
  if (!socialCardNeedsLink(value)) return '';
  const handle = typeof value.handle === 'string' ? value.handle.trim() : '';
  const name = field.optionLabels?.[String(platform)] ?? String(platform);
  if (!socialProfileHref(platform as SocialPlatform, 'name'))
    return `Add the address of your ${name} profile. ${name} needs the full address, not only a username.`;
  return handle
    ? `“${handle.slice(0, 40)}” isn’t a username Levuche can turn into a link to ${name}. Use the username as it is in your ${name} address, or add the profile’s address.`
    : `Add your ${name} username or the profile’s address, so the button has somewhere to go.`;
}

const STORE_PAGES: Readonly<Record<AppStoreName, string>> = {
  'app-store': 'the App Store badge has to be the app’s page on apps.apple.com',
  'google-play':
    'the Google Play badge has to be the app’s page on play.google.com',
};

/**
 * A store badge whose link isn't the app's page in that store: ui leaves
 * such a badge off the page (isAppStoreLink, 0.13.0). A link that won't
 * open at all is already named with the section's other links.
 */
function appBadgeProblems(value: Record<string, unknown>): string[] {
  const apps = Array.isArray(value.apps) ? value.apps : [];
  return apps.flatMap((app) => {
    if (!isRecord(app) || typeof app.href !== 'string') return [];
    const store = app.store as AppStoreName;
    const href = app.href.trim();
    if (!(store in STORE_PAGES) || !href || !isSafeHref(href)) return [];
    return isAppStoreLink(store, href)
      ? []
      : [
          `“${href.slice(0, 60)}” won’t show: the link on ${STORE_PAGES[store]}.`,
        ];
  });
}

/** Every picture address typed into a block's settings, at any depth. */
export function pictureAddresses(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return addresses(panel.settings, props)
    .filter(({ field }) => field.type === 'picture')
    .map(({ value }) => value.trim());
}

/**
 * Settings a program sent with a rich text document as an object (app#1151),
 * with each one in a field drawn as rich text saved as its JSON text, at
 * the top or in a list's items. Anything else is as it was sent.
 */
export function richDocsAsText(
  type: string,
  props: Record<string, unknown>
): Record<string, unknown> {
  const panel = blockPanel(type);
  if (!panel) return props;
  const asText = (field: SettingField | undefined, value: unknown) =>
    field?.type === 'longText' &&
    field.rich &&
    isRecord(value) &&
    value.v !== undefined
      ? JSON.stringify(value)
      : value;
  const out: Record<string, unknown> = { ...props };
  for (const field of panel.settings) {
    const value = out[field.name];
    if (field.type === 'list' && Array.isArray(value) && field.fields)
      out[field.name] = value.map((item) =>
        isRecord(item)
          ? Object.fromEntries(
              Object.entries(item).map(([name, part]) => [
                name,
                asText(
                  field.fields?.find((one) => one.name === name),
                  part
                ),
              ])
            )
          : item
      );
    else if (value !== undefined) out[field.name] = asText(field, value);
  }
  return out;
}

/**
 * What's wrong with settings a program (an AI agent, docs/AGENTS.md) sends,
 * checked strictly, where the editor would keep a half-typed value in the
 * draft: a setting the block doesn't have, a value that doesn't fit its
 * field (a link that won't open, a word outside a choice), or a list item
 * that would be left off the page. Empty when everything fits. Required
 * fields still empty aren't problems here: readyProps lists them.
 */
export function settingsProblems(
  type: string,
  props: unknown,
  /** The section's settings before these, for a rule that reads another. */
  current: Record<string, unknown> = {}
): string[] {
  const panel = blockPanel(type);
  if (!panel) return ['Levuche doesn’t offer this section.'];
  if (!isRecord(props)) return ['Send the settings as an object.'];
  const fields = new Map(
    [...panel.settings, ...panel.look].map((f) => [f.name, f])
  );
  const problems: string[] = [];
  for (const [name, value] of Object.entries(props)) {
    const field = fields.get(name);
    // Selling is the creator's to commit (#193): a product, its price or
    // anything else that puts a section on sale never comes from an agent.
    if (
      (APP_OWNED_SETTINGS as readonly string[]).includes(name) ||
      (sellsHere({ type, props: current }) &&
        (PRODUCT_SETTINGS.includes(name) ||
          (type === BOOKING_CARD && name === 'duration')))
    ) {
      problems.push(CREATOR_SELLING_WORDS.agent.creatorsSetting(name));
      continue;
    }
    // The same for a product inside a list or group, as a collection's
    // items (C8): the panel leaves it out, and only the creator picks it.
    const own = blockInfo(type)?.settings.find((f) => f.name === name);
    if (
      own?.type !== 'product' &&
      productRefs(own ? [own] : [], props).length
    ) {
      problems.push(CREATOR_SELLING_WORDS.agent.creatorsSetting('sell'));
      continue;
    }
    if (!field) {
      problems.push(`“${name}” isn’t a setting of this section.`);
      continue;
    }
    if (value === null || value === undefined) continue;
    if (field.type === 'list') {
      if (!Array.isArray(value)) {
        problems.push(`“${name}” (${field.label}) doesn’t fit: ${hint(field)}`);
        continue;
      }
      // Every item counts here, before the page's own limits trim the list.
      const fits = readField(
        { ...field, required: false, min: undefined, max: undefined },
        value
      );
      const kept = Array.isArray(fits) ? fits.length : 0;
      if (kept < value.length)
        problems.push(
          `${value.length - kept} of the items in “${name}” (${field.label}) don’t fit or miss a required part, so they wouldn’t show.`
        );
      // A part that doesn't fit is left out of an item that still shows,
      // such as 7 stars out of 5 (#257). An empty part changes nothing.
      value.forEach((item, i) => {
        if (!field.fields || !isRecord(item)) return;
        for (const part of field.fields) {
          const sent = item[part.name];
          if (sent === undefined || sent === null || sent === '') continue;
          if (readField(part, sent) === undefined)
            problems.push(
              `Item ${i + 1} of “${name}”: “${part.name}” (${part.label}) doesn’t fit: ${hint(part)}`
            );
        }
      });
      if (field.max !== undefined && value.length > field.max)
        problems.push(
          `“${name}” (${field.label}) takes at most ${field.max} items.`
        );
      continue;
    }
    const scope = cssScope(field);
    if (scope) {
      // What ui would refuse in custom style, by line (C19).
      const limit = textLimit(field);
      if (
        typeof value === 'string' &&
        (limit === undefined || value.length <= limit)
      )
        problems.push(
          ...styleProblems(value, scope, `“${name}” (${field.label})`)
        );
      else if (typeof value !== 'string')
        problems.push(`“${name}” (${field.label}) has to be text: CSS.`);
      continue;
    }
    // A part of a group that doesn't fit is left out without a word, as a
    // badge's tilt of 45° (C3), so say which.
    if (field.type === 'group' && isRecord(value)) {
      for (const part of field.fields) {
        const sent = value[part.name];
        if (sent === undefined || sent === null || sent === '') continue;
        if (readField(part, sent, value) === undefined)
          problems.push(
            `“${name}” (${field.label}): “${part.name}” (${part.label}) doesn’t fit: ${hint(part)}`
          );
      }
    }
    // Rich text (app#1151): only where the field draws it, and checked.
    if (isRichDocText(value)) {
      const rich = field.type === 'longText' && field.rich;
      const wrong = rich
        ? richTextProblems(value)
        : [
            'it can’t hold a rich text document. Send plain words (or markdown where the field takes it).',
          ];
      if (wrong.length) {
        problems.push(
          ...wrong.map((one) => `“${name}” (${field.label}): ${one}`)
        );
        continue;
      }
    }
    if (readField(field, value) === undefined)
      problems.push(`“${name}” (${field.label}) doesn’t fit: ${hint(field)}`);
  }
  // Too long, or not an email or phone, at any depth (#261).
  const sent = Object.fromEntries(
    Object.entries(props).filter(([name]) => fields.has(name))
  );
  problems.push(
    ...contactProblems([...fields.values()], sent),
    ...groupListProblems([...fields.values()], sent),
    ...lengthProblems(type, sent)
  );
  // The section's own rule for its link, when a setting it reads is sent
  // (#249): a video link that plays, a number a message can go to.
  if (sectionRuledSettings(type).some((name) => name in props))
    for (const problem of sectionLinkProblems(type, { ...current, ...props })) {
      const name = sectionRuledSettings(type)[0];
      problems.push(
        `“${name}” (${fields.get(name)?.label ?? name}): ${problem}`
      );
    }
  return problems;
}

/** What a field takes, in a few words, for a problem line. */
function hint(field: SettingField): string {
  switch (field.type) {
    case 'link':
      return 'use a full https:// address, mailto:, tel: or a path such as /about.';
    case 'picture':
      return 'use the address of a picture.';
    case 'choice':
      // Sixty-odd fonts read better as where to find them (app#1138).
      if (field.options === SECTION_FONT_OPTIONS)
        return 'use a free font as "g:" and its id, such as "g:inter" (get_design lists them in catalogue_fonts), a device font’s list from get_design’s font_list, or the name of one of the page’s own fonts (get_design’s own_fonts).';
      if (isTextStyleFamily(field))
        return 'use "heading", "text", a device font’s id, a free font as "g:" and its id, such as "g:inter", or one of the page’s own fonts as "u:" and its name (get_design’s own_fonts).';
      return `use one of ${field.options.map((o) => JSON.stringify(o)).join(', ')}.`;
    case 'number':
      return `use ${numberWords(field)}.`;
    case 'colour':
      return 'use a colour such as #1a73e8.';
    case 'toggle':
      return 'use true or false.';
    case 'list':
      return 'use a list of items.';
    case 'group':
      return 'use an object with its parts.';
    default:
      return 'use text that isn’t empty.';
  }
}

/**
 * Every link address typed into a block's settings, at any depth, and
 * every link written in its formatted text (#258), so the Publish sheet
 * shows where each section sends visitors.
 */
export function linkAddresses(type: string, props: unknown): string[] {
  const panel = blockPanel(type);
  if (!panel || !isRecord(props)) return [];
  return [
    ...addresses(panel.settings, props)
      .filter(({ field }) => field.type === 'link')
      .map(({ value }) => value.trim()),
    ...textLinks(type, props),
  ];
}
