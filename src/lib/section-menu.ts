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
  LINK_BLOCKS,
  PACK_BLOCKS,
  type EditorBlockType,
} from './blocks.ts';
import { searchWords } from './help.ts';
import { CREATOR_SELLING_WORDS } from './selling-copy.ts';
import {
  canTryPack,
  PACK_NAMES,
  type Pack,
  type PackShown,
} from './packs.ts';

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
  'logo-tile': 'A square link with a big logo',
  'link-chip': 'A small link in its brand’s colour',
  'app-badges': 'Get your app on the App Store and Google Play',
  'booking-card': 'A call or session, with a button to book it',
  'membership-card': 'A membership, its price and what members get',
  'site-image': 'One picture, with a caption',
  'image-grid': 'Several pictures side by side',
  'text-block': 'Paragraphs and lists, with bold and links',
  'section-heading': 'A title that starts a part of your page',
  'quote-block': 'Someone’s words, with their name',
  spacer: 'A gap or a thin line between sections',
  testimonials: 'What your buyers and fans say',
  'faq-list': 'Questions that open to show the answer',
  'message-card': 'Message you on WhatsApp, Telegram, text or email',
  'map-card': 'A place with its address, hours and directions',
  'qr-code': 'A code to scan, with a download button',
};

/** ui's paid packs (#32). Core comes with every page. */
export type PaidPack = Exclude<BlockPack, 'core'> & Pack;

/** Each paid pack's name, as the Packs board writes it (src/lib/packs.ts). */
export { PACK_NAMES };

export const PAID_PACKS = BLOCK_PACKS.filter(
  (pack): pack is PaidPack => pack !== 'core' && isPaidPack(pack)
);

/**
 * The names of the sections in the paid packs that can't go on a page yet,
 * in creators' words, as the Packs board names them. The ones that can are
 * named in blocks.ts (LABELS).
 */
const LOCKED_LABELS: Record<string, string> = {
  'discount-code': 'Discount code',
  countdown: 'Countdown',
  'text-strip': 'Scrolling words',
  'locked-link': 'Locked link',
  'review-summary': 'Reviews',
  'image-carousel': 'Pictures to swipe',
  'tile-gallery': 'Tile gallery',
  'video-tile': 'Video tile',
  'before-after': 'Before and after',
  'audio-player': 'Audio player',
  'podcast-episodes': 'Podcast episodes',
  'latest-videos': 'Latest videos',
  'latest-posts': 'Latest posts',
  'live-status': 'Live status',
  'github-profile': 'GitHub profile',
  'contribution-graph': 'Contributions',
  'repo-card': 'Repository',
  'repo-list': 'Repositories',
  'package-stats': 'Package stats',
};

/**
 * Lines for pack sections whose summary in ui's registry isn't in
 * creators' words; the rest use the summary as it is.
 */
const LOCKED_HINTS: Record<string, string> = {
  'review-summary': 'A star rating and recent reviews from a review service',
  'now-playing': 'What you’re listening to, reading or watching',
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
   * The paid pack it's in: listed with a lock, its pack's name and price,
   * so creators see what packs hold and cost before building.
   */
  pack?: PaidPack;
  /**
   * A pack section that can be tried in the draft (PACK_BLOCKS, #197): it
   * draws on a live page, so it's added once its pack can be tried
   * (canTry). A pack section without it can't go on a page yet.
   */
  ready?: true;
  /**
   * A selling section (#186), listed only on a page whose selling is
   * visible (sellingVisible in src/lib/selling/switches.ts), but not added
   * until its sale card comes.
   */
  soon?: true;
}

/** A free section the panel adds, as opposed to a pack or selling one. */
export const canAdd = (
  choice: SectionChoice
): choice is SectionChoice & { type: EditorBlockType; pack: undefined } =>
  !choice.pack && !choice.soon && isEditorBlock(choice.type);

/**
 * A pack section the panel adds to the draft (#197): one that draws on a
 * live page, from a pack the page owns or can buy now (canTryPack), with
 * the price shown. It goes live once the pack is bought.
 */
export const canTry = (
  choice: SectionChoice,
  packs: readonly PackShown[]
): choice is SectionChoice & { type: EditorBlockType; pack: PaidPack } =>
  Boolean(
    choice.pack &&
    choice.ready &&
    isEditorBlock(choice.type) &&
    packs.some((one) => one.pack === choice.pack && canTryPack(one))
  );

/**
 * The selling sections (#186): free (ui's core pack), listed only for a
 * page in the selling pilot, and not added yet.
 */
export const SELLING_CHOICES: readonly SectionChoice[] = [
  {
    type: 'featured-pack',
    label: CREATOR_SELLING_WORDS.section.name,
    hint: CREATOR_SELLING_WORDS.section.hint,
    group: 'selling',
    soon: true,
  },
];

/**
 * The sections in the paid packs, listed with a lock: every one but the
 * players a pasted link starts (a link card offers them, #197). The ones
 * in PACK_BLOCKS can be tried in a draft; the rest can't go on a page yet.
 */
const PACK_CHOICES: readonly SectionChoice[] = PAID_PACKS.flatMap((pack) =>
  blocksInPack(pack)
    .filter((info) => !(LINK_BLOCKS as readonly string[]).includes(info.id))
    .map((info) => ({
      type: info.id,
      label: blockPanel(info.id)?.label ?? LOCKED_LABELS[info.id] ?? info.id,
      hint: LOCKED_HINTS[info.id] ?? info.summary,
      group: info.group,
      pack,
      ...((PACK_BLOCKS as readonly string[]).includes(info.id)
        ? { ready: true as const }
        : {}),
    }))
);

/**
 * Every section in the panel, in its order: by group, the ones it adds
 * first, then the locked ones.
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
    ...PACK_CHOICES.filter((choice) => choice.group === group.id),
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

/** The names of every section in a paid pack, for the locked section's note. */
export function packSections(pack: PaidPack): string[] {
  return blocksInPack(pack).map(
    (info) => blockPanel(info.id)?.label ?? LOCKED_LABELS[info.id] ?? info.id
  );
}

/** The groups that hold at least one section, in order. */
export const SHOWN_GROUPS = SECTION_GROUPS.filter((group) =>
  SECTION_CHOICES.some((choice) => choice.group === group.id)
);

/** Whether the page shows selling sections (sellingVisible). */
export interface MenuOptions {
  selling?: boolean;
}

/**
 * Every section in the panel for a page: SECTION_CHOICES, with the selling
 * sections at the start of their group when the page's selling is visible.
 */
export function sectionChoices({
  selling = false,
}: MenuOptions = {}): readonly SectionChoice[] {
  if (!selling) return SECTION_CHOICES;
  return SECTION_GROUPS.flatMap((group) => [
    ...SELLING_CHOICES.filter((choice) => choice.group === group.id),
    ...SECTION_CHOICES.filter((choice) => choice.group === group.id),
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
