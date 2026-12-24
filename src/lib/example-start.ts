import {
  GRID_SCREENS,
  blockGridSize,
  blockInfo,
  EXAMPLE_THEMES,
  exampleBySlug,
  examplePicturesFrom,
  exampleTheme,
  fitLayout,
  type Example,
  type ExampleTheme,
  type GridLayout,
  type GridScreen,
  type SiteTheme,
} from '@levuche/ui';
import {
  designColors,
  readDesign,
  withRows,
  type PageDesign,
} from './design.ts';
import { DEFAULT_PAGE_FRAME, type PageFrame } from './page-layout.ts';
import { PRODUCTION_WEBSITE_URL } from './site.ts';
import {
  starterBlocks,
  type StarterBlock,
  type StartingLayoutId,
} from './starter.ts';

/*
 * Starting a page from, or applying, one of levuche.com's example pages
 * (#171, #580). Kept apart from starter.ts, which reads nothing from
 * @levuche/ui, so the database's tests can use the usual start without
 * loading the blocks.
 */

/**
 * The example a new page starts from: `?example=<category>/<slug>`, as
 * levuche.com's example pages send it. Undefined for anything else, so an
 * unknown or missing example starts the usual way.
 */
export function exampleFrom(value: unknown): Example | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^([a-z]+)\/([a-z0-9-]+)$/.exec(value.trim());
  return match ? exampleBySlug(match[1], match[2]) : undefined;
}

/**
 * How a creator takes an example (#580): `copy`, the whole example (its
 * sections with their sample words, links and pictures, its look and its
 * one-column frame); `look`, its look only, over their own sections.
 */
export const EXAMPLE_STARTS = ['copy', 'look'] as const;
export type ExampleStart = (typeof EXAMPLE_STARTS)[number];

/** How to start from an example, from a form; anything else copies it. */
export function exampleStartFrom(value: unknown): ExampleStart {
  return value === 'look' ? 'look' : 'copy';
}

/**
 * How applying an example changes a page that's already there (#581):
 * `replace` its home page with the whole example, take its `look` only, or
 * `add` the example's sections, filled in, to the end.
 */
export const EXAMPLE_APPLIES = ['replace', 'look', 'add'] as const;
export type ExampleApply = (typeof EXAMPLE_APPLIES)[number];

export function isExampleApply(value: unknown): value is ExampleApply {
  return (EXAMPLE_APPLIES as readonly unknown[]).includes(value);
}

/**
 * Where a copied example's pictures come from: levuche.com in every
 * environment, because dev.levuche.com is behind team sign-in and a creator
 * page's visitors couldn't load them from there.
 */
export const SAMPLE_PICTURES_ORIGIN = PRODUCTION_WEBSITE_URL;

/** Settings never copied from an example: a verified tick is a claim. */
const CLAIMS = new Set(['verified']);

/**
 * An example's sections exactly as levuche.com draws them, for a creator's
 * page: sample words, links, lists and settings as they are, pictures from
 * levuche.com (SAMPLE_PICTURES_ORIGIN), and the header named `name` when
 * given. Only the verified tick stays off.
 */
export function exampleCopy(
  example: Pick<Example, 'blocks'>,
  name?: string
): StarterBlock[] {
  return examplePicturesFrom(example.blocks, SAMPLE_PICTURES_ORIGIN).map(
    (block) => {
      const props = Object.fromEntries(
        Object.entries(block.props).filter(([key]) => !CLAIMS.has(key))
      );
      if (block.type === 'creator-header' && name) props.name = name;
      return { type: block.type, props };
    }
  );
}

/** Parts of a saved design that are the creator's own, not a look. */
const OWN_DESIGN = ['language', 'fonts', 'customCss'] as const;

/**
 * The design a page gets from an example's look: the example's colours,
 * fonts, cards, corners, buttons, hover and background in place of the
 * page's, keeping what is the creator's own (the page's language, fonts
 * they uploaded and their CSS). Read as the Design tab saves one.
 */
export function exampleLook(
  example: Pick<Example, 'theme'>,
  current: unknown = {}
): PageDesign {
  const saved = readDesign(current);
  const own = Object.fromEntries(
    OWN_DESIGN.filter((key) => saved[key] !== undefined).map((key) => [
      key,
      saved[key],
    ])
  );
  return readDesign({ ...exampleTheme(example), ...own });
}

/** The colours that tell one example theme from another. */
const THEME_COLORS = ['bg', 'surface', 'text', 'accent', 'link'] as const;

