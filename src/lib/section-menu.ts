/*
 * The "Add a section" panel's list: every section the panel offers
 * (EDITOR_BLOCKS), with its name, a line on what it's for, and its group in
 * creators' words, then the sections in ui's paid packs, listed locked with
 * their pack's name. Groups and packs come from ui's registry, as the Packs
 * board draws them (design, PacksFlow). Plain data and functions, so they're
 * tested without a browser.
 */
import {
  BLOCK_PACKS,
  blockInfo,
  blocksInPack,
  isPaidPack,
  type BlockGroup,
  type BlockPack,
} from '@levuche/ui';
import {
  blockPanel,
  EDITOR_BLOCKS,
  isEditorBlock,
  isSellingBlock,
  LINK_BLOCKS,
  type EditorBlockType,
  type SellingBlockType,
} from './blocks.ts';
import { searchWords } from './help.ts';
import { CREATOR_SELLING_WORDS } from './selling-copy.ts';
import { PACK_NAMES, type Pack } from './packs.ts';

/** ui's groups in creators' words, in the panel's order. */
export const SECTION_GROUPS: readonly { id: BlockGroup; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'links', label: 'Links' },
  { id: 'offers', label: 'Offers' },
  { id: 'selling', label: CREATOR_SELLING_WORDS.section.group },
  { id: 'media', label: 'Pictures and video' },
  { id: 'text', label: 'Text' },
  { id: 'trust', label: 'Trust' },
  { id: 'forms', label: 'Contact' },
  { id: 'feeds', label: 'Feeds' },
  { id: 'developer', label: 'Developer' },
  { id: 'page', label: 'Places and codes' },
];

/** One line on what each section is for, in creators' words. */
const HINTS: Record<(typeof EDITOR_BLOCKS)[number], string> = {
  'creator-header': 'Your picture, your name and a line about you',
  'social-icons': 'Icons that link to your social accounts',
  'social-card': 'One account with its followers and a follow button',
  'save-contact': 'A button that saves your details to a phone',
  'link-list': 'A list of buttons that go anywhere',
  'link-card': 'One link with its page’s picture and title',
  'featured-link': 'One link shown big, with a picture',
  'action-card': 'A bold card for your main offer, one press anywhere on it',
  'logo-tile': 'A square link with a big logo',
  'link-chip': 'A small link in its brand’s colour',
  'app-badges': 'Get your app on the App Store and Google Play',
  'booking-card': 'A call or session, with a button to book it',
  'membership-card': 'A membership, its price and what members get',
  collection: 'Many items as a list, grid or row, each with a price and link',
  'site-image': 'One picture, with a caption',
  'image-grid': 'Several pictures side by side',
  'text-block': 'Paragraphs and lists, with bold and links',
  'section-heading': 'A title that starts a part of your page',
  'quote-block': 'Someone’s words, with their name',
  spacer: 'A gap or a thin line between sections',
  testimonials: 'What your buyers and fans say',
  'faq-list': 'Questions that open to show the answer',
  'message-card': 'Message you on WhatsApp, Telegram, text or email',
  'form-section': 'Your own questions, with answers sent to you',
  'contact-form': 'Name, email and a message, sent to you',
  'newsletter-band': 'An email box for people who want your newsletter',
  'local-time': 'Where you are, with the time there',
  'map-card': 'A place with its address, hours and directions',
  'qr-code': 'A code to scan, with a download button',
  countdown: 'Time left until a launch or the end of a sale',
  'logo-strip': 'Logos of brands you’ve worked with',
  'text-strip': 'A band of words that scrolls across',
  'media-kit': 'Your audience numbers and rates, for brand deals',
  'stats-row': 'Big numbers that count up once',
  timeline: 'Milestones with dates, joined by a line',
  'goal-tracker': 'A goal and how close you are to it',
  'progress-list': 'Bars that show your skills or progress',
  'reel-grid': 'Your reels as pictures in a grid',
  'image-carousel': 'Pictures your visitors swipe through',
  'before-after': 'Two pictures to compare with a slider',
  'now-playing': 'What you’re listening to, reading or watching',
  'tech-stack': 'The tools and languages you use',
  'discount-code': 'A code your visitors copy with one tap',
  'tile-gallery': 'Pictures and videos in tiles of different sizes',
  'video-tile': 'A video, wide or tall, that can play on a loop',
  'audio-player': 'One track to play, from a link to its file',
  'github-profile': 'Your GitHub profile, with followers, repos and stars',
  'top-picks': 'Things you recommend, with affiliate links marked',
  'event-list': 'Your next events or tour dates, with ticket links',
  'event-card': 'One event with its date, place, tickets and calendar button',
  'locked-link': 'A link behind a code, an age check or a warning',
  'latest-videos': 'Your YouTube channel’s newest videos',
  'latest-posts': 'Your blog’s newest posts',
  'podcast-episodes': 'Your podcast’s newest episodes, each with a player',
  'repo-card': 'One GitHub repository, with its stars and forks',
  'repo-list': 'Your GitHub repositories with the most stars',
  'package-stats': 'An npm package’s version and downloads',
  'contribution-graph': 'Your year on GitHub, day by day, with your streaks',
  'live-status': 'Whether you’re live on Twitch, with a link to watch',
};

