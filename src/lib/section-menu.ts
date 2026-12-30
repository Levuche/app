/*
 * The "Add a section" panel's list: every section the panel offers
 * (EDITOR_BLOCKS), with its name, a line on what it's for, and its group in
 * creators' words. Groups come from ui's registry. Every section listed is
 * free: section packs aren't sold (src/lib/packs.ts). Plain data and
 * functions, so they're tested without a browser.
 */
import { blockInfo, isPaidPack, type BlockGroup } from '@levuche/ui';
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
  'membership-card':
    'A membership you sell somewhere else, with a button to it',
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

/**
 * Whether ui has the section but Levuche doesn't offer it: Reviews
 * (`review-summary`), which no free review service allows. ui keeps such a
 * section in one of its paid packs; the ones in them that the panel or a
 * pasted link adds are offered, free, like every other section. One of
 * these on an old draft is held back at Publish
 * (src/lib/selling/gates.ts, `not-offered`).
 */
export function notOffered(type: string): boolean {
  const pack = blockInfo(type)?.pack;
  return (
    pack !== undefined &&
    isPaidPack(pack) &&
    !isEditorBlock(type) &&
    !(LINK_BLOCKS as readonly string[]).includes(type)
  );
}

/** Names in creators' words for the sections that aren't offered. */
const NOT_OFFERED_NAMES: Record<string, string> = {
  'review-summary': 'Reviews',
};

export interface SectionChoice {
  /** The section's type; an offered one is an EditorBlockType. */
  type: string;
  /** Its name, as the editor's list and frame call it. */
  label: string;
  /** What it's for, in one line. */
  hint: string;
  group: BlockGroup;
}

/**
 * A section the panel adds: every one it lists. A selling section is listed
 * only on a page whose selling is visible (#188).
 */
export const canAdd = (
  choice: SectionChoice
): choice is SectionChoice & {
  type: EditorBlockType | SellingBlockType;
} => isEditorBlock(choice.type) || isSellingBlock(choice.type);

/**
 * The selling sections (#186), listed only for a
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
  {
    type: 'pricing-table',
    label: CREATOR_SELLING_WORDS.section.membership.name,
    hint: CREATOR_SELLING_WORDS.section.membership.hint,
    group: 'selling',
  },
];

/** Every section the panel can list, in its order: by group. */
export const SECTION_CHOICES: readonly SectionChoice[] = SECTION_GROUPS.flatMap(
  (group) =>
    EDITOR_BLOCKS.filter((type) => blockInfo(type)?.group === group.id).map(
      (type) => ({
        type,
        label: blockPanel(type)?.label ?? type,
        hint: HINTS[type],
        group: group.id,
      })
    )
);

/**
 * A section's name in creators' words, whatever kind it is: one the panel
 * offers, a selling section, or one that isn't offered. For the Publish
 * checks' lines (src/lib/selling/gates.ts).
 */
export function sectionName(type: string): string {
  return (
    blockPanel(type)?.label ??
    SELLING_CHOICES.find((choice) => choice.type === type)?.label ??
    NOT_OFFERED_NAMES[type] ??
    type
  );
}

/** "1 section", "4 sections". */
export const sectionCount = (n: number) =>
  n === 1 ? '1 section' : `${n} sections`;

/** The groups that hold at least one section, in order. */
export const SHOWN_GROUPS = SECTION_GROUPS.filter((group) =>
  SECTION_CHOICES.some((choice) => choice.group === group.id)
);

export interface MenuOptions {
  /** Whether the page shows selling sections (sellingVisible). */
  selling?: boolean;
  /** Sections left out: this Levuche has no key for them yet, or doesn't
   * sell them yet (withoutKey). */
  without?: readonly string[];
}

/**
 * Every section in the panel for a page: SECTION_CHOICES, with the selling
 * sections at the start of their group when the page's selling is visible.
 */
export function sectionChoices({
  selling = false,
  without = [],
}: MenuOptions = {}): readonly SectionChoice[] {
  const listed = SECTION_CHOICES.filter(
    (choice) => !without.includes(choice.type)
  );
  if (!selling) return listed;
  return SECTION_GROUPS.flatMap((group) => [
    ...SELLING_CHOICES.filter(
      (choice) => choice.group === group.id && !without.includes(choice.type)
    ),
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
  options: MenuOptions = {},
  /** The names as they're shown (app-words), so those are found. */
  say: (text: string) => string = (text) => text
): SectionChoice[] {
  const inGroup = sectionChoices(options).filter(
    (choice) => !group || choice.group === group
  );
  const words = searchWords(query);
  if (!words.length) return inGroup;
  const join = (text: string) => ` ${searchWords(text).join(' ')} `;
  return inGroup
    .map((choice, order) => {
      const name = join(say(choice.label));
      const all = join(
        [
          choice.label,
          choice.hint,
          SECTION_GROUPS.find((g) => g.id === choice.group)?.label ?? '',
        ]
          .flatMap((text) => [text, say(text)])
          .join(' ')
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
