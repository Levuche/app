/*
 * Old pages draw exactly as before (app#1140). Free fonts changed how a
 * page's fonts are read, so this draws pages saved before them (every ui
 * example page, every ready-made look, every font from the Design tab's old
 * lists, an uploaded font and section heading fonts from the old list) and
 * gives a fingerprint of each drawing. old-pages.test.ts compares them with
 * old-pages.snapshot.json, which was drawn by the app before free fonts
 * (Levuche/app dev on 22 Dec 2026, when the custom fonts branch last took
 * dev in, with @levuche/ui dev of the same day; first drawn from dev at the
 * start of the work with v0.28.0).
 *
 * ui 0.32.7 changed what its example pages hold (ui#566: shops, songs and
 * newsletters, no made-up tick). Their fingerprints, and those of the designs
 * drawn around the first one, were drawn again from the new examples by ui
 * 0.32.6, so they still say what 0.32.7 has to match.
 *
 * ui 0.32.9 changed what its musicians' and podcasters' example pages hold
 * (ui#575). Those 15 fingerprints were drawn again the same way, from the new
 * examples by ui 0.32.8.
 *
 * To draw the snapshot again from older code, put this file in that copy
 * of the app and run `node scripts/old-pages-snapshot.ts` there. Only add
 * pages here, never change one, or the comparison stops meaning anything.
 * Where ui renames what draws the same, sameDrawing() reads the new name as
 * the old one, so the snapshot stays the one from before.
 */
