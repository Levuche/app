/*
 * A page a visitor made on levuche.com's home page ("Keep this page"): what
 * they typed, picked and put in order there, carried into the app and made
 * into their real page.
 *
 * The home page opens /new?showcase=example-baker&quick=1&made=1#made=<text>.
 * The page itself is after the `#`, so it stays in the visitor's browser: it
 * reaches no server log, referrer or ad tag until they press on. `made=1`
 * tells /new, which can't see the `#`, that there is one to wait for. The
 * browser keeps it for the tab while they sign in (home-start-keep.ts), then
 * sends it with the quick copy (quickCopy in new/actions.ts).
 *
 * Everything in it is a visitor's own typing, so it is read here as strictly
 * as a form: known sections and looks only, plain words cut to length, no
 * link and no picture. The website writes it (Levuche/website,
 * src/lib/home/hand-off.ts); change the two together.
 *
 * The page starts from one of our own example pages when there is one for
 * their kind of page: its pictures, links and colours, with their words over
 * them. Without one, the words and colours come from the home page too.
 *
 * Plain data and functions, so they run in tests.
 */
import type { SiteLookName } from '@levuche/ui';
import type { SiteSnapshot } from './db.ts';

/** The sections the home page can put on a page, and the block for each. */
const BLOCK_OF = {
  profile: 'creator-header',
  product: 'featured-link',
  tips: 'tip-jar',
  links: 'link-list',
  booking: 'booking-card',
  video: 'video-tile',
  form: 'newsletter-band',
  gallery: 'image-grid',
  map: 'map-card',
  faq: 'faq-list',
} as const;

export type HomeSectionId = keyof typeof BLOCK_OF;

const LOOKS = [
  'clean',
  'soft',
  'bold',
  'night',
  'paper',
  'terminal',
] as const satisfies readonly SiteLookName[];

export interface HomeSection {
  id: HomeSectionId;
  title?: string;
  text?: string;
  price?: string;
  length?: string;
  button?: string;
  items?: { title: string; text: string }[];
}

export interface HomeStart {
  name: string;
  /** They typed the name, so they get its own address when it's free. */
  named: boolean;
  /** The address the home page showed them, not checked here. */
  address: string;
  tagline?: string;
  /** A ready-made look; left out, the page keeps the example's own. */
  look?: SiteLookName;
  /**
   * The colours and fonts of a kind of page that has no example page yet.
   * Not checked here: read it with readDesign before it is saved.
   */
  theme?: Record<string, unknown>;
  sections: HomeSection[];
}

/** The longest text the home page sends, encoded. */
export const HOME_START_MAX = 6000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** One line of plain words, or undefined when there are none. */
function words(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const line = value
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
  return [...line].slice(0, max).join('').trim() || undefined;
}

function readSection(raw: unknown): HomeSection | null {
  if (!isRecord(raw) || typeof raw.id !== 'string') return null;
  if (!Object.hasOwn(BLOCK_OF, raw.id)) return null;
  const section: HomeSection = { id: raw.id as HomeSectionId };
  const limits = { title: 80, text: 200, price: 12, length: 20, button: 30 };
  for (const [key, max] of Object.entries(limits)) {
    const line = words(raw[key], max);
    if (line) section[key as keyof typeof limits] = line;
  }
  if (Array.isArray(raw.items)) {
    const items = raw.items.slice(0, 6).flatMap((item) => {
      const title = isRecord(item) ? words(item.title, 80) : undefined;
      if (!title) return [];
      return [{ title, text: words((item as HomeSection).text, 200) ?? '' }];
    });
    if (items.length) section.items = items;
  }
  return section;
}

/**
 * The page in `value`, as the home page encodes it (JSON in base64url).
 * Null for anything else, so a broken or hand-made one makes the usual copy.
 */
export function readHomeStart(value: unknown): HomeStart | null {
  if (typeof value !== 'string' || !value || value.length > HOME_START_MAX)
    return null;
  let raw: unknown;
  try {
    const bytes = Uint8Array.from(
      atob(value.replace(/-/g, '+').replace(/_/g, '/')),
      (letter) => letter.charCodeAt(0)
    );
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.v !== 1 || !Array.isArray(raw.sections))
    return null;
  const name = words(raw.name, 60);
  if (!name) return null;
  const sections = raw.sections
    .slice(0, 20)
    .flatMap((one) => readSection(one) ?? [])
    .filter(
      (one, at, all) => all.findIndex((other) => other.id === one.id) === at
    );
  if (!sections.length) return null;
  const start: HomeStart = {
    name,
    named: raw.named === true,
    address: words(raw.address, 60) ?? name,
    sections,
  };
  const tagline = words(raw.tagline, 160);
  if (tagline) start.tagline = tagline;
  const look = LOOKS.find((one) => one === raw.look);
  if (look) start.look = look;
  if (isRecord(raw.theme)) start.theme = raw.theme;
  return start;
}

