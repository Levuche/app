/*
 * What the font picker lists (ui#464, part of #1135): the creator's own
 * uploaded fonts, the free catalogue built by scripts/fonts and the fonts
 * every device already has, each with what it's searched and filtered by,
 * and the ready-made pairs. Plain functions over @levuche/ui's lists, so the
 * picker and its tests read the same thing.
 *
 * A choice is what the picker hands back: a SITE_FONTS id for a device
 * font (as "humanist"), "g:<id>" for a catalogue family (as "g:inter") and
 * the family name for an uploaded font (as "Inter Tight"). design.ts and
 * section-fonts.ts turn a choice into what a design or a section saves.
 */
import {
  catalogueFamily,
  catalogueFontKind,
  FONT_CATALOGUE,
  FONT_PAIRS,
  MAX_CATALOGUE_FONTS,
  SITE_FONTS,
  siteFontStack,
  type CatalogueCategory,
  type CatalogueFamily,
  type CatalogueScript,
  type FontPair,
  type SiteFontKind,
} from '@levuche/ui';

/** The groups the picker lists, in its order. */
export const PICKER_GROUPS = ['own', 'free', 'device'] as const;
export type PickerGroup = (typeof PICKER_GROUPS)[number];

/** Each group's heading in the picker. */
export const PICKER_GROUP_LABELS: Record<PickerGroup, string> = {
  own: 'Your fonts',
  free: 'Free fonts',
  device: 'On every device',
};

/** The kinds of font the picker filters by: every one, or one kind. */
export const PICKER_CATEGORIES = [
  'all',
  'sans',
  'serif',
  'display',
  'handwriting',
  'mono',
] as const;
export type PickerCategory = (typeof PICKER_CATEGORIES)[number];

/** Each kind's name on its filter button. */
export const PICKER_CATEGORY_LABELS: Record<PickerCategory, string> = {
  all: 'All',
  sans: 'Sans',
  serif: 'Serif',
  display: 'Display',
  handwriting: 'Handwriting',
  mono: 'Mono',
};

/** The letters the picker filters by: any, or one script. */
export const PICKER_SCRIPTS = [
  'all',
  'latin',
  'devanagari',
  'gujarati',
  'bengali',
  'tamil',
  'arabic',
  'japanese',
] as const;
export type PickerScript = (typeof PICKER_SCRIPTS)[number];
/** A script the picker shows words of its own for. */
export type SampleScript = Exclude<PickerScript, 'all'>;

/** Each script's name in the filter, in words a creator knows. */
export const PICKER_SCRIPT_LABELS: Record<PickerScript, string> = {
  all: 'Any language',
  latin: 'English and European',
  devanagari: 'Hindi and Marathi',
  gujarati: 'Gujarati',
  bengali: 'Bengali',
  tamil: 'Tamil',
  arabic: 'Arabic and Urdu',
  japanese: 'Japanese',
};

/** The words the preview shows before the creator types their own. */
export const SAMPLE_WORDS: Record<SampleScript, string> = {
  latin: 'Your words look like this',
  devanagari: 'आपके शब्द ऐसे दिखेंगे',
  gujarati: 'તમારા શબ્દો આવા દેખાશે',
  bengali: 'আপনার শব্দগুলো এমন দেখাবে',
  tamil: 'உங்கள் சொற்கள் இப்படித் தெரியும்',
  arabic: 'هكذا تبدو كلماتك',
  japanese: 'あなたの言葉はこう見えます',
};

/** The language each script's sample is in, for the preview's lang. */
export const SAMPLE_LANGUAGES: Record<SampleScript, string> = {
  latin: 'en',
  devanagari: 'hi',
  gujarati: 'gu',
  bengali: 'bn',
  tamil: 'ta',
  arabic: 'ar',
  japanese: 'ja',
};

/** Letters that show a script, as a test on words. */
const SCRIPT_LETTERS: Record<Exclude<SampleScript, 'latin'>, RegExp> = {
  devanagari: /[\u0900-\u097F]/,
  gujarati: /[\u0A80-\u0AFF]/,
  bengali: /[\u0980-\u09FF]/,
  tamil: /[\u0B80-\u0BFF]/,
  arabic: /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/,
  japanese: /[\u3040-\u30FF\u4E00-\u9FFF]/,
};

/** The first script other than Latin that some words are written in. */
export function wordsScript(
  words: string | undefined
): Exclude<SampleScript, 'latin'> | undefined {
  if (!words) return undefined;
  return (Object.keys(SCRIPT_LETTERS) as (keyof typeof SCRIPT_LETTERS)[]).find(
    (script) => SCRIPT_LETTERS[script].test(words)
  );
}

/**
 * The words a preview shows: what the creator typed; else their own words
 * when they're in the script being looked at (or no script is); else that
 * script's sample.
 */
export function previewWords(
  script: PickerScript,
  typed: string,
  sample: string | undefined
): string {
  if (typed.trim()) return typed;
  const own = sample?.trim();
  if (script === 'all' || script === 'latin') return own || SAMPLE_WORDS.latin;
  return own && wordsScript(own) === script ? own : SAMPLE_WORDS[script];
}

/** The lang for words in a preview, or undefined for Latin letters. */
export function previewLanguage(words: string): string | undefined {
  const script = wordsScript(words);
  return script ? SAMPLE_LANGUAGES[script] : undefined;
}