import { createHash } from 'node:crypto';
import { createElement, type ComponentType, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as ui from '@levuche/ui';
import { readyProps } from './blocks.ts';
import * as design from './design.ts';
import { appUrl } from './site.ts';

type Section = { type: string; props: Record<string, unknown> };
type Theme = Record<string, unknown>;

/** How a page's design becomes the theme it's drawn with. */
export type ThemeOf = (
  page: design.PageDesign,
  sections: readonly Section[]
) => Theme;

/** A section as the live page draws it. */
function section(block: Section, index: number): ReactNode {
  const info = ui.blockInfo(block.type);
  if (!info) return null;
  const component = (ui as unknown as Record<string, ComponentType>)[
    info.component
  ];
  if (!component) return null;
  const ready = readyProps(block.type, block.props);
  const props = ready.missing.length ? block.props : ready.props;
  return createElement(component, { key: index, ...props } as never);
}

/** A page drawn: its theme around its sections. */
function draw(theme: Theme, sections: readonly Section[]): string {
  return sameDrawing(
    renderToStaticMarkup(
      createElement(
        ui.CreatorTheme as ComponentType<{
          theme: Theme;
          children?: ReactNode;
        }>,
        { theme },
        sections.map(section)
      )
    )
  );
}

/**
 * ui 0.32.4 gave words set apart a second colour, for small words where the
 * page's own is faint (app#731). Its class asks for that colour first and
 * falls back to the old one, so a page without it draws as before. A page
 * that sets one says so in its style, which still counts as a change.
 *
 * ui 0.32.6 tells a list to fill its section, which it already did unless
 * the section's words are centred or at the end, where it shrank to a
 * sliver, and lets words too long for their card break or go below what
 * stands beside them (ROOM). It also puts a name and its tick in a wrapper,
 * so the tick stays after the name's last word (NAME_AND_TICK).
 */
const SMALL_ICON =
  'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
const ROOM: readonly (readonly [now: string, before: string])[] = [
  ['@container m-0 grid w-full gap-4', '@container m-0 grid gap-4'],
  ['class="@container w-full"', 'class="@container"'],
  ['class="m-0 list-none p-0 w-full', 'class="m-0 list-none p-0'],
  ['data-items-frame="" class="w-full"', 'data-items-frame=""'],
  ['data-items-frame="" class="w-full ', 'data-items-frame="" class="'],
  [
    'flex min-w-0 flex-col gap-0.5 [overflow-wrap:anywhere] ',
    'flex min-w-0 flex-col gap-0.5 ',
  ],
  ['text-block-title m-0 min-w-0 font-bold', 'text-block-title m-0 font-bold'],
  ['data-part="text" class="min-w-0">', 'data-part="text">'],
  ['data-edit-kind="text" class="min-w-0">', 'data-edit-kind="text">'],
  ['class="min-w-0 whitespace-pre-line"', 'class="whitespace-pre-line"'],
  [
    `inline-flex items-center gap-1.5 [overflow-wrap:anywhere]"><svg ${SMALL_ICON} class="flex-none">`,
    `inline-flex items-center gap-1.5"><svg ${SMALL_ICON}>`,
  ],
  ['class="font-semibold [overflow-wrap:anywhere]"', 'class="font-semibold"'],
  // A long sign-up button goes below its box.
  ['class="flex gap-2 flex-row flex-wrap"', 'class="flex gap-2 flex-row"'],
  ['flex-[1_1_5rem]', 'flex-1'],
  ['max-w-full flex-none [overflow-wrap:anywhere]', 'flex-none'],
];
const NAME_AND_TICK =
  /<span data-name-tick=""(?: style="[^"]*")?><span>(<span data-part="name"[^>]*>[^<]*<\/span>)<\/span>(<span[^>]* data-tick=""[^>]*><svg[^>]*><path[^>]*><\/path><\/svg><\/span>)<\/span>/g;

/**
 * ui 0.32.9 (app#1953) puts a link under a player that opens in place, shown
 * once it's open, with a box around the two; tells the browser to draw the
 * slider's arrows on a page with no script; draws a map in the Map card's
 * empty box; and draws the small map's lines in a colour that shows. All four
 * were asked for, and nothing else on a page moved.
 */
const PLAYER_BOX =
  /<div class="w-full">(<details class="[^"]*) peer\/player("(?:(?!<\/details>).)*<\/details>)<a [^>]*data-player-page=""[^>]*>[^<]*<\/a><\/div>/gs;
const SLIDER_ARROWS = / data-css-arrows="" style="--carousel-previous:[^"]*"/g;
const CARD_MAP =
  /(cursor-pointer" data-part="media">)<svg aria-hidden="true" data-map-drawing=""(?:(?!<\/svg>).)*<\/svg>/gs;

const sameDrawing = (html: string) =>
  ROOM.reduce((all, [now, before]) => all.replaceAll(now, before), html)
    .replace(NAME_AND_TICK, '$1$2')
    .replace(PLAYER_BOX, '$1$2')
    .replace(SLIDER_ARROWS, '')
    .replace(CARD_MAP, '$1')
    .replaceAll(
      'bg-site-surface-2 text-site-text-2/35 absolute',
      'bg-site-surface-2 text-site-border absolute'
    )
    .replaceAll(
      'var(--site-highlight-title,var(--site-highlight-color,currentColor))',
      'var(--site-highlight-color,currentColor)'
    )
    .replaceAll(
      'var(--site-highlight-small,var(--site-highlight-color,currentColor))',
      'var(--site-highlight-color,currentColor)'
    )
    .replaceAll(
      'var(--site-highlight-small,var(--site-highlight-color,var(--site-text)))',
      'var(--site-highlight-color,var(--site-text))'
    );

const fingerprint = (text: string) =>
  createHash('sha256').update(text).digest('hex').slice(0, 16);

/** An uploaded font, as the app keeps one. */
const UPLOADED = {
  family: 'Brand Sans',
  src: `${appUrl}/fonts/11111111-1111-4111-8111-111111111111.woff2`,
  format: 'woff2',
  weight: 100,
  weightTo: 900,
  style: 'normal',
} as const;

/**
 * Every old page, by name, with the fingerprint of its drawing and of what
 * the Design tab offers it.
 */
export function oldPageFingerprints(themeOf: ThemeOf): Record<string, string> {
  const found: Record<string, string> = {};
  const examples = ui.EXAMPLES as unknown as {
    slug: string;
    category: string;
    theme: string;
    blocks: Section[];
  }[];
  // Every ui example page, drawn from its own theme as written.
  for (const example of examples) {
    const theme = ui.exampleTheme(example) as Theme;
    found[`example ${example.category}/${example.slug}`] = fingerprint(
      draw(theme, example.blocks)
    );
  }
  // The app's designs, read as a saved page is, around one example's
  // sections and a section heading font from each old list entry.
  const sample = examples[0]!.blocks.slice(0, 6);
  const page = (name: string, saved: unknown, sections = sample) => {
    const read = design.readDesign(saved);
    found[`design ${name}`] = fingerprint(
      draw(themeOf(read, sections), sections)
    );
    found[`preloads ${name}`] = fingerprint(
      JSON.stringify(design.pageFontPreloads(read))
    );
    found[`choices ${name}`] = fingerprint(
      JSON.stringify(
        design
          .designFontChoices(read)
          .filter((one) => !(one as { catalogue?: true }).catalogue)
      )
    );
  };
  page('never picked a look', {});
  for (const look of Object.keys(ui.SITE_LOOKS))
    page(`look ${look}`, design.lookDesign(look as never));
  for (const font of design.DESIGN_FONTS) {
    page(`words ${font.id}`, design.withBodyFont({}, font.id));
    page(
      `headings ${font.id}`,
      design.withHeadingFont(design.lookDesign('paper'), font.id)
    );
  }
  page('a font list typed before', { font: "'Sora', Georgia, serif" });
  page('a heading font list typed before', {
    headingFont: "'Iowan Old Style', Georgia, serif",
    font: 'system-ui, sans-serif',
  });
  const uploaded = design.withHeadingFont(
    design.withBodyFont(design.withOwnFont({}, UPLOADED), 'Brand Sans'),
    'Brand Sans'
  );
  page('an uploaded font', uploaded);
  for (const font of ui.SITE_FONTS)
    page(
      `section heading font ${font.id}`,
      design.lookDesign('soft'),
      sample.map((block) => ({
        ...block,
        props: { ...block.props, headingFont: font.stack },
      }))
    );
  return found;
}
