/*
 * The "Add a section" panel's list: every section the panel offers
 * (EDITOR_BLOCKS), with its name, a line on what it's for, and its group in
 * creators' words. Groups come from ui's registry, as the Packs board draws
 * them (design, PacksFlow). Plain data and functions, so they're tested
 * without a browser.
 */
import { blockInfo, type BlockGroup } from '@levuche/ui';
import { blockPanel, EDITOR_BLOCKS, type EditorBlockType } from './blocks.ts';
import { searchWords } from './help.ts';

/** ui's groups in creators' words, in the panel's order. */
export const SECTION_GROUPS: readonly { id: BlockGroup; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'links', label: 'Links' },
  { id: 'offers', label: 'Offers' },
  { id: 'selling', label: 'Selling' },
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

export interface SectionChoice {
  type: EditorBlockType;
  /** Its name, as the editor's list and frame call it. */
  label: string;
  /** What it's for, in one line. */
  hint: string;
  group: BlockGroup;
}

/** Every section the panel offers, in the panel's order. */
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

/** The groups that hold at least one section, in order. */
export const SHOWN_GROUPS = SECTION_GROUPS.filter((group) =>
  SECTION_CHOICES.some((choice) => choice.group === group.id)
);

/**
 * The sections in `group` (all of them without one) that hold every word of
 * the query at the start of a word in their name, line or group, ignoring
 * case, accents and apostrophes. Names that match come first; the rest keep
 * the panel's order.
 */
export function findSections(
  query: string,
  group?: BlockGroup
): SectionChoice[] {
  const inGroup = SECTION_CHOICES.filter(
    (choice) => !group || choice.group === group
  );
  const words = searchWords(query);
  if (!words.length) return inGroup;
  const join = (text: string) => ` ${searchWords(text).join(' ')} `;
  return inGroup
    .map((choice, order) => {
      const name = join(choice.label);
      const all = join(
        `${choice.label} ${choice.hint} ${SECTION_GROUPS.find((g) => g.id === choice.group)?.label}`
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