/** One font the picker lists. */
export type PickerFont = {
  /** What picking it hands back (see the top of this file). */
  choice: string;
  label: string;
  /** The CSS font-family list its preview is drawn in. */
  stack: string;
  group: PickerGroup;
  /** Undefined for an uploaded font, whose kind the app doesn't know. */
  category?: Exclude<PickerCategory, 'all'>;
  /** The scripts it draws; undefined when unknown (device and own fonts). */
  scripts?: readonly CatalogueScript[];
  /** The catalogue family's id, for a free font. */
  family?: string;
};

const KIND_CATEGORY: Record<SiteFontKind, Exclude<PickerCategory, 'all'>> = {
  sans: 'sans',
  serif: 'serif',
  mono: 'mono',
  display: 'display',
  hand: 'handwriting',
};

const CATEGORY_OF: Record<CatalogueCategory, Exclude<PickerCategory, 'all'>> = {
  sans: 'sans',
  serif: 'serif',
  display: 'display',
  handwriting: 'handwriting',
  mono: 'mono',
};

/** The choice for a catalogue family. */
export const catalogueChoice = (id: string) => `g:${id}`;

/** The catalogue family a choice names, if it names one. */
export function choiceFamily(choice: unknown): CatalogueFamily | undefined {
  return typeof choice === 'string' && choice.startsWith('g:')
    ? catalogueFamily(choice.slice(2))
    : undefined;
}

/** The font-family list a catalogue family is drawn in. */
export const catalogueStack = (family: CatalogueFamily) =>
  siteFontStack(family.family, catalogueFontKind(family));

/** Every font the picker can list, own fonts first. */
export function pickerFonts(own: readonly string[] = []): PickerFont[] {
  return [
    ...own.map((name): PickerFont => ({
      choice: name,
      label: name,
      stack: siteFontStack(name),
      group: 'own',
    })),
    ...FONT_CATALOGUE.map((family): PickerFont => ({
      choice: catalogueChoice(family.id),
      label: family.family,
      stack: catalogueStack(family),
      group: 'free',
      category: CATEGORY_OF[family.category] ?? 'sans',
      scripts: family.scripts,
      family: family.id,
    })),
    ...SITE_FONTS.map((font): PickerFont => ({
      choice: font.id,
      label: font.label,
      stack: font.stack,
      group: 'device',
      category: KIND_CATEGORY[font.kind] ?? 'sans',
    })),
  ];
}

/** Lowercase, without accents, for search. */
const fold = (words: string) =>
  words.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

/**
 * The fonts that match what the creator searched for and filtered by. A
 * script filter keeps only fonts known to draw it, except the creator's
 * own, which they know best; a kind filter leaves out own fonts, whose kind
 * isn't known.
 */
export function filterFonts(
  fonts: readonly PickerFont[],
  {
    query = '',
    category = 'all',
    script = 'all',
  }: { query?: string; category?: PickerCategory; script?: PickerScript }
): PickerFont[] {
  const words = fold(query);
  return fonts.filter((font) => {
    if (words && !fold(font.label).includes(words)) return false;
    if (category !== 'all' && font.category !== category) return false;
    if (script === 'all' || font.group === 'own') return true;
    if (font.scripts) return font.scripts.includes(script);
    // Device fonts draw Latin letters everywhere; other scripts depend on
    // the visitor's device, so they're left out of a script filter.
    return script === 'latin';
  });
}

/** The fonts of each group, in order, leaving out empty groups. */
export function groupFonts(
  fonts: readonly PickerFont[]
): { group: PickerGroup; fonts: PickerFont[] }[] {
  return PICKER_GROUPS.map((group) => ({
    group,
    fonts: fonts.filter((font) => font.group === group),
  })).filter((one) => one.fonts.length > 0);
}

/** The label of a choice, for the button that opens the picker. */
export function choiceLabel(
  choice: string | null | undefined,
  own: readonly string[] = []
): string | undefined {
  if (!choice) return undefined;
  return pickerFonts(own).find((font) => font.choice === choice)?.label;
}

/** The font-family list a choice is drawn in, for a preview. */
export function choiceStack(
  choice: string | null | undefined,
  own: readonly string[] = []
): string | undefined {
  if (!choice) return undefined;
  return pickerFonts(own).find((font) => font.choice === choice)?.stack;
}

/** The pairs the picker offers, general ones first, then by script. */
export function pickerPairs(): {
  script: 'all' | SampleScript;
  pairs: FontPair[];
}[] {
  const general = FONT_PAIRS.filter((pair) => !pair.script);
  const scripts = [
    ...new Set(FONT_PAIRS.map((pair) => pair.script).filter(Boolean)),
  ].filter((script): script is SampleScript =>
    (PICKER_SCRIPTS as readonly string[]).includes(script!)
  );
  return [
    { script: 'all' as const, pairs: general },
    ...scripts.map((script) => ({
      script,
      pairs: FONT_PAIRS.filter((pair) => pair.script === script),
    })),
  ].filter((one) => one.pairs.length > 0);
}

/**
 * Whether picking `choice` would take the page past MAX_CATALOGUE_FONTS
 * free families, given the families it already uses. Families it uses,
 * and fonts that aren't free, are always fine.
 */
export function overFontLimit(
  choice: string,
  used: readonly string[]
): boolean {
  const family = choiceFamily(choice);
  if (!family || used.includes(family.id)) return false;
  return new Set(used).size >= MAX_CATALOGUE_FONTS;
}