/** ui's paid packs (#32). Core comes with every page. */
export type PaidPack = Exclude<BlockPack, 'core'> & Pack;

/** Each paid pack's name, as the Packs board writes it (src/lib/packs.ts). */
export { PACK_NAMES };

export const PAID_PACKS = BLOCK_PACKS.filter(
  (pack): pack is PaidPack => pack !== 'core' && isPaidPack(pack)
);

/**
 * Sections in a paid pack that stay free for now: the players a pasted
 * link adds (#12), offered to every page before packs (levuche-selling
 * rule 15), and the pack sections the panel offers to every page until
 * the owner sets pack prices (14 Dec 2026): every one the app can read or
 * needs nothing read for. The packs deploy that closes the
 * pasted-link leak (#197) keeps the ones already on pages with
 * `pack_grants` and drops this list. Publish's checks
 * (src/lib/selling/gates.ts) and every list of a pack's sections
 * (`packSectionTypes`) leave them out.
 */
export const KEPT_FREE: ReadonlySet<string> = new Set([
  ...LINK_BLOCKS,
  ...EDITOR_BLOCKS,
]);

/**
 * The sections a paid pack sells, in ui's order: every section in it but
 * the ones KEPT_FREE. The one list the "Add a section" panel's locked
 * sections, its pack note and Settings > Section packs all count from
 * (#696), so they always name the same sections.
 */
export function packSectionTypes(pack: PaidPack): string[] {
  return blocksInPack(pack)
    .map((info) => info.id)
    .filter((type) => !KEPT_FREE.has(type));
}

/**
 * The names of the sections in the paid packs that the panel doesn't offer
 * yet, in creators' words, as the Packs board names them.
 */
const LOCKED_LABELS: Record<string, string> = {
  'review-summary': 'Reviews',
};

/**
 * Lines for locked sections whose summary in ui's registry isn't in
 * creators' words; the rest use the summary as it is.
 */
const LOCKED_HINTS: Record<string, string> = {
  'review-summary': 'A star rating and recent reviews from a review service',
};

export interface SectionChoice {
  /** The section's type; an offered one is an EditorBlockType. */
  type: string;
  /** Its name, as the editor's list and frame call it. */
  label: string;
  /** What it's for, in one line. */
  hint: string;
  group: BlockGroup;
  /**
   * The paid pack it's in, when it's locked: listed so creators see what
   * packs hold and what each costs, but not added yet (#197).
   */
  pack?: PaidPack;
  /**
   * A selling section (#186), listed only on a page whose selling is
   * visible (sellingVisible in src/lib/selling/switches.ts), but not added
   * until its sale card comes.
   */
  soon?: true;
}

/**
 * A section the panel adds, as opposed to a locked one. A selling section
 * is listed only on a page whose selling is visible, so listed means it can
 * be added (#188).
 */
export const canAdd = (
  choice: SectionChoice
): choice is SectionChoice & {
  type: EditorBlockType | SellingBlockType;
  pack: undefined;
} =>
  !choice.pack &&
  !choice.soon &&
  (isEditorBlock(choice.type) || isSellingBlock(choice.type));

/**
 * The selling sections (#186): free (ui's core pack), listed only for a
 * page whose selling is visible. Added as "Not on sale yet" (#188): the
 * creator picks the product in its settings, and Put on sale (#189) and
 * Publish put it on sale.
 */
export const SELLING_CHOICES: readonly SectionChoice[] = [
  {
    type: 'featured-pack',
    label: CREATOR_SELLING_WORDS.section.name,
    hint: CREATOR_SELLING_WORDS.section.hint,
    group: 'selling',
  },
  {
    type: 'pack-row',
    label: CREATOR_SELLING_WORDS.section.row.name,
    hint: CREATOR_SELLING_WORDS.section.row.hint,
    group: 'selling',
  },
  {
    type: 'lead-magnet',
    label: CREATOR_SELLING_WORDS.section.free.name,
    hint: CREATOR_SELLING_WORDS.section.free.hint,
    group: 'selling',
  },
  {
    type: 'tip-jar',
    label: CREATOR_SELLING_WORDS.section.tip.name,
    hint: CREATOR_SELLING_WORDS.section.tip.hint,
    group: 'selling',
  },
  {
    type: 'service-card',
    label: CREATOR_SELLING_WORDS.section.service.name,
    hint: CREATOR_SELLING_WORDS.section.service.hint,
    group: 'selling',
  },
];

/**
 * The sections in the paid packs that the panel lists locked: every one
 * the pack sells (`packSectionTypes`) that isn't offered already. A pasted
 * link still adds the Media pack's players, free, as before.
 */
