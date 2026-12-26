// The design check (check_design, docs/AGENTS.md): what makes a creator's
// page look broken or plain, read from the draft's own settings, so an AI
// agent can find it and fix it before the creator looks. Every finding
// names the tool and setting that fixes it.
//
// Found on a trial of ten pages on dev (19 Dec 2026), each one a mistake an
// agent made on its own: the photo left at its starting 76px, words round
// the photo shrunk to 7-8px, a ring that ended "• •" because the words
// already ended with a dot, a badge pinned inside a text section over its
// first line, and every page left in the starting look. What only a drawn
// page shows (words escaping a card, two sections overlapping) stays with
// the layout check in e2e and the levuche-ui-review skill.
import {
  cleanTypeScale,
  CATALOGUE_SCRIPTS,
  contrastRatio,
  languageScript,
  missingScripts,
  parseFontRef,
  socialCardHref,
  TEXT_SCRIPT_LABELS,
  textScripts,
  TYPE_ROLES,
  wordRingShape,
  type TextScript,
} from '@levuche/ui';
import { accessibilityNotes } from './accessibility.ts';
import {
  designBodyFont,
  designColors,
  designHeadingColor,
  designHeadingFont,
  designHighlightFont,
  designScheme,
  headingColorProblem,
  pageLanguage,
  type DesignVersion,
  type PageDesign,
} from './design.ts';

export type CheckSeverity = 'high' | 'medium' | 'low';

export interface DesignFinding {
  kind: string;
  severity: CheckSeverity;
  /** The page's address after the site's ('' for the home page). */
  path?: string;
  section_id?: string;
  section_type?: string;
  /** What is wrong, in plain words. */
  what: string;
  /** How to fix it with the tools. */
  fix: string;
}

export interface CheckedBlock {
  id: string;
  type: string;
  props: Record<string, unknown>;
}

export interface CheckedPage {
  path: string;
  blocks: readonly CheckedBlock[];
}

export interface DesignCheckInput {
  design: PageDesign;
  pages: readonly CheckedPage[];
  /** The home page's search and sharing title, if set. */
  shareTitle: string | null;
  /** The width in px of each uploaded picture the check asks about. */
  pictureWidth?: (address: string) => number | null;
}

/** The creator header's photo size when the creator hasn't set one. */
export const STARTING_PHOTO = 76;
/** The smallest photo that reads as the page's own (owner, Dec 2026). */
export const MIN_PHOTO = 96;
/** The photo size the check suggests. */
export const SUGGESTED_PHOTO = 136;
/** Ring words smaller than this are hard to read on a phone. */
export const MIN_RING_TEXT = 10;
/** And smaller than this, hardly at all. */
const TINY_RING_TEXT = 9;
/** A separator the creator typed at the end of the ring words. */
const TRAILING_SEPARATOR = /[•·●|\-–—/]\s*$/;

const NORMAL_TEXT = 4.5;
const LARGE_TEXT = 3;

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const record = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const versionsOf = (design: PageDesign): DesignVersion[] =>
  design.scheme === 'auto'
    ? ['light', 'dark']
    : [designScheme(design) === 'dark' ? 'dark' : 'light'];

const round2 = (value: number) => Math.round(value * 100) / 100;