type DraftBlock = SiteSnapshot['pages'][number]['blocks'][number];
type Props = Record<string, unknown>;

/** What the example's buttons open until the creator puts in a link. */
const POPUP = 'your-link';
const POPUP_LINK = {
  href: `#${POPUP}`,
  opens: { as: 'popup', title: 'Your link goes here' },
};
const popup = (): DraftBlock => ({
  id: 'home-popup',
  type: 'text-block',
  props: {
    overlay: POPUP,
    text: 'Open this button’s section in the editor and put in your link.',
  },
});

/** A section the example page doesn't have, from the home page's words. */
function newProps(section: HomeSection): Props | null {
  const { title, text, price, length, button, items = [] } = section;
  switch (section.id) {
    case 'profile':
      return { align: 'center', avatarSize: 136, nameSize: 'xl' };
    case 'product':
      return {
        ...POPUP_LINK,
        title: title ?? 'Something I made',
        ratio: 'video',
        actions: [{ ...POPUP_LINK, label: button ?? 'Get it' }],
      };
    case 'tips':
      return { title, detail: text, amounts: [300, 500, 1000] };
    case 'links':
      return {
        marker: 'arrow',
        links: items.map((item) => ({
          ...POPUP_LINK,
          label: item.title,
          detail: item.text,
        })),
      };
    case 'booking':
      return {
        ...POPUP_LINK,
        title: title ?? 'Book a time',
        detail: text,
        duration: length,
        price,
        buttonLabel: button,
      };
    // No video and no pictures yet: the editor asks for them.
    case 'video':
      return { title: title ?? 'A video' };
    case 'gallery':
      return { images: [], perPhone: 2, perTablet: 2, perComputer: 2 };
    case 'form':
      return {
        title: title ?? 'Join my email list',
        detail: text,
        buttonLabel: 'Join',
        placeholder: 'Your email',
      };
    case 'map':
      return { place: title ?? 'Where to find me', address: text };
    case 'faq':
      return items.length
        ? {
            items: items.map((item) => ({
              question: item.title,
              answer: item.text,
            })),
          }
        : null;
  }
}

/** Their own words over a section's, whichever page it came from. */
function withWords(start: HomeStart, section: HomeSection, props: Props) {
  if (section.id === 'profile')
    return {
      ...props,
      name: start.name,
      ...(start.tagline ? { tagline: start.tagline } : {}),
    };
  if (section.id !== 'product') return props;
  return {
    ...props,
    ...(section.title ? { title: section.title } : {}),
    ...(section.text ? { detail: section.text } : {}),
    ...(section.price
      ? {
          price: {
            ...(isRecord(props.price) ? props.price : {}),
            value: section.price,
          },
        }
      : {}),
  };
}

/** Marks and colours that belong to the example, not to their page. */
function theirs(start: HomeStart, props: Props): Props {
  const { tag, surface, ...rest } = props;
  return {
    ...rest,
    // The example says "Example" over its email form.
    ...(tag !== undefined && !(isRecord(tag) && tag.text === 'Example')
      ? { tag }
      : {}),
    // A colour picked to sit with the example's own look.
    ...(surface !== undefined && !start.look ? { surface } : {}),
  };
}

const usesPopup = (block: DraftBlock) =>
  JSON.stringify(block.props).includes(`"#${POPUP}"`);

/**
 * `blocks`, the example page's sections as a copy takes them (none when
 * there is no example), made into the page they made: only the sections
 * they had, in their order, with their words. `tips` is whether this page
 * can hold a Tip jar; without it that section is left out.
 */
export function homeBlocks(
  start: HomeStart,
  blocks: readonly DraftBlock[],
  { tips = false }: { tips?: boolean } = {}
): DraftBlock[] {
  const made = start.sections.flatMap((section): DraftBlock[] => {
    if (section.id === 'tips' && !tips) return [];
    const type = BLOCK_OF[section.id];
    const found = blocks.find((block) => block.type === type);
    const props = found
      ? theirs(start, found.props as Props)
      : newProps(section);
    if (!props) return [];
    return [
      {
        id: found?.id ?? `home-${section.id}`,
        type,
        props: JSON.parse(JSON.stringify(withWords(start, section, props))),
      },
    ];
  });
  if (!made.some(usesPopup)) return made;
  const text = blocks.find(
    (block) => (block.props as Props | null)?.overlay === POPUP
  );
  return [...made, text ?? popup()];
}