const LOCKED_CHOICES: readonly SectionChoice[] = PAID_PACKS.flatMap((pack) =>
  packSectionTypes(pack)
    .filter((type) => !isEditorBlock(type))
    .flatMap((type) => {
      const info = blockInfo(type);
      return info
        ? [
            {
              type,
              label: LOCKED_LABELS[type] ?? type,
              hint: LOCKED_HINTS[type] ?? info.summary,
              group: info.group,
              pack,
            },
          ]
        : [];
    })
);

/**
 * Every section the panel can list, in its order: by group, the ones it
 * adds first, then the locked ones. What it lists for a page is
 * `sectionChoices`: a locked one only while its pack is on show.
 */
export const SECTION_CHOICES: readonly SectionChoice[] = SECTION_GROUPS.flatMap(
  (group) => [
    ...EDITOR_BLOCKS.filter((type) => blockInfo(type)?.group === group.id).map(
      (type) => ({
        type,
        label: blockPanel(type)?.label ?? type,
        hint: HINTS[type],
        group: group.id,
      })
    ),
    ...LOCKED_CHOICES.filter((choice) => choice.group === group.id),
  ]
);

/**
 * A section's name in creators' words, whatever kind it is: one the panel
 * offers, a selling section, or a locked one from a pack. For the Publish
 * checks' lines (src/lib/selling/gates.ts).
 */
export function sectionName(type: string): string {
  return (
    blockPanel(type)?.label ??
    SELLING_CHOICES.find((choice) => choice.type === type)?.label ??
    LOCKED_LABELS[type] ??
    type
  );
}

/**
 * The names of the sections a paid pack sells (`packSectionTypes`), for
 * the locked section's note and Settings > Section packs: the players kept
 * free aren't named, so both count the same sections the panel locks.
 */
export function packSections(pack: PaidPack): string[] {
  return packSectionTypes(pack).map(
    (type) => blockPanel(type)?.label ?? LOCKED_LABELS[type] ?? type
  );
}

/** "1 section", "4 sections". */
export const sectionCount = (n: number) =>
  n === 1 ? '1 section' : `${n} sections`;

/** The groups that hold at least one section, locked or not, in order. */
export const SHOWN_GROUPS = SECTION_GROUPS.filter((group) =>
  SECTION_CHOICES.some((choice) => choice.group === group.id)
);

export interface MenuOptions {
  /** Whether the page shows selling sections (sellingVisible). */
  selling?: boolean;
  /**
   * The paid packs whose sections are listed, locked: the ones the page
   * owns or can buy now (packsOnShow). None without it, so a section nobody
   * can have yet is never listed (#660).
   */
  packs?: readonly Pack[];
  /** Sections left out: this Levuche has no key for them yet (withoutKey). */
  without?: readonly string[];
}

/**
 * Every section in the panel for a page: SECTION_CHOICES without the locked
 * ones of a pack that isn't on show (`packs`), and with the selling sections
 * at the start of their group when the page's selling is visible.
 */
export function sectionChoices({
  selling = false,
  packs = [],
  without = [],
}: MenuOptions = {}): readonly SectionChoice[] {
  const listed = SECTION_CHOICES.filter(
    (choice) =>
      (!choice.pack || packs.includes(choice.pack)) &&
      !without.includes(choice.type)
  );
  if (!selling) return listed;
  return SECTION_GROUPS.flatMap((group) => [
    ...SELLING_CHOICES.filter((choice) => choice.group === group.id),
    ...listed.filter((choice) => choice.group === group.id),
  ]);
}

/** The groups that hold at least one section for a page, in order. */
export function shownGroups(options: MenuOptions = {}) {
  const choices = sectionChoices(options);
  return SECTION_GROUPS.filter((group) =>
    choices.some((choice) => choice.group === group.id)
  );
}

/**
 * The sections in `group` (all of them without one) that hold every word of
 * the query at the start of a word in their name, line or group, ignoring
 * case, accents and apostrophes. Names that match come first; the rest keep
 * the panel's order.
 */
export function findSections(
  query: string,
  group?: BlockGroup,
  options: MenuOptions = {}
): SectionChoice[] {
  const inGroup = sectionChoices(options).filter(
    (choice) => !group || choice.group === group
  );
  const words = searchWords(query);
  if (!words.length) return inGroup;
  const join = (text: string) => ` ${searchWords(text).join(' ')} `;
  return inGroup
    .map((choice, order) => {
      const name = join(choice.label);
      const all = join(
        `${choice.label} ${choice.hint} ${SECTION_GROUPS.find((g) => g.id === choice.group)?.label} ${choice.pack ? PACK_NAMES[choice.pack] : ''}`
      );
      let score = 0;
      for (const word of words) {
        if (name.includes(` ${word}`)) score += 2;
        else if (all.includes(` ${word}`)) score += 1;
        else return null;
      }
      return { choice, score, order };
    })
    .filter((found) => found !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((found) => found.choice);
}