function colourFindings(design: PageDesign): DesignFinding[] {
  const found: DesignFinding[] = [];
  const defaults = record(design.sectionDefaults) ?? {};
  const surface = record(defaults.surface);
  const button = record(defaults.buttonStyle);
  for (const version of versionsOf(design)) {
    const colors = designColors(design, version);
    const on = version === 'dark' && design.scheme === 'auto' ? ' in dark' : '';
    for (const kind of ['heading', 'subheading'] as const) {
      const own = designHeadingColor(design, kind, version);
      if (!own) continue;
      const problem = headingColorProblem(design, own, version);
      if (problem)
        found.push({
          kind: 'low-contrast',
          severity: 'high',
          what: `The ${kind} colour is ${round2(problem.ratio)}:1 on the page${on}; it needs ${problem.needed}:1 to read.`,
          fix: `set_design with a darker or lighter ${kind}_colour, or null for the look's own.`,
        });
    }
    const card = text(surface?.color);
    if (card && colors.text) {
      const ratio = contrastRatio(colors.text, card);
      if (ratio !== null && ratio < NORMAL_TEXT)
        found.push({
          kind: 'low-contrast',
          severity: 'high',
          what: `Words on the sections' cards are ${round2(ratio)}:1 on ${card}${on}; they need ${NORMAL_TEXT}:1.`,
          fix: 'set_design section_defaults.surface with a card colour further from the words (a near-white on a light page, a near-black on a dark one).',
        });
    }
    const fill = text(button?.fill);
    const ink = text(button?.ink);
    if (fill && ink) {
      const ratio = contrastRatio(ink, fill);
      if (ratio !== null && ratio < NORMAL_TEXT)
        found.push({
          kind: 'low-contrast',
          severity: 'high',
          what: `Button words are ${round2(ratio)}:1 on the button${on}; they need ${NORMAL_TEXT}:1.`,
          fix: 'set_design section_defaults.buttonStyle with an ink of white or near-black, whichever reads on the fill, or a darker fill.',
        });
    }
  }
  return found;
}

function headerFindings(
  block: CheckedBlock,
  path: string,
  pictureWidth: DesignCheckInput['pictureWidth'],
  design: PageDesign
): DesignFinding[] {
  const found: DesignFinding[] = [];
  const where = { path, section_id: block.id, section_type: block.type };
  const props = block.props;
  // The name in the creator's own colour (nameTint): the editor warns when
  // it's faint but saves it, and a name the size of a heading needs 3:1.
  const tint = text(props.nameTint);
  for (const version of tint ? versionsOf(design) : []) {
    const page = designColors(design, version).bg;
    const ratio = page ? contrastRatio(tint, page) : null;
    if (ratio !== null && ratio < LARGE_TEXT)
      found.push({
        ...where,
        kind: 'low-contrast',
        severity: 'high',
        what: `The creator's name is ${round2(ratio)}:1 on the page; a name this size needs ${LARGE_TEXT}:1 to read.`,
        fix: 'update_section with nameTint null (the page’s own colour) or a darker or lighter one.',
      });
  }
  const avatar = text(props.avatar);
  const photo = num(props.avatarSize, STARTING_PHOTO);
  if (avatar && photo < MIN_PHOTO)
    found.push({
      ...where,
      kind: 'profile-small',
      severity: 'medium',
      what: `The creator's photo is ${photo}px, small for the top of their page.`,
      fix: `update_section with avatarSize ${SUGGESTED_PHOTO} (96 at the least).`,
    });
  const width = avatar && pictureWidth ? pictureWidth(avatar) : null;
  if (width !== null && width < photo * 2)
    found.push({
      ...where,
      kind: 'picture-small',
      severity: 'low',
      what: `The photo's file is ${width}px wide, drawn at ${photo}px: it looks soft on a phone's sharp screen.`,
      fix: `Ask the creator for a bigger photo (at least ${photo * 2}px) and upload it with upload_picture.`,
    });
  // Search engines and AI answers read who the creator is from words on
  // the page, not from their photo (Google's AI features guide, Bing).
  if (!text(props.tagline).trim())
    found.push({
      ...where,
      kind: 'no-intro-line',
      severity: 'medium',
      what: 'The top of the page has no line saying who the creator is and what they offer: visitors, search engines and AI answers have only the name to go on.',
      fix: 'update_section with a tagline in the creator’s words, as "Custom cookies and cakes in Austin".',
    });
  const ring = text(props.wordRing).trim();
  if (!ring) return found;
  if (TRAILING_SEPARATOR.test(ring))
    found.push({
      ...where,
      kind: 'ring-double-separator',
      severity: 'medium',
      what: `The words round the photo end with "${ring.slice(-1)}", and Levuche adds its own between repeats, so the ring shows two in a row.`,
      fix: 'update_section with wordRing without the last separator.',
    });
  const words = ring.replace(TRAILING_SEPARATOR, '').trim();
  const shape = wordRingShape(photo, words, '•', props.avatarRing ? 4 : 0);
  if (shape.fontSize < MIN_RING_TEXT)
    found.push({
      ...where,
      kind: 'small-text',
      severity: shape.fontSize < TINY_RING_TEXT ? 'high' : 'medium',
      what: `The words round the photo are ${shape.fontSize}px: too many words for a ${photo}px photo.`,
      fix: `update_section with a bigger avatarSize (${SUGGESTED_PHOTO} or more) or fewer words in wordRing.`,
    });
  return found;
}