/** Sections of words, which read well across the whole page. */
const FULL_WIDTH = new Set([
  'creator-header',
  'link-list',
  'booking-card',
  'newsletter-band',
  'faq-list',
  'map-card',
  'tip-jar',
]);
/** Sections that take the wider part of a row: a picture, or a video. */
const WIDE = new Set(['featured-link', 'video-tile', 'image-grid']);

/** About how many rows a section takes. Rows grow to fit what's in them. */
const ROWS: Record<string, number> = {
  'creator-header': 9,
  'featured-link': 9,
  'video-tile': 6,
};
const rowsOf = (block: { type: string }) => ROWS[block.type] ?? 5;

type Place = { i: string; x: number; y: number; w: number; h: number };

/**
 * Where each section goes on a tablet and a computer: two to a row in their
 * order, as our example pages are arranged. When one is left over, it is the
 * last one across the page if that is words, or the profile on top, or the
 * last one in the middle. A phone shows them one under the other, in order.
 */
export function homeLayouts(
  blocks: readonly { id: string; type: string; props: unknown }[]
): { tablet: Place[]; desktop: Place[] } {
  const shown = blocks.filter((block) => !(block.props as Props)?.overlay);
  const hidden = blocks.filter((block) => (block.props as Props)?.overlay);
  const rows: (typeof shown)[] = [];
  const left = [...shown];
  const odd = left.length % 2 === 1;
  if (
    odd &&
    left[0].type === 'creator-header' &&
    !FULL_WIDTH.has(left[left.length - 1].type)
  )
    rows.push(left.splice(0, 1));
  while (left.length) rows.push(left.splice(0, 2));

  const tablet: Place[] = [];
  const desktop: Place[] = [];
  let y = 0;
  let tabletY = 0;
  for (const row of rows) {
    const [one, two] = row;
    if (two) {
      const h = Math.max(rowsOf(one), rowsOf(two));
      const wide = WIDE.has(one.type) === WIDE.has(two.type) ? 5 : 6;
      const w = wide === 5 ? 5 : WIDE.has(one.type) ? 6 : 4;
      desktop.push({ i: one.id, x: 0, y, w, h });
      desktop.push({ i: two.id, x: w, y, w: 10 - w, h });
      y += h;
      // A tablet is too narrow for the profile or the product beside another.
      if (row.some((block) => ROWS[block.type] === 9))
        for (const block of row) {
          const h = block.type === 'creator-header' ? 6 : 8;
          tablet.push({ i: block.id, x: 0, y: tabletY, w: 10, h });
          tabletY += h;
        }
      else {
        tablet.push({ i: one.id, x: 0, y: tabletY, w: 5, h: 5 });
        tablet.push({ i: two.id, x: 5, y: tabletY, w: 5, h: 5 });
        tabletY += 5;
      }
      continue;
    }
    const full = FULL_WIDTH.has(one.type);
    const h = one.type === 'creator-header' ? 6 : full ? 3 : rowsOf(one);
    desktop.push({ i: one.id, x: full ? 0 : 2, y, w: full ? 10 : 6, h });
    y += h;
    const tabletH = one.type === 'featured-link' ? 8 : full ? h : 5;
    tablet.push({ i: one.id, x: 0, y: tabletY, w: 10, h: tabletH });
    tabletY += tabletH;
  }
  for (const { id } of hidden) {
    desktop.push({ i: id, x: 0, y: y++, w: 10, h: 1 });
    tablet.push({ i: id, x: 0, y: tabletY++, w: 10, h: 1 });
  }
  return { tablet, desktop };
}

/**
 * The whole page they made, as copyShowcase takes an example: one page, its
 * sections, look and arrangement. `blocks` and `theme` are the example's,
 * or none and the home page's own colours, read with readDesign.
 */
export function homeDraft(
  start: HomeStart,
  base: { blocks: readonly DraftBlock[]; theme: Record<string, unknown> },
  options: { tips?: boolean } = {}
): SiteSnapshot {
  const blocks = homeBlocks(start, base.blocks, options);
  return {
    theme: base.theme,
    pages: [
      {
        id: 'home',
        path: '',
        title: 'Home',
        hidden: false,
        frame: 'beside',
        blocks,
        layouts: homeLayouts(blocks),
      },
    ],
  };
}
