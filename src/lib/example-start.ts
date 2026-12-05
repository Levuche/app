import {
  blockInfo,
  exampleBySlug,
  exampleStarter,
  exampleTheme,
  type Example,
  type SiteTheme,
} from '@levuche/ui';
import {
  starterBlocks,
  type StarterBlock,
  type StartingLayoutId,
} from './starter.ts';

/*
 * Starting a new page from one of levuche.com's example pages (#171). Kept
 * apart from starter.ts, which reads nothing from @levuche/ui, so the
 * database's tests can use the usual start without loading the blocks.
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

/** How a new page starts: its home page's blocks and, from an example, its theme. */
export interface SiteStart {
  blocks: StarterBlock[];
  theme?: SiteTheme;
}

/**
 * A new page's start: the example's sections and theme with its made-up
 * words, links and pictures taken out (exampleStarter), or the starting
 * layout they picked (the default one when none).
 */
export function siteStart(
  siteName: string,
  example?: Example,
  layout?: StartingLayoutId
): SiteStart {
  if (!example) return { blocks: starterBlocks(siteName, layout) };
  return {
    blocks: exampleStarter(example, { name: siteName }),
    theme: exampleTheme(example),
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