function badgeFinding(block: CheckedBlock, path: string): DesignFinding[] {
  const tag = record(block.props.tag);
  if (!tag || !text(tag.text).trim() || tag.place !== 'inside') return [];
  return [
    {
      path,
      section_id: block.id,
      section_type: block.type,
      kind: 'badge-over-content',
      severity: 'medium',
      what: `The badge "${text(tag.text).trim()}" is pinned inside the section, over its content: on a phone it covers the first words.`,
      fix: 'update_section with tag.place "above" (or "edge", across the corner).',
    },
  ];
}

/** Link words that don't say where a link goes (2.4.4). */
const VAGUE_LINK =
  /^(click( here)?|tap( here)?|here|link|this link|more|read more|learn more|see more|go|open|visit)[.!:]*$/i;
/** Alt text that is a file name or a stand-in, not a description (1.1.1). */
const FILE_LIKE_ALT =
  /(\.(jpe?g|png|webp|gif|heic|avif|svg)$)|^(img|image|photo|picture|pic|dsc|screenshot|untitled)[\s_-]*\d*$/i;
/**
 * Words that tell a reader a link is paid for (#1252), whole words only, in
 * English and in each of the languages Levuche's own words come in. A page
 * in another language isn't checked: its words can't be judged here.
 */
const PAID_WORDS: Record<string, string> = {
  en: 'paid|ads?|advert|advertisement|sponsor(?:ed|s)?|sponsorship|gifted|affiliates?|commissions?|partners?|partnership',
  hi: 'विज्ञापन|प्रायोजित|एफ़?िलिएट|अफ़?िलिएट|कमीशन|पेड|भुगतान|पार्टनर|साझेदारी',
  es: 'anuncio|publicidad|patrocinad[oa]s?|afiliad[oa]s?|comisi[oó]n(?:es)?|pagad[oa]s?|regalad[oa]s?|colaboraci[oó]n',
  de: 'anzeige|werbung|gesponsert|affiliate-?links?|provision|bezahlt|geschenkt|partner|partnerlink|partnerschaft',
  fr: 'publicit[eé]|pub|annonce|sponsoris[eé]e?s?|affili[eé]e?s?|affiliation|r[eé]mun[eé]r[eé]e?s?|pay[eé]e?s?|offerte?s?|partenaires?|partenariat',
  pt: 'an[uú]ncio|publicidade|patrocinad[oa]s?|afiliad[oa]s?|comiss[aã]o|comiss[oõ]es|pag[oa]s?|parceri?as?|parceir[oa]s?',
};
const saysPaid = (words: string, language: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}])(?:${PAID_WORDS.en}|${PAID_WORDS[language]})(?![\\p{L}\\p{M}\\p{N}])`,
    'iu'
  ).test(words.normalize('NFC'));

/** Letters in scripts other than Latin, to catch a page in the wrong language. */
const NOT_LATIN =
  /[\u0370-\u03ff\u0400-\u04ff\u0590-\u05ff\u0600-\u06ff\u0900-\u0dff\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/gu;
const LATIN = /[a-z\u00c0-\u024f]/giu;

/** Every object inside a section's settings, with the setting it sits in. */
function* objectsIn(
  value: unknown,
  at = ''
): Generator<{ at: string; one: Record<string, unknown> }> {
  if (Array.isArray(value))
    for (const [i, item] of value.entries())
      yield* objectsIn(item, `${at}[${i}]`);
  else if (record(value)) {
    const one = value as Record<string, unknown>;
    yield { at, one };
    for (const [key, inner] of Object.entries(one))
      if (typeof inner === 'object' && inner !== null)
        yield* objectsIn(inner, at ? `${at}.${key}` : key);
  }
}

/** All the words a site's pages show, as one text (app#1154 reads it too). */
export const pageWords = (pages: readonly CheckedPage[]): string =>
  pages
    .flatMap((page) => page.blocks.flatMap((block) => wordsOf(block.props)))
    .join(' ');

/** All the words a section shows, for the language check. */
function wordsOf(value: unknown, into: string[] = []): string[] {
  if (typeof value === 'string') {
    if (!/^(https?:|#|mailto:|tel:)/.test(value)) into.push(value);
  } else if (Array.isArray(value)) value.forEach((one) => wordsOf(one, into));
  else if (record(value))
    for (const [key, inner] of Object.entries(value as Record<string, unknown>))
      if (!/^(href|src|avatar|poster|url|icon|color|colour)$/i.test(key))
        wordsOf(inner, into);
  return into;
}

function contentFindings(block: CheckedBlock, path: string): DesignFinding[] {
  const found: DesignFinding[] = [];
  const where = { path, section_id: block.id, section_type: block.type };
  const labels = new Map<string, Set<string>>();
  for (const { at, one } of objectsIn(block.props)) {
    const href = text(one.href).trim();
    const label = text(one.label).trim();
    if (href && label) {
      if (VAGUE_LINK.test(label))
        found.push({
          ...where,
          kind: 'vague-link',
          severity: 'medium',
          what: `A link says only "${label}": a screen reader user hearing the links on their own can't tell where it goes.`,
          fix: `update_section with ${at || 'the link'}.label saying where it goes, as "Watch my studio tour".`,
        });
      const hrefs = labels.get(label.toLowerCase()) ?? new Set<string>();
      hrefs.add(href);
      labels.set(label.toLowerCase(), hrefs);
    }
    const alt = text(one.alt).trim();
    if (alt && FILE_LIKE_ALT.test(alt))
      found.push({
        ...where,
        kind: 'alt-not-description',
        severity: 'medium',
        what: `A picture's description is "${alt}", a file name or stand-in: screen readers read it out as it is.`,
        fix: `update_section with ${at ? `${at}.alt` : 'alt'} describing what the picture shows, or "" if it is only decoration.`,
      });
  }
  for (const [label, hrefs] of labels)
    if (hrefs.size > 1)
      found.push({
        ...where,
        kind: 'same-words-different-links',
        severity: 'low',
        what: `${hrefs.size} links say "${label}" but go to different places.`,
        fix: 'update_section so each link’s words say where it goes.',
      });
  return found;
}