const sameColors = (one: PageDesign, other: PageDesign): boolean => {
  const a = designColors(one);
  const b = designColors(other);
  return THEME_COLORS.every(
    (key) => (a[key] ?? '').toLowerCase() === (b[key] ?? '').toLowerCase()
  );
};

/**
 * The example theme a page with no look has (#701): a page started from an
 * example, or given an example's look, keeps that theme's colours and none
 * of the six looks, so the Design tab names the theme in place of a picked
 * look. Null once they pick a look or change the theme's main colours.
 */
export function exampleThemeOn(design: PageDesign): ExampleTheme | null {
  if (design.look || !design.colors) return null;
  return (
    EXAMPLE_THEMES.find((theme) =>
      sameColors(design, readDesign(exampleTheme({ theme: theme.id })))
    ) ?? null
  );
}

/**
 * The frame a copy of an example takes: a page of tiles (an example with a
 * `grid`) is arranged on the grid, so it takes the usual frame; every other
 * example is one column, as levuche.com draws it.
 */
export function exampleFrame(example: Pick<Example, 'grid'>): PageFrame {
  return example.grid ? DEFAULT_PAGE_FRAME : 'column';
}

/**
 * The look a copy of an example is saved with: its theme, and even rows for
 * a page of tiles, without which its tiles wouldn't be squares.
 */
export function exampleCopyTheme(
  example: Pick<Example, 'theme' | 'grid'>,
  current: unknown = {}
): PageDesign {
  const look = exampleLook(example, current);
  return example.grid ? withRows(look, 'even') : look;
}

/**
 * A copied page of tiles' arrangement on each screen (#536): the example's
 * `grid`, its places given to the page's new sections in order (`blocks`,
 * as the store made them from exampleCopy), and passed through fitLayout so
 * each keeps its kind's limits. Undefined for an example without a grid, or
 * when the sections aren't the example's, one for one.
 */
export function exampleArrangement(
  example: Pick<Example, 'grid'>,
  blocks: readonly {
    id: string;
    type: string;
    props: Record<string, unknown>;
  }[]
): Record<GridScreen, GridLayout> | undefined {
  const grid = example.grid;
  if (!grid) return undefined;
  if (GRID_SCREENS.some((screen) => grid[screen].length !== blocks.length))
    return undefined;
  const specs = blocks.map((block) => ({
    i: block.id,
    kind: blockInfo(block.type)?.kind ?? ('card' as const),
    size: blockGridSize(block.type, block.props),
  }));
  return Object.fromEntries(
    GRID_SCREENS.map((screen) => [
      screen,
      fitLayout(
        grid[screen].map((place, at) => ({ i: blocks[at].id, ...place })),
        specs,
        screen,
        // A copied page of tiles is saved with even rows (exampleCopyTheme).
        'even'
      ),
    ])
  ) as Record<GridScreen, GridLayout>;
}

/** How a new page starts: its home page's blocks and, from an example, its look. */
export interface SiteStart {
  blocks: StarterBlock[];
  theme?: SiteTheme | PageDesign;
  /** The home page's frame, when it isn't the usual one. */
  frame?: PageFrame;
  /** The example copied whole, for its arrangement once the sections exist. */
  copied?: Example;
}

/**
 * A new page's start: from an example, a copy of it (its sections with
 * their sample content, its theme and one column, or for a page of tiles
 * the usual frame with even rows, as levuche.com draws it)
 * or, with `how` 'look', the starting layout they picked in its theme;
 * without one, the starting layout they picked (the default one when none).
 */
export function siteStart(
  siteName: string,
  example?: Example,
  layout?: StartingLayoutId,
  how: ExampleStart = 'copy'
): SiteStart {
  if (!example) return { blocks: starterBlocks(siteName, layout) };
  const theme = exampleTheme(example);
  if (how === 'look') return { blocks: starterBlocks(siteName, layout), theme };
  return {
    blocks: exampleCopy(example, siteName),
    theme: exampleCopyTheme(example),
    frame: exampleFrame(example),
    copied: example,
  };
}

const SHORT = new Set(['faq', 'qr', 'cta']);

/** A block's name in plain words, as "Creator header" for CreatorHeader. */
export function blockName(type: string): string {
  const words = (blockInfo(type)?.component ?? type)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/-/g, ' ')
    .toLowerCase()
    .split(' ')
    .map((word) => (SHORT.has(word) ? word.toUpperCase() : word))
    .join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
