/**
 * The starting layouts a new site picks from (#18): the blocks its home page
 * opens with in the editor, as @levuche/ui block ids and their settings.
 * Lists start empty and nothing else is filled in but the page's name, so
 * nothing made up ever goes live: until the creator fills a block in, the
 * editor asks for it and the live page leaves it out. Where each block sits
 * on a phone, a tablet and a desktop comes from the grid's own arrangement
 * until the creator moves something.
 *
 * A single pack layout waits for packs (#32), and a shop that sells on the
 * page waits for selling (#28): until then "Links and shop" shows pictures
 * that link to wherever the creator sells.
 */
export interface StarterBlock {
  type: string;
  props: Record<string, unknown>;
}

export const STARTING_LAYOUTS = [
  {
    id: 'links',
    label: 'Links',
    hint: 'Your name, your social accounts and a list of links.',
    blocks: ['social-icons', 'link-list'],
  },
  {
    id: 'video',
    label: 'Video creator',
    hint: 'A video up top, then your social accounts and links.',
    blocks: ['youtube-video', 'social-icons', 'link-list'],
  },
  {
    id: 'shop',
    label: 'Links and shop',
    hint: 'Pictures of what you sell, each linking to where to buy it, then your links.',
    blocks: ['social-icons', 'image-grid', 'link-list'],
  },
  {
    id: 'minimal',
    label: 'Minimal',
    hint: 'Just your name and a list of links.',
    blocks: ['link-list'],
  },
] as const;

export type StartingLayoutId = (typeof STARTING_LAYOUTS)[number]['id'];

export const DEFAULT_LAYOUT: StartingLayoutId = 'links';

/** `value` when it names a starting layout, else the default one. */
export function startingLayout(value: unknown): StartingLayoutId {
  return STARTING_LAYOUTS.some((layout) => layout.id === value)
    ? (value as StartingLayoutId)
    : DEFAULT_LAYOUT;
}

/** What a block starts with: its required lists empty, nothing made up. */
const EMPTY: Record<string, Record<string, unknown>> = {
  'social-icons': { links: [] },
  'link-list': { links: [] },
  'image-grid': { images: [] },
};

export function starterBlocks(
  siteName: string,
  layout: StartingLayoutId = DEFAULT_LAYOUT
): StarterBlock[] {
  const chosen =
    STARTING_LAYOUTS.find((option) => option.id === layout) ??
    STARTING_LAYOUTS[0];
  return [
    { type: 'creator-header', props: { name: siteName } },
    ...chosen.blocks.map((type) => ({ type, props: { ...EMPTY[type] } })),
  ];
}