/**
 * What the creator's own list says is hard to read or use (#734,
 * accessibility.ts), so an agent finds the same: a picture with no words, a
 * section's own colours too faint, a hidden focus outline.
 */
function hardToUseFindings(
  blocks: readonly CheckedBlock[],
  design: PageDesign,
  path?: string
): DesignFinding[] {
  return accessibilityNotes(blocks, design)
    .filter((note) => blocks.length > 0 === (note.blockId !== null))
    .map(({ kind, blockId, setting, what }) => ({
      ...(blockId
        ? {
            path,
            section_id: blockId,
            section_type: blocks.find(({ id }) => id === blockId)?.type,
          }
        : {}),
      kind: {
        picture: 'picture-not-described',
        colour: 'low-contrast',
        outline: 'focus-outline-hidden',
      }[kind],
      severity: kind === 'colour' ? 'high' : 'medium',
      what,
      fix:
        kind === 'picture'
          ? `update_section with ${setting} saying what the picture shows, in a few words.`
          : kind === 'colour'
            ? `update_section with ${setting} as a colour that reads.`
            : `${blockId ? 'update_section' : 'set_design'} with ${blockId ? setting : 'custom_css'} without that outline rule, or with a :focus-visible outline of its own.`,
    }));
}

/**
 * Links marked paid with no label (`sponsored: "hidden"`, #1252): that
 * choice is for a link whose own words say it, as advertising rules in the
 * US and India ask for the disclosure beside the link.
 */
function paidLinkFindings(
  block: CheckedBlock,
  path: string,
  language: string
): DesignFinding[] {
  if (!Object.hasOwn(PAID_WORDS, language)) return [];
  const found: DesignFinding[] = [];
  for (const { at, one } of objectsIn(block.props)) {
    if (one.sponsored !== 'hidden' || !text(one.href).trim()) continue;
    // The link's own words, not those of other links it holds.
    const words = Object.entries(one)
      .filter(([key]) => !/^(href|src|icon|id)$/i.test(key))
      .map(([, value]) => text(value));
    if (saysPaid(words.join(' \n '), language)) continue;
    const name = text(one.label).trim() || text(one.title).trim();
    const setting = at ? `${at}.sponsored` : 'sponsored';
    found.push({
      path,
      section_id: block.id,
      section_type: block.type,
      kind: 'paid-link-unlabelled',
      severity: 'medium',
      what: `${name ? `The link "${name}"` : 'A link'} is marked paid with no label, and its own words don't say so: visitors can't tell it is paid, which advertising rules in the US and India ask for.`,
      fix: `update_section with ${setting} true (shows "Ad") or "affiliate", or say in the link's own words that it is paid.`,
    });
  }
  return found;
}

function languageFinding(
  design: PageDesign,
  pages: readonly CheckedPage[]
): DesignFinding[] {
  const words = pages
    .flatMap((page) => page.blocks.flatMap((block) => wordsOf(block.props)))
    .join(' ');
  const other = words.match(NOT_LATIN)?.length ?? 0;
  const latin = words.match(LATIN)?.length ?? 0;
  const language = pageLanguage(design);
  const latinLanguage =
    /^(en|es|fr|de|it|pt|nl|sv|da|nb|no|fi|pl|cs|ro|hu|tr|id|ms|vi|sw|tl)(-|$)/i;
  if (other >= 40 && other > latin && latinLanguage.test(language))
    return [
      {
        kind: 'page-language',
        severity: 'high',
        what: `Most of the page's words are not in the Latin alphabet, but its language is set to "${language}": screen readers read them with the wrong voice.`,
        fix: 'set_design with the language the page is written in, as "hi" for Hindi or "ar" for Arabic.',
      },
    ];
  return [];
}

/**
 * A page font without the letters of the page's words or language
 * (ui#471): those words show in another font, so the page looks mixed.
 * Only free fonts can be checked; Latin letters are left to the Latin
 * check of each font.
 */
function fontScriptFindings(
  design: PageDesign,
  pages: readonly CheckedPage[]
): DesignFinding[] {
  const words = pages
    .flatMap((page) => page.blocks.flatMap((block) => wordsOf(block.props)))
    .join(' ');
  const scripts = new Set<TextScript>(
    textScripts(words).filter(
      (script) => script !== 'latin' && script !== 'latin-ext'
    )
  );
  const language = languageScript(pageLanguage(design));
  if (language) scripts.add(language);
  if (!scripts.size) return [];
  const found: DesignFinding[] = [];
  const fonts: [string, string | null | undefined][] = [
    ['body_font', designBodyFont(design)],
    ['heading_font', designHeadingFont(design)],
    ['highlight_font', designHighlightFont(design)],
  ];
  for (const [setting, font] of fonts) {
    if (!font) continue;
    const missing = missingScripts(font, [...scripts]);
    if (!missing.length) continue;
    const names = missing.map((script) => TEXT_SCRIPT_LABELS[script]);
    // Japanese fonts draw Chinese characters too.
    const free = missing
      .map((script) => (script === 'han' ? 'japanese' : script))
      .find((script) =>
        (CATALOGUE_SCRIPTS as readonly string[]).includes(script)
      );
    found.push({
      kind: 'font-script',
      severity: setting === 'highlight_font' ? 'low' : 'medium',
      what: `The ${setting.replace('_', ' ')} (${font}) has no ${names.join(' or ')} letters, which the page's words or language use, so those words show in another font.`,
      fix: free
        ? `set_design with a ${setting} that has them: list_fonts with script "${free}" lists the free ones.`
        : `set_design with a ${setting} that has them: no free font does yet, so an uploaded font or one every device has.`,
    });
  }
  return found;
}

/**
 * Whether the page links to the creator's own profiles, from its social
 * icons or its social cards (#1237). They become the page's sameAs, which
 * ties it to them in search and AI answers (sites/src/structured-data.ts).
 */
export const hasOwnProfiles = (
  pages: readonly Pick<CheckedPage, 'blocks'>[]
): boolean =>
  pages.some((page) =>
    page.blocks.some(({ type, props }) =>
      type === 'social-card'
        ? socialCardHref(props.platform, props.handle, props.href) !== null
        : type === 'social-icons' &&
          [...objectsIn(props)].some(({ one }) => text(one.href).trim())
    )
  );

/** Every finding for a site's draft, the worst first. */
export function checkDesign(input: DesignCheckInput): DesignFinding[] {
  const found: DesignFinding[] = [...colourFindings(input.design)];
  const language = pageLanguage(input.design).toLowerCase().split('-')[0];
  for (const page of input.pages)
    for (const block of page.blocks) {
      if (block.type === 'creator-header')
        found.push(
          ...headerFindings(block, page.path, input.pictureWidth, input.design)
        );
      found.push(...badgeFinding(block, page.path));
      found.push(...contentFindings(block, page.path));
      found.push(...hardToUseFindings([block], input.design, page.path));
      found.push(...paidLinkFindings(block, page.path, language));
    }
  found.push(...hardToUseFindings([], input.design));
  found.push(...languageFinding(input.design, input.pages));
  found.push(...fontScriptFindings(input.design, input.pages));
  if (input.pages.length && !hasOwnProfiles(input.pages))
    found.push({
      kind: 'no-own-profiles',
      severity: 'low',
      path: '',
      what: 'The page links to none of the creator’s own profiles, so search engines and AI answers can’t tie it to their Instagram or YouTube.',
      fix: 'add_section social-icons with the creator’s own profile links.',
    });
  // Colours or fonts of its own are a look too, picked or not (#1237).
  const { look, colors, darkColors, font, headingFont, displayFont } =
    input.design;
  const styled =
    look ||
    font ||
    headingFont ||
    displayFont ||
    Object.values({ ...colors, ...darkColors }).some(Boolean);
  if (!styled)
    found.push({
      kind: 'starting-look',
      severity: 'low',
      what: 'The page is still in Levuche’s starting look, so it looks like every new page.',
      fix: 'set_design with a look, colours and fonts that fit the creator: their own colours (from their photos and posts) or ones that suit their kind of page.',
    });
  const fonts = new Set(
    [
      designBodyFont(input.design),
      designHeadingFont(input.design),
      designHighlightFont(input.design),
    ].filter((one): one is string => typeof one === 'string' && one !== '')
  );
  // The page's text styles (app#1142) can name fonts of their own; one that
  // says "heading" or "text" follows a font counted above.
  const scale = cleanTypeScale(input.design.typeScale);
  for (const role of TYPE_ROLES) {
    const ref = parseFontRef(scale?.[role]?.family);
    if (ref?.kind === 'catalogue') fonts.add(`g:${ref.id}`);
    else if (ref?.kind === 'device' || ref?.kind === 'upload')
      fonts.add(ref.id);
  }
  if (fonts.size > 2)
    found.push({
      kind: 'too-many-fonts',
      severity: 'low',
      what: `The page uses ${fonts.size} fonts; it reads calmer with one, or two that differ clearly.`,
      fix: 'set_design with highlight_font null, or the heading_font the same as body_font.',
    });
  if (!input.shareTitle?.trim())
    found.push({
      kind: 'no-share-title',
      severity: 'low',
      path: '',
      what: 'The page has no title for search engines and shared links.',
      fix: 'set_sharing with a title in the creator’s words.',
    });
  const order: Record<CheckSeverity, number> = { high: 0, medium: 1, low: 2 };
  return found.sort((a, b) => order[a.severity] - order[b.severity]);
}
